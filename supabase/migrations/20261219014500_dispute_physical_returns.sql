-- A physical return is its own case. Keep eBay's dispute, review, deadlines and
-- financial decisions independent, including when staff classify the dispute.
begin;
set local lock_timeout='3s';

create function public.dispute_return_options(_case_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 d public.ebay_return_cases;
 linked uuid[];
 matches jsonb;
 available jsonb;
begin
 if auth.uid() is null or not coalesce(public.can_access_post_order_issues(),false) then
  raise exception 'Customer issues access required' using errcode='42501';
 end if;
 select * into d from public.ebay_return_cases where id=_case_id;
 if not found or d.source_lane not in ('payment_dispute','case') or d.issue_kind<>'dispute' then
  raise exception 'Choose a payment dispute or escalated eBay case';
 end if;
 linked:=public.customer_issue_order_line_ids(d.id);
 -- Use exact identities only. Never match a buyer name or alias. An open return
 -- without line information must be checked before another one is created.
 with candidates as materialized (
  select r.id,r.status,r.ebay_return_id,r.item_title,r.opened_at,r.order_id,
    public.customer_issue_order_line_ids(r.id) as ids,
    (r.raw_payload#>>'{disputeOrigin,case_id}'=d.id::text
     or (d.source_lane='case' and r.ebay_return_id=nullif(d.raw_payload#>>'{ebayDetail,returnId}',''))) is_direct
  from public.ebay_return_cases r
  where r.source_lane='return' and (r.order_id=d.order_id
    or (d.source_lane='case' and r.ebay_return_id=nullif(d.raw_payload#>>'{ebayDetail,returnId}','')))
 ), relevant as (
  select *, (is_direct is true and (order_id is distinct from d.order_id or cardinality(ids)=0))
      or (cardinality(ids)=0 and status not in ('closed','cancelled')) as uncertain
  from candidates where is_direct or ids && linked or (cardinality(ids)=0 and status not in ('closed','cancelled'))
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'status',status,'reference',ebay_return_id,
   'title',item_title,'line_ids',ids,'uncertain',uncertain) order by opened_at desc),'[]'::jsonb)
 into matches from relevant;
 select coalesce(jsonb_object_agg(l.id::text,l.remaining),'{}'::jsonb) into available
 from (
  select ol.id,coalesce(nullif(ol.fulfilled_quantity,0),ol.quantity,0) -
   coalesce((select sum(i.received_quantity) from public.ebay_return_items i where i.order_line_id=ol.id),0) remaining
  from public.ebay_order_lines ol
  where ol.order_id=d.order_id and ol.id=any(linked) and ol.line_status='fulfilled'
 ) l where remaining>0 and not exists(
  select 1 from jsonb_array_elements(matches) m
  where (m->>'uncertain')::boolean or (m->>'status' not in ('closed','cancelled') and (m->'line_ids') ? l.id::text)
 );
 return jsonb_build_object('returns',matches,'available',available);
end $$;
revoke all on function public.dispute_return_options(uuid) from public,anon;
grant execute on function public.dispute_return_options(uuid) to authenticated;

create function public.create_dispute_return(_case_id uuid,_order_id uuid,_line_ids uuid[],_tracking text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 d public.ebay_return_cases;
 r public.ebay_return_cases;
 choices jsonb;
 ref jsonb;
 proposed uuid[];
 existing uuid[];
 tracking text:=nullif(public.customer_return_tracking_number(_tracking),'');
 staff uuid:=auth.uid();
 email text:=auth.jwt()->>'email';
begin
 if staff is null or not coalesce(public.can_access_post_order_issues(),false) then
  raise exception 'Customer issues access required' using errcode='42501';
 end if;
 select * into d from public.ebay_return_cases where id=_case_id for update;
 if not found or d.source_lane not in ('payment_dispute','case') or d.issue_kind<>'dispute' then
  raise exception 'Choose a payment dispute or escalated eBay case';
 end if;
 if d.order_id is null or d.order_id is distinct from _order_id then
  raise exception 'Match the dispute to the correct order and try again';
 end if;
 if tracking is not null and (length(tracking) not between 5 and 100 or tracking !~ '^[A-Z0-9-]+$') then
  raise exception 'Check the tracking number or leave it blank';
 end if;
 -- Serialize with the regular manual intake path. That path reuses any open
 -- return by order, which could silently select a different item in a dispute.
 perform pg_advisory_xact_lock(hashtextextended('prepare-customer-return:'||d.order_id::text,0));
 perform 1 from public.ebay_order_lines l where l.order_id=d.order_id and l.id=any(_line_ids) order by l.id for update;
 select array_agg(l.id order by l.id) into proposed from public.ebay_order_lines l
 where l.id=any(_line_ids) and l.order_id=d.order_id and l.line_status='fulfilled'
  and l.id=any(public.customer_issue_order_line_ids(d.id));
 if coalesce(cardinality(proposed),0) not between 1 and 100 or cardinality(proposed)<>cardinality(_line_ids) then
  raise exception 'Choose only shipped items linked to this dispute';
 end if;
 choices:=public.dispute_return_options(d.id);
 -- Lost response, double click or another staff member. Only reuse the exact
 -- selection and never silently receive against a different physical case.
 select array_agg((m->>'id')::uuid) into existing from jsonb_array_elements(choices->'returns') m
 where m->>'status' not in ('closed','cancelled') and not (m->>'uncertain')::boolean
  and m->'line_ids' @> to_jsonb(proposed) and to_jsonb(proposed) @> (m->'line_ids');
 if cardinality(existing)=1 then
  return jsonb_build_object('id',existing[1],'created',false);
 end if;
 if exists(select 1 from unnest(proposed) l where not ((choices->'available') ? l::text)) then
  raise exception 'An item already has a return or has been received. Reopen the dispute to review the existing return.';
 end if;
 ref:=jsonb_build_object('case_id',d.id,'reference',d.ebay_return_id,'lane',d.source_lane);
 insert into public.ebay_return_cases(order_id,order_number,buyer_username,source_lane,issue_kind,status,
   return_reason,return_tracking_number,item_title,created_by,created_by_email,raw_payload)
 select o.id,o.order_number,o.buyer_username,'return','return','open',d.return_reason,tracking,
   (select string_agg(l.item_title,' · ' order by l.id) from public.ebay_order_lines l where l.id=any(proposed)),
   staff,email,jsonb_build_object('source','manual_return_intake','disputeOrigin',ref,
    'manualOrderMatch',jsonb_build_object('order_id',o.id,'line_ids',proposed,'by',staff,'at',now()))
 from public.ebay_orders o where o.id=d.order_id returning * into strict r;
 insert into public.ebay_return_items(return_case_id,order_id,order_line_id,internal_item_id,item_title,item_number,expected_quantity,metadata)
 select r.id,r.order_id,l.id,l.internal_item_id,coalesce(l.item_title,'Returned item'),l.item_number,
   (choices->'available'->>l.id::text)::int,jsonb_build_object('disputeOrigin',ref)
 from public.ebay_order_lines l where l.id=any(proposed);
 insert into public.ebay_return_tasks(return_case_id,order_id,order_line_ids,task_type,title,question,status,
   assigned_to_user_id,assigned_by,created_by,created_by_email,metadata)
 values(r.id,r.order_id,proposed,'return_intake','Inspect the returned items','Receive, photograph and inspect the returned items.',
   'assigned',staff,staff,staff,email,jsonb_build_object('request_kind','work','source','manual_return_intake','disputeOrigin',ref));
 insert into public.ebay_return_events(return_case_id,order_id,order_line_ids,action,notes,signed_by,signed_by_email,payload)
 values(r.id,r.order_id,proposed,'return_created','Physical return opened from dispute '||coalesce(d.ebay_return_id,d.id::text)||'. Awaiting receipt.',
   staff,email,jsonb_build_object('disputeOrigin',ref));
 return jsonb_build_object('id',r.id,'created',true);
end $$;
revoke all on function public.create_dispute_return(uuid,uuid,uuid[],text) from public,anon;
grant execute on function public.create_dispute_return(uuid,uuid,uuid[],text) to authenticated;

-- A fulfilled sale without an inventory link may still come back. Match only
-- the inspected return record, never rewrite the original sale or add stock here.
create function public.match_dispute_return_inventory(_item_id uuid,_inventory_id uuid,_barcode text)
returns void language plpgsql security definer set search_path='' as $$
declare
 c public.ebay_return_cases;
 i public.ebay_return_items;
 matches uuid[];
begin
 if auth.uid() is null or not coalesce(public.can_access_post_order_issues(),false)
    or not coalesce(public.can_manage_inventory(),false) then
  raise exception 'Inventory and customer issues access required' using errcode='42501';
 end if;
 select rc.* into c from public.ebay_return_cases rc join public.ebay_return_items ri on ri.return_case_id=rc.id
 where ri.id=_item_id for update of rc;
 if not found or c.source_lane<>'return' or c.status in ('closed','cancelled') or c.raw_payload#>>'{disputeOrigin,case_id}' is null then
  raise exception 'Choose an active return created from a dispute';
 end if;
 select * into strict i from public.ebay_return_items where id=_item_id for update;
 if i.received_quantity<=0 or i.received_quantity<>i.expected_quantity or i.restocked_quantity<>0
    or i.stock_transaction_id is not null or i.disposition not in ('quarantine','received_no_restock','admin_review')
    or not exists(select 1 from public.ebay_order_lines l where l.id=i.order_line_id and l.order_id=c.order_id
       and l.line_status='fulfilled' and l.internal_item_id is null) then
  raise exception 'Verify receipt and inspection of the unlinked item before matching inventory';
 end if;
 select array_agg(t.id) into matches from (select id from public.item_types where barcode=btrim(_barcode)
   and deleted_at is null and deletion_status='active' limit 2 for share) t;
 if nullif(btrim(_barcode),'') is null or cardinality(matches) is distinct from 1 or matches[1] is distinct from _inventory_id then
  raise exception 'Scan a unique active inventory barcode and verify the match';
 end if;
 if i.internal_item_id=_inventory_id then return;end if;
 if i.internal_item_id is not null then raise exception 'Inventory already matched. Refresh this return.';end if;
 update public.ebay_return_items set internal_item_id=_inventory_id where id=i.id;
 insert into public.ebay_return_events(return_case_id,order_id,order_line_ids,return_item_ids,action,notes,signed_by,signed_by_email,payload)
 values(c.id,c.order_id,array[i.order_line_id],array[i.id],'admin_override','Matched return to barcode '||btrim(_barcode)||'. Inventory quantity unchanged.',
   auth.uid(),auth.jwt()->>'email',jsonb_build_object('source','dispute_return_inventory_match','inventory_id',_inventory_id));
end $$;
revoke all on function public.match_dispute_return_inventory(uuid,uuid,text) from public,anon;
grant execute on function public.match_dispute_return_inventory(uuid,uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
