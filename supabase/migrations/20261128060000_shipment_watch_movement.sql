-- A platform ship-by date governs handoff; a separate clock follows actual carrier movement.
alter table public.shipment_watch_packages add column last_movement_at timestamptz,
 add column movement_due_at timestamptz,add column movement_checked_at timestamptz;

create function public.shipment_watch_movement_due(_scan timestamptz) returns timestamptz
language plpgsql immutable strict set search_path='' as $$
declare local_scan timestamp:=_scan at time zone 'America/New_York';d date:=local_scan::date+1;
begin
 while extract(isodow from d)>5 loop d:=d+1;end loop;
 return (d+local_scan::time) at time zone 'America/New_York';
end$$;

-- Keep the established carrier validation and updates, then add monotonic movement evidence.
alter function public.shipment_watch_apply(uuid,jsonb) rename to shipment_watch_apply_carrier;
revoke all on function public.shipment_watch_apply_carrier(uuid,jsonb) from public,anon,authenticated,service_role;
create function public.shipment_watch_apply(_id uuid,_event jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare p public.shipment_watch_packages;movement timestamptz;deadline timestamptz;event_at timestamptz;
begin
 perform public.shipment_watch_apply_carrier(_id,_event);
 select * into p from public.shipment_watch_packages where id=_id for update;
 if not found or p.stopped_at is not null or p.last_error is not null or coalesce((_event->>'movement_checked')::boolean,false)=false then return;end if;
 event_at:=(_event->>'status_at')::timestamptz;
 -- Old webhook snapshots must not certify that a later scan is still the latest.
 if p.status_at is not null and (event_at is null or event_at<p.status_at) then return;end if;
 movement:=(_event->>'last_movement_at')::timestamptz;
 if movement>now() or movement<p.packed_at-interval '30 days' then
  update public.shipment_watch_packages set last_error='Carrier movement dates need verification.',next_check_at=now()+interval '1 hour' where id=_id;return;
 end if;
 movement:=greatest(p.last_movement_at,movement,p.accepted_at);
 deadline:=public.shipment_watch_movement_due(movement);
 if movement is distinct from p.last_movement_at and movement is not null then
  insert into public.shipment_watch_events(package_id,kind,details) values(_id,'movement',
   'Latest carrier scan: '||to_char(movement at time zone 'America/New_York','YYYY-MM-DD HH24:MI')||' ET. Follow up after one business day without a new movement scan.');
 end if;
 update public.shipment_watch_packages set last_movement_at=movement,movement_due_at=deadline,movement_checked_at=now(),
  next_check_at=case when deadline>now() then least(next_check_at,deadline) else next_check_at end,updated_at=now() where id=_id;
end$$;
revoke all on function public.shipment_watch_apply(uuid,jsonb),public.shipment_watch_movement_due(timestamptz) from public,anon,authenticated;
grant execute on function public.shipment_watch_apply(uuid,jsonb) to service_role;

create or replace function public.shipment_watch_state(p public.shipment_watch_packages) returns text
language sql stable set search_path='' as $$
 select case when p.stopped_at is not null then 'stopped' when p.review_reason is not null then 'review'
 when p.delivered_at is not null or p.marketplace_delivered then 'delivered'
 when p.carrier_status in('RETURNED','FAILURE') then 'exception'
 when p.carrier is null then 'needs_carrier' when p.last_checked_at is null then 'unverified'
 when p.last_error is not null or p.last_checked_at<now()-interval '12 hours' or p.carrier_status='UNKNOWN' then 'unavailable'
 when p.accepted_at is not null then case
  when p.movement_checked_at is null or p.movement_checked_at<now()-interval '12 hours'
   or (p.movement_due_at<=now() and p.movement_checked_at<p.movement_due_at) then 'unavailable'
  when p.movement_due_at<=now() then 'stalled' else 'moving' end
 when p.carrier_status='PRE_TRANSIT' and p.due_at<=now() then 'overdue' else 'awaiting' end
$$;

create function public.shipment_watch_alert_needed(p public.shipment_watch_packages) returns boolean
language sql stable set search_path='' as $$
 select public.shipment_watch_state(p) in('overdue','stalled','exception')
 or (public.shipment_watch_state(p) in('unavailable','unverified','needs_carrier') and
  case when p.accepted_at is not null then (p.movement_checked_at is not null or p.last_error is not null)
   and coalesce(p.movement_due_at,public.shipment_watch_movement_due(p.accepted_at))<=now()
   else p.due_at<=now() end)
$$;
revoke all on function public.shipment_watch_alert_needed(public.shipment_watch_packages) from public,anon,authenticated;

create or replace function public.shipment_watch_alerts() returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into public.task_notifications(recipient_user_id,source,task_id,notification_type,title,body,priority,metadata)
 select distinct e.user_id,'order',p.id,'shipment_watch_alert',
  case public.shipment_watch_state(p) when 'overdue' then 'Closed package has no carrier scan'
   when 'stalled' then 'Package has no carrier movement'
   when 'exception' then 'Carrier reported a shipment problem' else 'Closed package needs a tracking check' end,
  'Tracking '||p.tracking_number||'. '||case public.shipment_watch_state(p)
   when 'stalled' then 'The carrier received this package, but no new movement scan has been reported for one business day. Open Shipment Watch to follow up.'
   when 'overdue' then 'The carrier still reports pre-transit after '||case when p.due_source='ebay' then 'the eBay ship-by deadline.' else 'the Invsto fallback deadline.' end
   else 'Open Shipment Watch to review the package and tracking status.' end,
  'high',jsonb_build_object('shipment_id',p.id,'state',public.shipment_watch_state(p),'due_at',p.due_at,'due_source',p.due_source,
   'last_movement_at',p.last_movement_at,'movement_due_at',p.movement_due_at)
 from public.shipment_watch_packages p join public.employees e on e.active is distinct from false and (e.role='admin' or e.user_id=p.created_by)
 where e.user_id is not null and (p.source<>'historical' or p.last_checked_at is not null or p.imported_at<now()-interval '1 day')
 and p.stopped_at is null and p.delivered_at is null and not p.marketplace_delivered and public.shipment_watch_alert_needed(p)
 on conflict(recipient_user_id,task_id,notification_type) where notification_type='shipment_watch_alert'
 do update set title=excluded.title,body=excluded.body,metadata=excluded.metadata,read_at=null,created_at=now()
 where task_notifications.metadata->>'state' is distinct from excluded.metadata->>'state'
  or task_notifications.metadata->>'resolved'='true'
  or task_notifications.metadata->>'due_at' is distinct from excluded.metadata->>'due_at'
  or task_notifications.metadata->>'last_movement_at' is distinct from excluded.metadata->>'last_movement_at';
 update public.task_notifications n set read_at=coalesce(n.read_at,now()),metadata=n.metadata||'{"resolved":true}'::jsonb
 from public.shipment_watch_packages p where n.notification_type='shipment_watch_alert' and n.task_id=p.id
 and not public.shipment_watch_alert_needed(p);
end$$;

-- Recheck existing received packages using their registered trackers, never fabricate a latest scan from a polling time.
update public.shipment_watch_packages set next_check_at=least(next_check_at,now())
 where accepted_at is not null and stopped_at is null and delivered_at is null and not marketplace_delivered
 and registration_attempt_at is not null and packed_at>now()-interval '90 days';
select public.shipment_watch_alerts();
