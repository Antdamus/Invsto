-- An expected handoff is a plan, never a receipt, refund or stock transaction.
begin;
set local lock_timeout='3s';
set local statement_timeout='45s';

alter table public.ebay_return_cases add column dropoff_status text
 check (dropoff_status is null or (dropoff_status in ('expected','received') and source_lane='return'));

-- Reuse the normal order/dispute matching rules. Plan and create in one
-- transaction so a failed match cannot leave an empty return or assigned task.
create function public.plan_customer_dropoff(
 _line_ids uuid[], _case_id uuid default null, _ebay_id text default null, _reason text default null,
 _dispute_id uuid default null, _order_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 c public.ebay_return_cases;
 target uuid:=_case_id;
 linked uuid[];
 created jsonb;
begin
 if auth.uid() is null or not coalesce(public.can_access_post_order_issues(),false) then
  raise exception 'Customer issues access required' using errcode='42501';
 end if;
 if coalesce(cardinality(_line_ids),0) not between 1 and 100 then raise exception 'Choose the items for drop-off';end if;
 if _dispute_id is not null then
  if target is not null then raise exception 'Choose one return';end if;
  created:=public.create_dispute_return(_dispute_id,_order_id,_line_ids,null);
  if not (created->>'created')::boolean then return created;end if;
  target:=(created->>'id')::uuid;
 elsif target is null then
  target:=public.prepare_customer_return(_line_ids,nullif(btrim(_ebay_id),''),_reason);
 end if;
 select * into c from public.ebay_return_cases where id=target for update;
 if not found or c.source_lane is distinct from 'return' or c.order_id is null
    or c.status in ('closed','cancelled','received','partially_received') or c.received_at is not null
    or exists(select from public.ebay_return_items where return_case_id=target and (received_quantity>0 or disposition='refund_only')) then
  raise exception 'Select an open physical return that has not been received';
 end if;
 linked:=public.customer_issue_order_line_ids(target);
 if not (linked @> _line_ids and linked <@ _line_ids) then
  raise exception 'This order has a different return. Open its case in Returns to check the items.';
 end if;
 perform 1 from public.ebay_order_lines where id=any(_line_ids) order by id for update;
 if (select count(*) from public.ebay_order_lines l
     where l.id=any(_line_ids) and l.line_status='fulfilled' and l.order_id=c.order_id
     and coalesce(nullif(l.fulfilled_quantity,0),l.quantity,0)>
      (select coalesce(sum(received_quantity),0) from public.ebay_return_items where order_line_id=l.id))<>cardinality(_line_ids) then
  raise exception 'Select only shipped items still due back for this order';
 end if;
 if c.dropoff_status='expected' then return jsonb_build_object('id',target,'created',false);end if;
 update public.ebay_return_cases set dropoff_status='expected',updated_at=now() where id=target;
 insert into public.ebay_return_events(return_case_id,order_id,order_line_ids,action,notes,signed_by,signed_by_email,payload)
 values(target,c.order_id,_line_ids,'note_added','Customer will return the selected items in person. Awaiting drop-off.',
   auth.uid(),auth.jwt()->>'email',jsonb_build_object('dropoff_status','expected'));
 return jsonb_build_object('id',target,'created',true);
end $$;
revoke all on function public.plan_customer_dropoff(uuid[],uuid,text,text,uuid,uuid) from public,anon;
grant execute on function public.plan_customer_dropoff(uuid[],uuid,text,text,uuid,uuid) to authenticated;

-- Same receipt transaction and checks as 20261009062000. Save the method
-- with each signed receipt and keep any previously supplied tracking on file.
create or replace function public.receive_customer_return(_request_id uuid,_case_id uuid,_items jsonb,_evidence jsonb,_notes text default null,_tracking text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.ebay_return_cases;l public.ebay_order_lines;prior public.ebay_return_items;
 receipt public.customer_return_receipts;entry jsonb;signature jsonb;qty int;already int;expected int;item_id uuid;tx uuid;
 in_person boolean;
 planned_lines uuid[];
 item_note text;disposition text;condition text;destination uuid;ids uuid[]:='{}';restocked int:=0;result jsonb;
begin
 if auth.uid() is null or not coalesce(public.can_access_post_order_issues(),false) then raise exception 'Customer issues access required' using errcode='42501';end if;
 if _request_id is null or _case_id is null then raise exception 'Reload the return before receiving it';end if;
 if jsonb_typeof(_items) is distinct from 'array' or jsonb_array_length(_items) not between 1 and 100 then raise exception 'Choose the returned items';end if;
 if jsonb_typeof(_evidence) is distinct from 'array' or jsonb_array_length(_evidence)>30 then raise exception 'Invalid return evidence';end if;
 -- The handoff belongs to the whole receipt. Include it in the existing
 -- idempotency signature without changing the RPC for older clients.
 in_person:=_items->0->>'return_method' is not distinct from 'in_person';
 if exists(select 1 from jsonb_array_elements(_items) i
           where coalesce(i->>'return_method','mail')<>case when in_person then 'in_person' else 'mail' end) then
  raise exception 'Choose one return method for this receipt';
 end if;
 if in_person and (nullif(btrim(_tracking),'') is not null or not exists(
  select 1 from jsonb_array_elements(_items) i where (i->>'received_quantity')::int>0 and coalesce(i->>'disposition','') not in ('missing','refund_only')
 )) then raise exception 'Confirm an item in hand without scanning a label for an in-person return';end if;
 signature:=jsonb_build_object('case',_case_id,'items',_items,'notes',_notes,'tracking',_tracking);
 perform pg_advisory_xact_lock(hashtextextended('return-receipt:'||_request_id::text,0));
 select * into receipt from public.customer_return_receipts where id=_request_id;
 if found then
  if receipt.actor<>auth.uid() or receipt.input<>signature then raise exception 'This receipt was already used for different return details';end if;
  return receipt.result;
 end if;
 select * into c from public.ebay_return_cases where id=_case_id for update;
 if not found or c.order_id is null or c.source_lane<>'return' then raise exception 'Link this physical return to the correct order first';end if;
 if c.status in ('closed','cancelled') then raise exception 'This return is already finished. Review its saved receipt instead of receiving it again.';end if;
 if (select count(distinct value->>'order_line_id') from jsonb_array_elements(_items))<>jsonb_array_length(_items) then raise exception 'An item appears twice in this receipt';end if;
 if in_person or c.dropoff_status is not null then
  planned_lines:=public.customer_issue_order_line_ids(c.id);
  if exists(select from jsonb_array_elements(_items) i where not ((i->>'order_line_id')::uuid=any(planned_lines))) then
   raise exception 'Select only the items on this planned return';
  end if;
 end if;
 -- Serialize by original shipped line across every return case, not just this case.
 perform 1 from public.ebay_order_lines where id in(select (value->>'order_line_id')::uuid from jsonb_array_elements(_items)) order by id for update;
 for entry in select value from jsonb_array_elements(_items) order by value->>'order_line_id' loop
  select * into l from public.ebay_order_lines where id=(entry->>'order_line_id')::uuid and order_id=c.order_id;
  if not found or l.line_status<>'fulfilled' then raise exception 'Choose a shipped item belonging to this order';end if;
  qty:=coalesce((entry->>'received_quantity')::int,0);disposition:=coalesce(entry->>'disposition','quarantine');condition:=coalesce(entry->>'condition_received','unknown');
  if qty<0 or disposition not in ('restock','received_no_restock','quarantine','damaged','wrong_item','refund_only','missing','admin_review') then raise exception 'Invalid return quantity or disposition';end if;
  if condition not in ('new','used_good','damaged','missing_parts','wrong_item','unknown') then raise exception 'Choose the received condition';end if;
  if qty=0 and disposition not in ('missing','refund_only') then raise exception 'Enter the quantity physically received';end if;
  if qty>0 and jsonb_array_length(_evidence)=0 then raise exception 'Add a photo or video of the received item';end if;
  item_note:=nullif(concat_ws(E'\n',nullif(btrim(_notes),''),case when btrim(coalesce(entry->>'notes','')) is distinct from btrim(coalesce(_notes,'')) then nullif(btrim(entry->>'notes'),'') end),'');
  if (qty=0 or disposition in ('damaged','wrong_item','missing','admin_review','refund_only') or condition in ('damaged','missing_parts','wrong_item')) and item_note is null then raise exception 'Explain what is missing, damaged, incorrect or needs a decision';end if;
  select coalesce(sum(received_quantity),0) into already from public.ebay_return_items where order_line_id=l.id;
  if already+qty>coalesce(nullif(l.fulfilled_quantity,0),l.quantity,0) then raise exception 'This would receive more than was shipped. Check the previous return receipts.';end if;
  select * into prior from public.ebay_return_items where return_case_id=c.id and order_line_id=l.id for update;
  expected:=coalesce(prior.expected_quantity,nullif(l.fulfilled_quantity,0),l.quantity,0);
  if coalesce(prior.received_quantity,0)+qty>expected then raise exception 'This exceeds the quantity expected for this return';end if;
  if disposition='received_no_restock' then
   if condition not in ('new','used_good') then raise exception 'Inspect the item first, or choose Hold for inspection';end if;
   if coalesce(prior.received_quantity,0)>0 and prior.disposition<>'received_no_restock' then raise exception 'Inspect the previously received units before recording another receipt without restocking';end if;
  end if;
  if disposition='refund_only' then
   if not public.is_admin() then raise exception 'An administrator must record that no item is expected';end if;
   if coalesce(prior.received_quantity,0)>coalesce(prior.restocked_quantity,0) and prior.disposition<>'damaged' then raise exception 'Inspect the received units before recording a no-return outcome';end if;
  end if;
  -- Once an item has been inspected, use the inspection action for its remaining
  -- stock. Receiving a second parcel only records newly arrived units.
  destination:=nullif(entry->>'destination_location_id','')::uuid;tx:=null;
  if disposition='restock' then
   if condition not in ('new','used_good') then raise exception 'Only an inspected, sellable item can be restocked';end if;
   if coalesce(prior.received_quantity,0)>coalesce(prior.restocked_quantity,0) then raise exception 'Inspect the previously received units before adding a restock receipt';end if;
   tx:=public.add_customer_return_stock(l.internal_item_id,destination,qty,l.id,_request_id);restocked:=restocked+qty;
  end if;
  insert into public.ebay_return_items(return_case_id,order_id,order_line_id,internal_item_id,original_stock_location_row_id,original_location_id,
   item_title,item_number,expected_quantity,received_quantity,restocked_quantity,condition_received,disposition,destination_location_id,stock_transaction_id,processed_by,processed_by_email,processed_at,notes,metadata)
  values(c.id,c.order_id,l.id,l.internal_item_id,l.stock_location_row_id,l.location_id,l.item_title,l.item_number,expected,qty,case when disposition='restock' then qty else 0 end,
   condition,disposition,destination,tx,auth.uid(),auth.jwt()->>'email',now(),item_note,jsonb_build_object('source','customer_return_receipt','receipt_id',_request_id))
  on conflict(return_case_id,order_line_id) do update set
   received_quantity=ebay_return_items.received_quantity+excluded.received_quantity,
   restocked_quantity=ebay_return_items.restocked_quantity+excluded.restocked_quantity,
   condition_received=excluded.condition_received,disposition=excluded.disposition,
   destination_location_id=coalesce(excluded.destination_location_id,ebay_return_items.destination_location_id),stock_transaction_id=coalesce(excluded.stock_transaction_id,ebay_return_items.stock_transaction_id),
   processed_by=excluded.processed_by,processed_by_email=excluded.processed_by_email,processed_at=now(),notes=excluded.notes,
   metadata=ebay_return_items.metadata||excluded.metadata returning id into item_id;
  ids:=array_append(ids,item_id);
  insert into public.ebay_return_events(return_case_id,order_id,action,order_line_ids,return_item_ids,notes,evidence_photos,signed_by,signed_by_email,payload)
  values(c.id,c.order_id,case when disposition='restock' then 'restocked' else 'return_received' end,array[l.id],array[item_id],item_note,_evidence,
   auth.uid(),auth.jwt()->>'email',jsonb_build_object('receipt_id',_request_id,'received_quantity',qty,'disposition',disposition,'stock_transaction_id',tx,'return_method',case when in_person then 'in_person' else 'mail' end,'tracking_scan',_tracking,'tracking_number',public.customer_return_tracking_number(_tracking)));
 end loop;
 -- A manual plan links its items through the intake task. A second watch
 -- still due back has no receipt row yet.
 update public.ebay_return_cases set status=case when exists(select 1 from public.ebay_return_items where return_case_id=c.id and received_quantity<expected_quantity and ebay_return_items.disposition<>'refund_only')
  or exists(select from unnest(planned_lines) line_id where not exists(
   select from public.ebay_return_items where return_case_id=c.id and order_line_id=line_id)) then 'partially_received'
  when exists(select 1 from public.ebay_return_items where return_case_id=c.id and ebay_return_items.disposition in ('quarantine','damaged','wrong_item','missing','admin_review')) then 'needs_review' else 'received' end,
  dropoff_status=case when in_person then 'received' when dropoff_status='expected' then null else dropoff_status end,
  received_at=coalesce(received_at,now()),return_tracking_number=coalesce(nullif(public.customer_return_tracking_number(_tracking),''),return_tracking_number),updated_at=now() where id=c.id;
 result:=jsonb_build_object('return_case_ids',jsonb_build_array(c.id),'return_item_ids',to_jsonb(ids),'restocked_units',restocked,'recorded_items',cardinality(ids));
 insert into public.customer_return_receipts(id,actor,input,result) values(_request_id,auth.uid(),signature,result);
 return result;
end $$;
revoke all on function public.receive_customer_return(uuid,uuid,jsonb,jsonb,text,text) from public,anon;
grant execute on function public.receive_customer_return(uuid,uuid,jsonb,jsonb,text,text) to authenticated;

-- Include the internal flag in the paged queue without changing eBay stage,
-- financial filters, sorting, permissions or the dispute's own status.
do $$
declare
 source text;
 anchor text:='c.ebay_return_id,c.order_id,c.order_number';
 row_json text:='to_jsonb(p)-''focus_position''';
begin
 source:=pg_get_functiondef('public.list_customer_issues(text,text,text,integer,integer,text,text,uuid,text,text,text)'::regprocedure);
 if strpos(source,anchor)=0 or strpos(source,row_json)=0 then raise exception 'Unexpected return queue definition';end if;
 source:=replace(source,anchor,anchor||',c.dropoff_status');
 execute replace(source,row_json,$row$(to_jsonb(p) - case when p.dropoff_status is null
   then array['focus_position','dropoff_status'] else array['focus_position'] end)$row$);
end $$;

notify pgrst,'reload schema';
commit;
