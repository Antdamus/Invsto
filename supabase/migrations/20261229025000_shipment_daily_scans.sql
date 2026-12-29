begin;
-- Scope by actual carrier day, independently of payout state and open-order queues.
-- Build the two midnights separately so daylight-saving days are handled correctly.
create function public.shipment_carrier_day(_platform text default 'all', _day date default null)
returns jsonb language plpgsql stable security definer set search_path='' set statement_timeout='10s' as $$
declare
  today date:=(statement_timestamp() at time zone 'America/New_York')::date;
  d date:=coalesce(_day,today);
  first_at timestamptz;
  until_at timestamptz;
begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) or not exists (
   select 1 from public.employees where user_id=auth.uid() and active and lower(role)='admin'
 ) then raise exception 'Active admin access required' using errcode='42501'; end if;
 if _platform is null or _platform not in ('all','ebay','tiktok','whatnot') then
   raise exception 'Unknown marketplace';
 end if;
 if not isfinite(d) or d>today then raise exception 'Choose today or an earlier date'; end if;
 first_at:=d::timestamp at time zone 'America/New_York';
 until_at:=(d+1)::timestamp at time zone 'America/New_York';
 return (
 with log as materialized (
   select package_id,scanned_at,kind,details from public.shipment_carrier_scans
   where scanned_at>=first_at and scanned_at<until_at and scanned_at<=statement_timestamp()
 ), scope as materialized (
   select p.id,p.tracking_number,p.carrier,p.accepted_at,p.last_movement_at,p.delivered_at,
     p.delivered_at is null and not p.marketplace_delivered as active,p.last_checked_at,
     case when p.carrier is null then 'Carrier unverified'
       when p.review_reason is not null and not (p.tracking_verified_at is not null and p.review_reason like 'eBay lists multiple labels%') then 'Review tracking'
       when p.last_error is not null then 'Check failed'
       when p.registered_at is null then 'Awaiting registration'
       when p.last_checked_at is null or p.last_checked_at<statement_timestamp()-interval '30 minutes' then 'Check overdue'
     end as issue
   from public.shipment_watch_packages p
   where p.stopped_at is null
     and (p.delivered_at is null and not p.marketplace_delivered or p.id in (select package_id from log)
       or p.accepted_at>=first_at and p.accepted_at<until_at
       or p.last_movement_at>=first_at and p.last_movement_at<until_at
       or p.delivered_at>=first_at and p.delivered_at<until_at)
     and (_platform='all' or exists(select 1 from public.shipment_watch_items i where i.package_id=p.id and i.platform=_platform))
 ), events as (
   select * from log
   union all
   -- Older shipments have only the validated first, latest and delivery times.
   -- Do not count a snapshot a second time when the detailed event is available.
   select p.id,v.at,case when v.at=p.delivered_at then 'delivered'
     when v.at=p.accepted_at then 'first' else 'transit' end,null::text
   from scope p cross join lateral (
     select distinct t.at from (values(p.accepted_at),(p.last_movement_at),(p.delivered_at)) t(at)
     where t.at>=first_at and t.at<until_at and t.at<=statement_timestamp()
   ) v
   where not exists(select 1 from log l where l.package_id=p.id and l.scanned_at=v.at)
 ), grouped as (
   select package_id,jsonb_agg(jsonb_build_object('at',scanned_at,'kind',kind,'details',details)
     order by scanned_at desc,kind) scans
   from events group by package_id
 ), packages as (
   select p.id,p.carrier,p.tracking_number,
     least(p.accepted_at,p.last_movement_at,p.delivered_at,
       (select min(l.scanned_at) from public.shipment_carrier_scans l where l.package_id=p.id)) as first_scan,
     g.scans,coalesce((select jsonb_agg(to_jsonb(o) order by o.platform,o.order_number) from (
       select i.platform,i.order_id,max(i.order_number) order_number
       from public.shipment_watch_items i where i.package_id=p.id and (_platform='all' or i.platform=_platform)
       group by i.platform,i.order_id
     ) o),'[]') as orders
   from scope p join grouped g on g.package_id=p.id
 )
 select jsonb_build_object(
   'day',d,'today',today,'as_of',statement_timestamp(),
   'packages',coalesce((select jsonb_agg(to_jsonb(q)) from packages q),'[]'),
   'active',(select count(*) from scope where active),
   'issues',coalesce((select jsonb_agg(jsonb_build_object('id',id,'tracking_number',tracking_number,
     'issue',issue,'last_checked_at',last_checked_at) order by last_checked_at nulls first)
     from scope where active and issue is not null),'[]'),
   'latest_check',(select max(last_checked_at) from scope where active),
   'enabled',s.enabled and s.secret_id is not null,'webhook',s.webhook_id is not null,
   'worker_error',s.last_error is not null
 ) from public.shipment_watch_settings s where s.singleton
 );
end$$;
revoke all on function public.shipment_carrier_day(text,date) from public,anon,authenticated;
grant execute on function public.shipment_carrier_day(text,date) to authenticated;
notify pgrst,'reload schema';
commit;
