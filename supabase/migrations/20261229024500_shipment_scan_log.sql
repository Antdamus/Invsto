begin;
-- This is a log of carrier event times, separate from the worker's audit trail.
create table public.shipment_carrier_scans (
  package_id uuid not null references public.shipment_watch_packages(id) on delete cascade,
  scanned_at timestamptz not null,
  kind text not null check(length(kind) between 1 and 48),
  details text not null default '' check(length(details)<=240),
  primary key(package_id,scanned_at,kind)
);
create index shipment_carrier_scans_day on public.shipment_carrier_scans(scanned_at,package_id);
alter table public.shipment_carrier_scans enable row level security;
revoke all on public.shipment_carrier_scans from public,anon,authenticated;

-- Keep identity checks, movement certification, retry delays and ETA handling.
-- A delayed webhook may fill a gap but may never move current status backwards.
do $patch$
declare
 f text:=pg_get_functiondef('public.shipment_watch_apply(uuid,jsonb)'::regprocedure);
 anchor constant text:='event_at:=(_event->>''status_at'')::timestamptz;';
 schedule constant text:='next_check_at=least(next_check_at,';
begin
 if strpos(f,'public.shipment_watch_apply_carrier(_id,_event)')=0
    or strpos(f,'p.stopped_at is not null or p.last_error is not null')=0
    or strpos(f,anchor)=0 or strpos(f,'record_eta:=')=0 or strpos(f,schedule)=0
    or strpos(f,'shipment_carrier_scans')>0 then
   raise exception 'Unexpected shipment tracking writer';
 end if;
 f:=replace(f,anchor,$body$
 if jsonb_typeof(_event->'scans')='array' then
   insert into public.shipment_carrier_scans as prior(package_id,scanned_at,kind,details)
   select _id,s.at,s.kind,left(max(coalesce(s.details,'')),240)
   from jsonb_to_recordset(_event->'scans') as s(at timestamptz,kind text,details text)
   where s.at between p.packed_at-interval '30 days' and statement_timestamp()
     and s.kind in ('package_accepted','package_arrived','package_departed','package_processed',
       'out_for_delivery','package_delivered','package_forwarded','package_processing',
       'delivery_attempted','notice_left','delivered','returned','transit',
       'package_held','pickup_available','package_damaged','location_inaccessible')
   group by s.at,s.kind
   on conflict(package_id,scanned_at,kind) do update set details=excluded.details
     where prior.details='' and excluded.details<>'';
 end if;
 $body$||anchor);
 -- Keep webhooks immediate. For already registered active tracking, schedule
 -- a catch-up lookup after 15 minutes. Never postpone an earlier deadline.
 f:=replace(f,schedule,schedule||$body$
    case when p.registration_attempt_at is not null and p.delivered_at is null and not p.marketplace_delivered
         then now()+interval '15 minutes' else next_check_at end,$body$);
 execute f;
end $patch$;
commit;
