begin;
set local lock_timeout='4s';

-- One row per *new* manual attachment (there is one event per order).
-- The existing label audit stays order-wide for printing and scan lookup.
create table public.ebay_label_tracking_jobs (
  event_id uuid primary key references public.ebay_order_label_events(id),
  order_id uuid not null, order_number text not null, buyer text not null,
  line_ids uuid[] not null, items jsonb not null, carrier text not null, tracking text not null,
  state text not null default 'queued' check(state in ('queued','sent','existing','review')),
  detail text, attempts integer not null default 0, next_attempt timestamptz not null default now(),
  ticket uuid, run_id uuid, lease_until timestamptz, post_started_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  retried_by uuid
);
create unique index ebay_label_one_worker_per_order on public.ebay_label_tracking_jobs(order_id) where run_id is not null;
create index ebay_label_jobs_ready on public.ebay_label_tracking_jobs(next_attempt) where state='queued';
create index ebay_label_jobs_prior on public.ebay_label_tracking_jobs(order_id) where post_started_at is not null;
alter table public.ebay_label_tracking_jobs enable row level security;
revoke all on public.ebay_label_tracking_jobs from public,anon,authenticated;
grant select(event_id,state,detail,carrier) on public.ebay_label_tracking_jobs to authenticated;
create policy staff_tracking_results on public.ebay_label_tracking_jobs for select to authenticated
  using ((select public.can_manage_inventory()));
grant select,update on public.ebay_label_tracking_jobs to service_role;

create function public.ebay_label_items(_order uuid,_lines uuid[]) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_agg(jsonb_build_object('lineItemId',l.transaction_id,'legacyItemId',l.item_number,
    'quantity',l.quantity) order by l.id)
  from public.ebay_order_lines l where l.order_id=_order and l.id=any(_lines);
$$;

-- Private helper: only invoked with event IDs returned by the attachment RPC.
create function public.queue_ebay_label_tracking(_event uuid,_lines uuid[],_carrier text) returns void
language plpgsql security definer set search_path='' as $$
declare
  e public.ebay_order_label_events; o public.ebay_orders; codes jsonb; code text; items jsonb;
begin
  select * into strict e from public.ebay_order_label_events where id=_event
    and source='manual-label-upload' and action in ('attached','extra_label')
    and cardinality(order_ids)=1 and label_storage_bucket='ebay-labels';
  select * into strict o from public.ebay_orders where id=e.order_ids[1];
  codes:=e.label_metadata->'trackingNumbers';
  code:=codes->>0;
  if jsonb_array_length(codes) is distinct from 1 or code is distinct from e.label_metadata->>'trackingNumber'
    or not coalesce(case _carrier
      when 'FedEx' then code ~ '^([0-9]{12}|[0-9]{15}|[0-9]{20}|[0-9]{22})$'
      when 'UPS' then code ~ '^1Z[A-Z0-9]{16}$'
      when 'USPS' then code ~ '^(9[0-9]{19,21}|[A-Z]{2}[0-9]{9}US)$'
      when 'DHL' then code ~ '^[0-9]{10}$' end,false)
  then raise exception 'Check the carrier and enter one tracking number for this label.'; end if;
  items:=public.ebay_label_items(o.id,_lines);
  if o.order_number !~ '^[0-9]{2}-[0-9]{5}-[0-9]{5}$' or nullif(trim(o.buyer_username),'') is null
    or e.order_numbers is distinct from array[o.order_number]::text[]
    or coalesce(cardinality(_lines),0)=0 or jsonb_array_length(items) is distinct from cardinality(_lines)
    or not (_lines <@ e.order_line_ids)
    or exists(select from public.ebay_order_lines l where l.id=any(_lines)
      and (l.line_status<>'pending' or coalesce(l.fulfilled_quantity,0)<>0))
  then raise exception 'Review the selected eBay orders and items before sending tracking.'; end if;
  insert into public.ebay_label_tracking_jobs(event_id,order_id,order_number,buyer,line_ids,items,carrier,tracking)
    values(e.id,o.id,o.order_number,o.buyer_username,_lines,items,_carrier,code);
end $$;

-- pg_net delivers only after commit. Cron recovers crashes, transport outages
-- and batches larger than ten, without relying on the browser staying open.
create function public.dispatch_ebay_label_tracking() returns void
language plpgsql security definer set search_path='' as $$
declare token uuid:=gen_random_uuid();
begin
  if not pg_try_advisory_xact_lock(hashtextextended('dispatch-ebay-label-tracking',0)) then return; end if;
  update public.ebay_label_tracking_jobs set ticket=null,run_id=null,lease_until=null,
    state=case when attempts>=5 then 'review' else 'queued' end,
    detail='No confirmation received. Check eBay before retrying.',updated_at=now()
    where state='queued' and lease_until<now();
  with ready as (
    select distinct on(j.order_id) j.event_id,j.order_id,j.created_at
    from public.ebay_label_tracking_jobs j
    where j.state='queued' and j.next_attempt<=now() and j.run_id is null
      and not exists(select from public.ebay_label_tracking_jobs busy where busy.order_id=j.order_id and busy.run_id is not null)
    order by j.order_id,j.created_at,j.event_id
  )
  update public.ebay_label_tracking_jobs j set ticket=token,run_id=gen_random_uuid(),
    lease_until=now()+interval '2 minutes',attempts=attempts+1,updated_at=now()
  where j.event_id in (select event_id from ready order by created_at limit 10) and state='queued' and run_id is null;
  if not found then return; end if;
  perform net.http_post(url:='https://byhytmarmigalvawkedi.supabase.co/functions/v1/ebay-label-tracking',
    headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('ticket',token),timeout_milliseconds:=60000);
