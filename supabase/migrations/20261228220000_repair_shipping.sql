-- A recorded outcome, a prepared label and a carrier handoff are separate facts.
-- Keep the original intake and any previously closed history intact.
begin;
set local lock_timeout = '3s';

alter table public.repair_cases
  add column resolution text check (resolution in ('repair','exchange')),
  add column completion_photos text[] not null default '{}',
  add column completed_at timestamptz,
  add column completed_by uuid references auth.users(id),
  add column ship_label_path text,
  add column ship_tracking text,
  add column ship_carrier text not null default '' check (length(ship_carrier)<=60),
  add column label_saved_at timestamptz,
  add column label_saved_by uuid references auth.users(id),
  add column sent_at timestamptz,
  add column sent_by uuid references auth.users(id),
  add constraint repair_completion_data check (
    (completed_at is null and completed_by is null and resolution is null and cardinality(completion_photos)=0)
    or (received_at is not null and completed_at is not null and completed_by is not null
      and resolution is not null and cardinality(completion_photos) between 1 and 10)),
  add constraint repair_shipping_data check (
    (ship_label_path is null and ship_tracking is null and label_saved_at is null and label_saved_by is null)
    or (completed_at is not null and ship_label_path is not null and ship_tracking is not null
      and label_saved_at is not null and label_saved_by is not null)),
  add constraint repair_handoff_data check (
    (sent_at is null and sent_by is null)
    or (sent_at is not null and sent_by is not null and label_saved_at is not null
      and status='closed' and sent_at=ended_at));

-- The item remains physically in store until sent. Historical manual closures
-- without a recorded shipment must never be presented as carrier handoffs.
alter table public.repair_cases add column phase text generated always as (
  case when sent_at is not null then 'sent'
       when ended_at is not null then status
       when label_saved_at is not null then 'ready_to_ship'
       when completed_at is not null then 'needs_label'
       else status end
) stored;
create index repair_ship_tracking on public.repair_cases(ship_tracking) where ship_tracking is not null;
alter table public.repair_case_events drop constraint repair_case_events_action_check,
  add constraint repair_case_events_action_check check (action in
    ('create','edit','receive','close','cancel','complete','label','send'));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
  ('repair-completion-photos','repair-completion-photos',false,20971520,array['image/jpeg','image/png','image/webp']),
  ('repair-shipping-labels','repair-shipping-labels',false,10485760,array['application/pdf']);
create policy repair_dispatch_upload on storage.objects for insert to authenticated
with check (public.can_access_customer_followups() and split_part(name,'/',1)=auth.uid()::text and (
  (bucket_id='repair-completion-photos' and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|png|webp)$') or
  (bucket_id='repair-shipping-labels' and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}\.pdf$')
));
create policy repair_dispatch_read on storage.objects for select to authenticated
using (bucket_id in ('repair-completion-photos','repair-shipping-labels') and public.can_access_customer_followups()
  and exists (select 1 from public.repair_cases r where
    (bucket_id='repair-completion-photos' and name=any(r.completion_photos)) or
    (bucket_id='repair-shipping-labels' and name=r.ship_label_path)));

-- Keep a single public write API. Old clients cannot use the former free-text
-- close action to bypass the photo, label and handoff checks.
alter function public.save_repair_case(uuid,text,jsonb) rename to save_repair_intake;
revoke all on function public.save_repair_intake(uuid,text,jsonb) from public,anon,authenticated;

