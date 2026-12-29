begin;
-- Delivered packages leave the active queue. Use spare worker slots for a
-- history-only GET when a recent delivery has no detailed carrier record.
alter table public.shipment_watch_packages add column delivery_history_attempt_at timestamptz;
create function public.shipment_delivery_history_jobs(_slots integer)
returns jsonb language sql security definer set search_path='' as $$
 with missing as (
   select p.id from public.shipment_watch_packages p
   where p.stopped_at is null and p.delivered_at between now()-interval '24 hours' and now()
     and p.registration_attempt_at is not null and p.registered_at is not null and p.carrier is not null
     and p.packed_at>now()-interval '90 days' and p.last_error is null
     and (p.review_reason is null or (p.tracking_verified_at is not null and p.review_reason like 'eBay lists multiple labels%'))
     and (p.delivery_history_attempt_at is null or p.delivery_history_attempt_at<now()-interval '1 hour')
     and not exists(select from public.shipment_carrier_scans c where c.package_id=p.id and c.kind in ('delivered','package_delivered'))
     and exists(select from public.shipment_watch_settings where singleton and enabled and secret_id is not null)
   order by p.delivered_at desc,p.id limit greatest(0,least(coalesce(_slots,0),15)) for update of p skip locked
 ), marked as (
   update public.shipment_watch_packages p set delivery_history_attempt_at=now()
   from missing m where m.id=p.id returning p.id,p.carrier,p.tracking_number
 )
 select coalesce(jsonb_agg(to_jsonb(m)||jsonb_build_object('mode','delivery_history')),'[]') from marked m
$$;
revoke all on function public.shipment_delivery_history_jobs(integer) from public,anon,authenticated;
grant execute on function public.shipment_delivery_history_jobs(integer) to service_role;

-- Reuse the bounded scan insert. Do not reopen deliveries or rewrite their
-- acceptance, delivery, status, ETA, last check, error or alert clocks.
do $patch$
declare
 f text:=pg_get_functiondef('public.shipment_watch_apply(uuid,jsonb)'::regprocedure);
 apply_step text:='perform public.shipment_watch_apply_carrier(_id,_event);';
 read_status text:='event_at:=(_event->>''status_at'')::timestamptz;';
 log_step text:='if jsonb_typeof(_event->''scans'')=''array'' then';
 reader text:=pg_get_functiondef('public.shipment_carrier_day(text,date)'::regprocedure);
begin
 if strpos(f,apply_step)=0 or strpos(f,log_step)=0 or strpos(f,read_status)<strpos(f,log_step)
    or strpos(f,'p.stopped_at is not null or p.last_error is not null')=0
    or strpos(reader,'when p.registered_at is null')=0 then raise exception 'Unexpected carrier log functions';end if;
 f:=replace(f,apply_step,'if _event->>''movement_check_source'' is distinct from ''delivery_history'' then '||apply_step||' end if;');
 f:=replace(f,log_step,$check$
 if _event->>'movement_check_source'='delivery_history' then
   if p.delivered_at is null or p.registered_at is null
      or p.delivery_history_attempt_at is null or p.delivery_history_attempt_at<now()-interval '1 hour'
      or p.carrier is distinct from _event->>'carrier' or p.tracking_number is distinct from _event->>'tracking_number'
      or (_event->>'delivered_at')::timestamptz is distinct from p.delivered_at
   then return; end if;
 end if;
 $check$||log_step);
 f:=replace(f,read_status,'if _event->>''movement_check_source''=''delivery_history'' then return; end if; '||read_status);
 execute f;
 execute replace(reader,'when p.registered_at is null',
   'when p.registered_at is not null and p.carrier_status=''UNKNOWN'' then ''Carrier status unavailable'' when p.registered_at is null');
end $patch$;
notify pgrst,'reload schema';
commit;
