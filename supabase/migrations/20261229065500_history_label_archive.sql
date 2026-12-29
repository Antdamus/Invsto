begin;
set local lock_timeout='4s';

-- Archive the exact attachment, retaining its original private object. There
-- is one row per order, so shared files can be restored independently.
create table public.ebay_label_archive(
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references public.ebay_order_label_clear_events(id) deferrable initially deferred,
  order_id uuid not null, order_number text not null, file_path text not null,
  was_primary boolean not null, attachment jsonb not null,
  origin text not null check(origin in ('history','pending')),
  deleted_by uuid not null, deleted_by_name text not null, deleted_at timestamptz not null default now(),
  restored_at timestamptz, restored_by uuid, restored_by_name text, restored_as text,
  unique(audit_id,order_id)
);
create index ebay_label_archive_paths on public.ebay_label_archive(file_path);
create index ebay_label_archive_recent on public.ebay_label_archive(deleted_at desc,id) where restored_at is null;
alter table public.ebay_label_archive enable row level security;
revoke all on public.ebay_label_archive from public,anon,authenticated;
-- No app role can directly add, modify or purge a record. The server derives
-- identities, timestamps and snapshots, even for employee-initiated removals.

create function public.ebay_label_is_retained(_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.ebay_label_archive where file_path=_path);
$$;
revoke all on function public.ebay_label_is_retained(text) from public;
grant execute on function public.ebay_label_is_retained(text) to anon,authenticated;

-- Staff normally have update access and admins normally have delete access
-- in this bucket. Retention takes precedence, including after a restore.
create policy retain_archived_ebay_label_delete on storage.objects as restrictive
  for delete to anon,authenticated using(bucket_id<>'ebay-labels' or not public.ebay_label_is_retained(name));
create policy retain_archived_ebay_label_update on storage.objects as restrictive
  for update to anon,authenticated using(bucket_id<>'ebay-labels' or not public.ebay_label_is_retained(name))
  with check(bucket_id<>'ebay-labels' or not public.ebay_label_is_retained(name));

-- A blocked or cancelled order can recover its historical document as
-- proof only. That event cannot serve as a shipping label for a new scan.
alter table public.ebay_order_label_events drop constraint ebay_order_label_events_action_check,
  add constraint ebay_order_label_events_action_check check(action in
    ('attached','replaced','extra_label','tracking_backfilled','cleared','restored_proof'));