create function public.save_repair_case(_request_id uuid,_action text,_details jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  staff uuid:=auth.uid();
  staff_name text;
  c public.repair_cases;
  prev public.repair_case_events;
  paths text[];
  path text;
  prefix text:=staff::text||'/'||_request_id::text||'/';
  tracking_no text;
  event_time timestamptz;
  note text:=btrim(coalesce(_details->>'note',''));
begin
  if not public.can_access_customer_followups() then
    raise exception 'Active inventory staff access required' using errcode='42501';
  end if;
  if _action='close' then raise exception 'Record the work, shipping label and handoff to finish this case.'; end if;
  if _request_id is null or _action is null or _action not in ('create','receive','edit','cancel','complete','label','send')
    or jsonb_typeof(_details) is distinct from 'object' or length(_details::text)>12000 then
    raise exception 'Invalid service request.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('public.repair_cases',0));
  select * into prev from public.repair_case_events where actor=staff and request_id=_request_id;
  if found then
    if prev.action<>_action or prev.details<>_details then raise exception 'This request was already saved. Refresh before editing.'; end if;
    return (select to_jsonb(r) from public.repair_cases r where r.id=prev.case_id);
  end if;
  if _action in ('create','receive','edit','cancel') then
    if _action='edit' and exists(select 1 from public.repair_cases r where r.id=(_details->>'id')::uuid
      and r.completed_at is not null and (r.kind is distinct from (_details->>'kind')
        or r.instructions is distinct from btrim(_details->>'instructions'))) then
      raise exception 'Keep the original request with the completed work.';
    end if;
    if _action in ('create','edit','receive') then
      tracking_no:=public.shipping_scan_tracking(public.customer_return_tracking_number(
        public.shipping_scan_clean(case when _action='receive' then _details->>'verified_tracking' else _details->>'tracking' end)));
      if exists(select 1 from public.repair_cases where ship_tracking=tracking_no) then
        raise exception 'This is a shipping label to a customer. Scan the incoming label.';
      end if;
    end if;
    return public.save_repair_intake(_request_id,_action,_details);
  end if;

  select * into c from public.repair_cases where id=(_details->>'id')::uuid for update;
  if not found or c.revision is distinct from (_details->>'revision')::int or c.ended_at is not null then
    raise exception 'This case has changed. Refresh and check its current status.';
  end if;
  select coalesce(nullif(display_name,''),email,'Staff') into staff_name
    from public.employees where user_id=staff and active limit 1;
  event_time:=clock_timestamp();
  if _action='complete' then
    if c.phase<>'in_store' then raise exception 'Check in the item before recording work. Check whether it was already completed.'; end if;
    if coalesce(_details->>'resolution','') not in ('repair','exchange')
      or not (_details @> '{"verified":true}') or length(note)>1000 then
      raise exception 'Choose the actual outcome and confirm the item has been checked.';
    end if;
    if jsonb_typeof(_details->'photos') is distinct from 'array' then raise exception 'Attach at least one completion photo.'; end if;
    paths:=array(select jsonb_array_elements_text(_details->'photos'));
    if cardinality(paths) not between 1 and 10 or (select count(distinct p) from unnest(paths) p)<>cardinality(paths) then
      raise exception 'Attach 1 to 10 distinct completion photos.';
    end if;
    if exists (select 1 from unnest(paths) p where left(p,length(prefix))<>prefix or not exists (
      select 1 from storage.objects o where o.bucket_id='repair-completion-photos' and o.name=p
        and o.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp')
        and (o.metadata->>'size')::bigint between 1 and 20971520)) then
      raise exception 'A completion photo is missing or invalid. Check the uploads and retry.';
    end if;
    update public.repair_cases set resolution=_details->>'resolution',outcome=note,completion_photos=paths,
      completed_at=event_time,completed_by=staff,revision=revision+1 where id=c.id returning * into c;
  elsif _action='label' then
    if c.phase not in ('needs_label','ready_to_ship') then raise exception 'Save the checked outcome and photos first.'; end if;
    path:=_details->>'ship_label_path';
    if path is null or left(path,length(prefix))<>prefix or not exists (
      select 1 from storage.objects o where o.bucket_id='repair-shipping-labels' and o.name=path
        and o.metadata->>'mimetype'='application/pdf' and (o.metadata->>'size')::bigint between 1 and 10485760
    ) then raise exception 'Upload the shipping label for the trip back to the customer.'; end if;
    tracking_no:=public.shipping_scan_tracking(public.customer_return_tracking_number(public.shipping_scan_clean(_details->>'ship_tracking')));
    if tracking_no is null or tracking_no !~ '[0-9]' or tracking_no ~ '^([A-Z0-9])\1+$' then
      raise exception 'Enter the full tracking number printed on the shipping label.';
    end if;
    if tracking_no=public.shipping_scan_tracking(c.order_snapshot->>'outbound_tracking')
      or exists(select 1 from public.shipping_label_scan_index where tracking=tracking_no)
      or exists(select 1 from public.repair_cases r where tracking_no in (r.tracking,r.received_tracking)
        or (r.ship_tracking=tracking_no and r.sent_at<c.received_at)) then
      raise exception 'Use a new shipping label. That number belongs to an earlier shipment or an incoming return.';
    end if;
    if exists(select 1 from public.repair_cases r where r.id<>c.id and r.ship_tracking=tracking_no and
      coalesce(nullif(lower(r.order_snapshot->>'buyer_username'),''),r.order_snapshot->>'order_id') is distinct from
      coalesce(nullif(lower(c.order_snapshot->>'buyer_username'),''),c.order_snapshot->>'order_id')) then
      raise exception 'This shipping number belongs to another customer.';
    end if;
    update public.repair_cases set ship_label_path=path,ship_tracking=tracking_no,
      ship_carrier=btrim(coalesce(_details->>'ship_carrier','')),label_saved_at=event_time,label_saved_by=staff,
      revision=revision+1 where id=c.id returning * into c;
  else
    if c.phase<>'ready_to_ship' or not (_details @> '{"confirmed_handoff":true}')
      or c.ship_tracking is distinct from (_details->>'ship_tracking') then
      raise exception 'Review the current shipping label and confirm the carrier handoff.';
    end if;
    if not exists(select 1 from storage.objects o where o.bucket_id='repair-shipping-labels' and o.name=c.ship_label_path)
      or exists(select 1 from unnest(c.completion_photos) p where not exists (
        select 1 from storage.objects o where o.bucket_id='repair-completion-photos' and o.name=p
      )) then raise exception 'The saved label or completion photos are missing. Check the case before shipping.'; end if;
    update public.repair_cases set status='closed',sent_at=event_time,sent_by=staff,ended_at=event_time,
      revision=revision+1 where id=c.id returning * into c;
  end if;
  insert into public.repair_case_events(case_id,revision,action,actor,actor_name,request_id,details,created_at)
    values(c.id,c.revision,_action,staff,staff_name,_request_id,_details,event_time);
  return to_jsonb(c);
end $$;

revoke all on function public.save_repair_case(uuid,text,jsonb) from public,anon;
grant execute on function public.save_repair_case(uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
