begin;
set local lock_timeout='4s';

-- A detached label must not be picked up by cron or by a late retry.
alter table public.ebay_label_tracking_jobs drop constraint ebay_label_tracking_jobs_state_check,
  add constraint ebay_label_tracking_jobs_state_check check(state in ('queued','sent','existing','review','removed'));

-- Keep the private PDF, the admin audit, all other orders and any external
-- shipping evidence. Only the selected pending associations are mutable.
create function public.remove_pending_shipping_label(_path text,_targets jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); audit uuid:=gen_random_uuid(); ids uuid[]; event_ids uuid[]; expected uuid[];
  current_ids uuid[]; keep uuid[]; t record; o public.ebay_orders; e public.ebay_order_label_events;
  replacement public.ebay_order_label_events; cutoff timestamptz; is_primary boolean;
  promoted int:=0; cleared int:=0; stopped int:=0;
begin
  if actor is null or not coalesce(public.can_manage_inventory(),false) then
    raise exception 'Inventory access required.' using errcode='42501';
  end if;
  if nullif(trim(_path),'') is null or jsonb_typeof(_targets) is distinct from 'array'
    or jsonb_array_length(_targets) not between 1 and 100 then
    raise exception 'Select the label and its orders.';
  end if;
  select array_agg(distinct order_id order by order_id) into ids
    from jsonb_to_recordset(_targets) x(order_id uuid);
  if cardinality(ids)<>jsonb_array_length(_targets) or array_position(ids,null) is not null then
    raise exception 'Select each order only once.';
  end if;

  -- Use the same order locks as attachment and physical scan verification.
  perform id from public.ebay_orders where id=any(ids) order by id for update;
  if (select count(*) from public.ebay_orders where id=any(ids))<>cardinality(ids) then
    raise exception 'Order missing. Refresh the saved labels.';
  end if;
  perform id from public.ebay_order_label_events where order_ids && ids order by id for update;
  for t in select * from jsonb_to_recordset(_targets)
      x(order_id uuid,event_ids uuid[],is_primary boolean,uploaded_at timestamptz)
  loop
    select * into strict o from public.ebay_orders where id=t.order_id;
    if coalesce(o.status,'') not in ('pending','partially_fulfilled') or o.label_status='completed'
      or not exists(select from public.ebay_order_lines l where l.order_id=o.id
        and l.line_status in ('pending','partially_fulfilled')) then
      raise exception 'Order % is no longer pending. Refresh the saved labels.',o.order_number;
    end if;
    is_primary:=coalesce(o.label_storage_bucket='ebay-labels' and o.label_file_path=_path,false);
    select array_agg(id order by id) into current_ids from public.ebay_order_label_events
      where order_ids @> array[o.id] and label_storage_bucket='ebay-labels' and label_file_path=_path
        and action in ('attached','replaced','extra_label');
    select array_agg(x order by x) into expected from unnest(t.event_ids) x;
    if (not is_primary and current_ids is null) or current_ids is distinct from expected
      or t.is_primary is distinct from is_primary
      or (is_primary and o.label_uploaded_at is distinct from t.uploaded_at) then
      raise exception 'The label changed on order %. Refresh before removing it.',o.order_number;
    end if;
    if exists(select from public.shipping_label_scan_checks c join public.ebay_order_lines l on l.id::text=c.line_id
      where l.order_id=o.id and c.consumed_at is not null
        and c.context->'labels' @> jsonb_build_array(jsonb_build_object('ref',_path,'tracking',c.matched_tracking))) then
      raise exception 'This label was used to close items on order %. Keep it for packing history.',o.order_number;
    end if;
    event_ids:=event_ids||current_ids;
  end loop;

  insert into public.ebay_order_label_clear_events(id,order_ids,reason,requested_via,previous_order_labels,previous_label_events)
  select audit,ids,'Removed a mistaken shipping label from Pending Orders','Invsto user '||actor::text,
    (select jsonb_agg(jsonb_build_object('id',x.id,'order_number',x.order_number,'label_status',x.label_status,
      'label_file_path',x.label_file_path,'label_storage_bucket',x.label_storage_bucket,'label_metadata',x.label_metadata,
      'label_uploaded_at',x.label_uploaded_at,'label_uploaded_by',x.label_uploaded_by,'ebay_shipment_id',x.ebay_shipment_id))
      from public.ebay_orders x where x.id=any(ids)),
    coalesce((select jsonb_agg(to_jsonb(x)) from public.ebay_order_label_events x
      where x.order_ids && ids and (x.id=any(event_ids) or x.action='extra_label')),'[]'::jsonb);

  -- Serialize with reserve_ebay_label_post. Revoking a worker lease stops a
  -- lookup in progress from starting a POST. Retain already confirmed jobs.
  update public.ebay_label_tracking_jobs set state='removed',ticket=null,run_id=null,lease_until=null,
    updated_at=now(),detail='Label removed in Invsto.'
    where event_id=any(event_ids) and order_id=any(ids) and state in ('queued','review');
  get diagnostics stopped=row_count;

  for o in select * from public.ebay_orders where id=any(ids)
      and label_file_path=_path and label_storage_bucket='ebay-labels' order by id
  loop
    select max(created_at) into cutoff from public.ebay_order_label_events
      where order_ids @> array[o.id] and action='replaced';
    select * into replacement from public.ebay_order_label_events
      where order_ids @> array[o.id] and action='extra_label' and label_storage_bucket='ebay-labels'
        and label_file_path<>_path and created_at>=coalesce(cutoff,'-infinity'::timestamptz)
      order by created_at,id limit 1;
    if found then
      update public.ebay_orders set label_file_path=replacement.label_file_path,label_status='label_uploaded',
        label_metadata=replacement.label_metadata,ebay_shipment_id=replacement.shipment_id,
        label_uploaded_at=replacement.created_at,label_uploaded_by=replacement.signed_by,updated_at=now() where id=o.id;
      -- Legacy extras can cover other orders where they are still extras.
      if cardinality(replacement.order_ids)=1 then
        update public.ebay_order_label_events set action=case when cutoff is null then 'attached' else 'replaced' end
          where id=replacement.id;
      end if;
      promoted:=promoted+1;
    else
      update public.ebay_orders set label_file_path=null,label_status='awaiting_label',label_metadata='{}',
        ebay_shipment_id=null,label_uploaded_at=null,label_uploaded_by=null,updated_at=now() where id=o.id;
      cleared:=cleared+1;
    end if;
  end loop;
  for e in select * from public.ebay_order_label_events where id=any(event_ids) order by id
  loop
    keep:=array(select x from unnest(e.order_ids) x where not x=any(ids));
    if cardinality(keep)=0 then
      update public.ebay_order_label_events set action='cleared',
        label_metadata=label_metadata||jsonb_build_object('clearAuditId',audit,'clearedAt',now(),'clearedBy',actor)
        where id=e.id;
    else
      -- Older imports used a single event for several orders.
      update public.ebay_order_label_events set order_ids=keep,
        order_numbers=array(select order_number from public.ebay_orders where id=any(keep) order by order_number),
        order_line_ids=array(select id from public.ebay_order_lines where id=any(e.order_line_ids) and order_id=any(keep)),
        label_metadata=label_metadata||jsonb_build_object('orderNumbers',
          (select jsonb_agg(order_number order by order_number) from public.ebay_orders where id=any(keep)))
        where id=e.id;
    end if;
  end loop;
  return jsonb_build_object('removed',cardinality(ids),'promoted',promoted,'awaiting_label',cleared,'stopped',stopped);
end $$;
revoke all on function public.remove_pending_shipping_label(text,jsonb) from public,anon;
grant execute on function public.remove_pending_shipping_label(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