create function public.archive_order_label(_path text,_targets jsonb,_history boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who text; doc jsonb; extra public.ebay_order_label_events;
  actor uuid:=auth.uid(); audit uuid:=gen_random_uuid(); ids uuid[]; event_ids uuid[]; expected uuid[];
  current_ids uuid[]; keep uuid[]; t record; o public.ebay_orders; e public.ebay_order_label_events;
  replacement public.ebay_order_label_events; cutoff timestamptz; is_primary boolean;
  promoted int:=0; cleared int:=0; stopped int:=0;
begin
  select coalesce(nullif(trim(display_name),''),email,actor::text) into who from public.employees
    where user_id=actor and active is true;
  if actor is null or who is null or not coalesce(public.can_manage_inventory(),false) then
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
  perform 1 from storage.objects where bucket_id='ebay-labels' and name=_path for share;
  if not found then raise exception 'The original PDF is missing. Nothing was deleted.'; end if;
  for t in select * from jsonb_to_recordset(_targets)
      x(order_id uuid,event_ids uuid[],is_primary boolean,uploaded_at timestamptz)
  loop
    select * into strict o from public.ebay_orders where id=t.order_id;
    if _history then
      if o.status not in ('fulfilled','cancelled','archived','closed','refunded','partially_fulfilled')
         or o.status is null then
        raise exception 'Order % is not in Order History. Refresh the order.',o.order_number;
      end if;
    elsif coalesce(o.status,'') not in ('pending','partially_fulfilled') or o.label_status='completed'
      or not exists(select from public.ebay_order_lines l where l.order_id=o.id
        and l.line_status in ('pending','partially_fulfilled')) then
      raise exception 'Order % is no longer pending. Refresh the saved labels.',o.order_number;
    end if;
    is_primary:=coalesce(o.label_storage_bucket='ebay-labels' and o.label_file_path=_path,false);
    select array_agg(id order by id) into current_ids from public.ebay_order_label_events
      where order_ids @> array[o.id] and label_storage_bucket='ebay-labels' and label_file_path=_path
        and (action in ('attached','replaced','extra_label') or (_history and action='restored_proof'));
    select array_agg(x order by x) into expected from unnest(t.event_ids) x;
    if (not is_primary and current_ids is null) or current_ids is distinct from expected
      or t.is_primary is distinct from is_primary
      or (is_primary and o.label_uploaded_at is distinct from t.uploaded_at) then
      raise exception 'The label changed on order %. Refresh before removing it.',o.order_number;
    end if;
    if (not _history or o.status='partially_fulfilled') and exists(select from public.shipping_label_scan_checks c join public.ebay_order_lines l on l.id::text=c.line_id
      where l.order_id=o.id and c.consumed_at is not null
        and c.context->'labels' @> jsonb_build_array(jsonb_build_object('ref',_path,'tracking',c.matched_tracking))) then
      raise exception 'This label was used to close items on order %. Keep it for packing history.',o.order_number;
    end if;
    if is_primary then
      doc:=jsonb_build_object('metadata',o.label_metadata,'shipment',o.ebay_shipment_id,
        'uploaded_at',o.label_uploaded_at,'uploaded_by',o.label_uploaded_by,'label_status',o.label_status);
    else
      select * into extra from public.ebay_order_label_events
        where id=any(current_ids) and action in ('extra_label','restored_proof')
        order by created_at desc,id limit 1;
      if _history and not found then raise exception 'This attachment is no longer active. Refresh Order History.'; end if;
      if not found then
        select * into strict extra from public.ebay_order_label_events where id=any(current_ids) order by created_at desc,id limit 1;
      end if;
      doc:=jsonb_build_object('metadata',extra.label_metadata,'shipment',extra.shipment_id,
        'uploaded_at',extra.created_at,'uploaded_by',extra.signed_by,'action',extra.action);
    end if;
    insert into public.ebay_label_archive(audit_id,order_id,order_number,file_path,was_primary,
      attachment,origin,deleted_by,deleted_by_name)
      values(audit,o.id,o.order_number,_path,is_primary,doc,case when _history then 'history' else 'pending' end,actor,who);
    event_ids:=event_ids||current_ids;
  end loop;

  insert into public.ebay_order_label_clear_events(id,order_ids,reason,requested_via,previous_order_labels,previous_label_events)
  select audit,ids,case when _history then 'Deleted a label from Order History'
      else 'Removed a mistaken shipping label from Pending Orders' end,who||' ('||actor::text||')',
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
    if found and (not _history or not exists(select from public.ebay_order_lines l where l.order_id=o.id
        and public.ebay_fulfillment_block(to_jsonb(o),to_jsonb(l)) is not null)) then
      update public.ebay_orders set label_file_path=replacement.label_file_path,label_status=case when o.label_status='completed' then 'completed' else 'label_uploaded' end,
        label_metadata=replacement.label_metadata,ebay_shipment_id=replacement.shipment_id,
        label_uploaded_at=replacement.created_at,label_uploaded_by=replacement.signed_by,updated_at=now() where id=o.id;
      -- Legacy extras can cover other orders where they are still extras.
      if cardinality(replacement.order_ids)=1 then
        update public.ebay_order_label_events set action=case when cutoff is null then 'attached' else 'replaced' end
          where id=replacement.id;
      end if;
      promoted:=promoted+1;
    else
      update public.ebay_orders set label_file_path=null,label_status=case when o.label_status='completed' then 'completed' else 'awaiting_label' end,label_metadata='{}',
        ebay_shipment_id=null,label_uploaded_at=null,label_uploaded_by=null,updated_at=now() where id=o.id;
      cleared:=cleared+1;
    end if;
  end loop;
  for e in select * from public.ebay_order_label_events where id=any(event_ids) order by id
  loop
    keep:=array(select x from unnest(e.order_ids) x where not x=any(ids));
    if cardinality(keep)=0 then
      update public.ebay_order_label_events set action='cleared',
        label_metadata=label_metadata||jsonb_build_object('clearAuditId',audit,'clearedAt',now(),'clearedBy',actor,'clearedByName',who)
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

revoke all on function public.archive_order_label(text,jsonb,boolean) from public,anon,authenticated;

create or replace function public.remove_pending_shipping_label(_path text,_targets jsonb)
returns jsonb language sql security definer set search_path='' as $$
  select public.archive_order_label(_path,_targets,false);
$$;

create function public.delete_history_shipping_label(_path text,_targets jsonb)
returns jsonb language sql security definer set search_path='' as $$
  select public.archive_order_label(_path,_targets,true);
$$;

create function public.deleted_shipping_labels(_search text default '',_offset integer default 0,_restored boolean default false)
returns table(id uuid,order_number text,file_path text,was_primary boolean,file_name text,
  tracking text,deleted_by_name text,deleted_at timestamptz,origin text,restored_by_name text,restored_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select from public.employees where user_id=auth.uid() and active and lower(role)='admin') then
    raise exception 'Only active admins can see deleted labels.' using errcode='42501';
  end if;
  return query select a.id,a.order_number,a.file_path,a.was_primary,a.attachment#>>'{metadata,fileName}',
    coalesce(a.attachment#>>'{metadata,trackingNumber}',a.attachment#>>'{metadata,shippingBarcodeNumber}',
      a.attachment#>>'{metadata,trackingNumbers,0}'),a.deleted_by_name,a.deleted_at,a.origin,a.restored_by_name,a.restored_at
  from public.ebay_label_archive a where (a.restored_at is not null)=_restored and
    strpos(lower(concat_ws(' ',a.order_number,a.deleted_by_name,a.restored_by_name,a.attachment#>>'{metadata,fileName}',a.file_path,
      a.attachment#>>'{metadata,trackingNumber}',a.attachment#>>'{metadata,shippingBarcodeNumber}',
      a.attachment#>>'{metadata,trackingNumbers}')),lower(trim(coalesce(_search,''))))>0
  order by coalesce(a.restored_at,a.deleted_at) desc,a.id limit 26 offset greatest(0,_offset);
end $$;

create function public.restore_history_shipping_label(_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); a public.ebay_label_archive; o public.ebay_orders;
  kind text; meta jsonb; line_ids uuid[]; blocked boolean; signer text;
begin
  select coalesce(nullif(trim(display_name),''),email,actor::text) into signer from public.employees
    where user_id=actor and active and lower(role)='admin';
  if signer is null then raise exception 'Only active admins can restore labels.' using errcode='42501'; end if;
  select * into a from public.ebay_label_archive where id=_id for update;
  if not found then raise exception 'This archive entry is unavailable.'; end if;
  if a.restored_at is not null then return a.restored_as; end if;
  select * into o from public.ebay_orders where id=a.order_id and order_number=a.order_number for update;
  if not found then raise exception 'The original order is unavailable. The label remains in Deleted labels.'; end if;
  perform 1 from storage.objects where bucket_id='ebay-labels' and name=a.file_path for share;
  if not found then raise exception 'The private PDF is missing. The archive record was kept.'; end if;
  select array_agg(l.id order by l.id),
    bool_or(public.ebay_fulfillment_block(to_jsonb(o),to_jsonb(l)) is not null)
    into line_ids,blocked from public.ebay_order_lines l where l.order_id=o.id;
  blocked:=coalesce(blocked,false) or public.ebay_fulfillment_block(to_jsonb(o),'{}'::jsonb) is not null;
  if o.label_file_path=a.file_path or exists(select from public.ebay_order_label_events e
      where e.order_ids @> array[o.id] and e.label_file_path=a.file_path
      and e.action in ('extra_label','restored_proof')) then
    kind:='existing';
  elsif blocked and o.status in ('pending','partially_fulfilled') then
    raise exception 'This order is on hold. The label is still available in Deleted labels.';
  else
    -- Never replace a newer label. Closed orders with a payment or shipping
    -- block regain a proof document only, outside fulfillment and scanning.
    kind:=case when blocked then 'restored_proof'
      when nullif(o.label_file_path,'') is null then 'attached' else 'extra_label' end;
    meta:=coalesce(a.attachment->'metadata','{}'::jsonb)||jsonb_build_object(
      'restoredFrom',a.id,'restoredBy',actor,'restoredAt',now(),'orderNumbers',jsonb_build_array(o.order_number));
    if kind='attached' then
      update public.ebay_orders set label_storage_bucket='ebay-labels',label_file_path=a.file_path,
        label_uploaded_at=coalesce((a.attachment->>'uploaded_at')::timestamptz,now()),
        label_uploaded_by=(a.attachment->>'uploaded_by')::uuid,label_metadata=meta,ebay_shipment_id=a.attachment->>'shipment',
        label_status=case when o.label_status='completed' then 'completed' else 'label_uploaded' end,
        updated_at=now() where id=o.id;
    end if;
    insert into public.ebay_order_label_events(action,order_ids,order_numbers,order_line_ids,shipment_id,
      label_storage_bucket,label_file_path,label_metadata,signed_by,signed_by_email,source)
      values(kind,array[o.id],array[o.order_number],coalesce(line_ids,'{}'::uuid[]),a.attachment->>'shipment',
        'ebay-labels',a.file_path,meta,actor,coalesce(auth.email(),signer),'label-restore');
  end if;
  update public.ebay_label_archive set restored_at=now(),restored_by=actor,restored_by_name=signer,restored_as=kind where id=a.id;
  return kind;
end $$;

revoke all on function public.delete_history_shipping_label(text,jsonb),public.deleted_shipping_labels(text,integer,boolean),
  public.restore_history_shipping_label(uuid) from public,anon;
grant execute on function public.delete_history_shipping_label(text,jsonb),public.deleted_shipping_labels(text,integer,boolean),
  public.restore_history_shipping_label(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