exception when others then
  -- A transient dispatch failure must never prevent saving the PDF.
  raise warning 'Tracking dispatch deferred (%)',sqlstate;
end $$;

create function public.claim_ebay_label_tracking(_ticket uuid) returns setof public.ebay_label_tracking_jobs
language sql security definer set search_path='' as $$
  update public.ebay_label_tracking_jobs set ticket=null
    where ticket=_ticket and state='queued' and lease_until>now() returning *;
$$;

create function public.reserve_ebay_label_post(_id uuid,_run uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  update public.ebay_label_tracking_jobs j set post_started_at=clock_timestamp()
  from public.ebay_orders o, public.ebay_order_label_events e
  where j.event_id=_id and j.run_id=_run and j.ticket is null and j.state='queued'
    and j.post_started_at is null and j.lease_until>now()+interval '20 seconds'
    and e.id=j.event_id and e.action in ('attached','extra_label') and e.source='manual-label-upload'
    and e.order_ids=array[j.order_id] and e.label_metadata->'trackingNumbers'=jsonb_build_array(j.tracking)
    and o.id=j.order_id and o.order_number=j.order_number and o.buyer_username=j.buyer
    and public.ebay_label_items(j.order_id,j.line_ids)=j.items
    and not exists(select from public.ebay_order_lines l where l.order_id=j.order_id
      and public.ebay_fulfillment_block(to_jsonb(o),to_jsonb(l)) is not null)
    and not exists(select from public.ebay_label_tracking_jobs prior where prior.order_id=j.order_id
      and prior.post_started_at is not null and prior.line_ids && j.line_ids);
  return found;
end $$;

-- Preserve the original storage checks, locks, audit records and request
-- fingerprint. Old clients and label-only saves do not opt into eBay writes.
alter function public.attach_manual_shipping_labels(uuid,jsonb) rename to attach_manual_shipping_labels_local;
revoke all on function public.attach_manual_shipping_labels_local(uuid,jsonb) from public,anon,authenticated;
create function public.attach_manual_shipping_labels(_request_id uuid,_labels jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  saved jsonb; label jsonb; chosen uuid[]; covered uuid[]; ids uuid[]; event record; seen uuid[]:='{}';
begin
  saved:=public.attach_manual_shipping_labels_local(_request_id,_labels);
  if saved->>'already_saved'='true' then return saved; end if;
  for label in select value from jsonb_array_elements(_labels) where value ? 'ebay_line_ids'
  loop
    select array_agg(value::uuid) into chosen from jsonb_array_elements_text(label->'ebay_line_ids');
    select array_agg(value::uuid) into covered from jsonb_array_elements_text(label->'order_ids');
    if covered && seen or coalesce(cardinality(chosen),0)=0
      or (select count(*) from public.ebay_order_lines where order_id=any(covered) and id=any(chosen))<>cardinality(chosen)
      or (select count(distinct lower(trim(buyer_username))) from public.ebay_orders where id=any(covered))<>1
      or (select count(*) from jsonb_array_elements(_labels) a where a->>'path'=label->>'path')<>1
    then raise exception 'Select one eBay label per order, with items for a single buyer.'; end if;
    seen:=seen||covered;
    for event in select e.id,e.order_ids[1] as order_id from public.ebay_order_label_events e
      where e.id in (select value::uuid from jsonb_array_elements_text(saved->'event_ids'))
        and e.label_file_path=label->>'path' and e.order_ids[1]=any(covered)
    loop
      select array_agg(id order by id) into ids from public.ebay_order_lines
        where order_id=event.order_id and id=any(chosen);
      perform public.queue_ebay_label_tracking(event.id,ids,label#>>'{metadata,carrier}');
    end loop;
  end loop;
  if cardinality(seen)>0 then perform public.dispatch_ebay_label_tracking(); end if;
  return saved || jsonb_build_object('ebay_orders',cardinality(seen));
end $$;

create function public.retry_ebay_label_tracking(_event_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.can_manage_inventory() then
    raise exception 'Inventory access required.' using errcode='42501';
  end if;
  update public.ebay_label_tracking_jobs set state='queued',detail=null,next_attempt=now(),attempts=0,
    retried_by=auth.uid(),post_started_at=null,updated_at=now()
  where event_id=_event_id and state='review' and run_id is null;
  if found then perform public.dispatch_ebay_label_tracking(); end if;
end $$;

revoke all on function public.ebay_label_items(uuid,uuid[]),public.queue_ebay_label_tracking(uuid,uuid[],text),
  public.dispatch_ebay_label_tracking(),public.claim_ebay_label_tracking(uuid),
  public.reserve_ebay_label_post(uuid,uuid),public.attach_manual_shipping_labels(uuid,jsonb),
  public.retry_ebay_label_tracking(uuid) from public,anon,authenticated;
grant execute on function public.attach_manual_shipping_labels(uuid,jsonb),public.retry_ebay_label_tracking(uuid) to authenticated;
grant execute on function public.claim_ebay_label_tracking(uuid),public.reserve_ebay_label_post(uuid,uuid) to service_role;
select cron.schedule('invsto-ebay-label-tracking','* * * * *','select public.dispatch_ebay_label_tracking();');
notify pgrst,'reload schema';
commit;
