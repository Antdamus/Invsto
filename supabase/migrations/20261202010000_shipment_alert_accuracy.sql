-- A delivered/moving package must not keep presenting a historical stall as a current warning.
-- Replayed webhooks advance evidence but cannot certify the absence of newer carrier scans.
create or replace function public.shipment_watch_apply(_id uuid,_event jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare p public.shipment_watch_packages;movement timestamptz;deadline timestamptz;event_at timestamptz;checked boolean;previous_check timestamptz;
begin
 select next_check_at into previous_check from public.shipment_watch_packages where id=_id for update;
 perform public.shipment_watch_apply_carrier(_id,_event);
 select * into p from public.shipment_watch_packages where id=_id for update;
 if not found or p.stopped_at is not null or p.last_error is not null then return;end if;
 event_at:=(_event->>'status_at')::timestamptz;
 if p.status_at is not null and (event_at is null or event_at<p.status_at) then return;end if;
 movement:=(_event->>'last_movement_at')::timestamptz;
 if movement>now() or movement<p.packed_at-interval '30 days' then
  update public.shipment_watch_packages set last_error='Carrier movement dates need verification.',next_check_at=now()+interval '1 hour' where id=_id;return;
 end if;
 checked:=coalesce((_event->>'movement_checked')::boolean,false) and _event->>'movement_check_source'='carrier_poll'
  and (p.last_movement_at is null or movement>=p.last_movement_at);
 movement:=greatest(p.last_movement_at,movement,p.accepted_at);
 deadline:=public.shipment_watch_movement_due(movement);
 if movement is distinct from p.last_movement_at and movement is not null then
  insert into public.shipment_watch_events(package_id,kind,details) values(_id,'movement',
   'Latest carrier scan: '||to_char(movement at time zone 'America/New_York','YYYY-MM-DD HH24:MI')||' ET.');
 end if;
 update public.shipment_watch_packages set last_movement_at=movement,movement_due_at=deadline,
  movement_checked_at=case when checked then now() when _event->>'movement_check_source'='carrier_poll' then null else p.movement_checked_at end,
  next_check_at=least(next_check_at,case when checked then next_check_at else previous_check end,
   case when deadline>now() then deadline else next_check_at end),
  updated_at=now() where id=_id;
end$$;

-- Guard the read as well as the scheduled writer: delivery may arrive between alert creation and opening Updates.
create function public.shipment_watch_notice_current(_id uuid,_metadata jsonb) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(_metadata->>'resolved','false')<>'true' and exists(
  select 1 from public.shipment_watch_packages p where p.id=_id
   and public.shipment_watch_alert_needed(p)
   and public.shipment_watch_state(p)=_metadata->>'state'
   and (public.shipment_watch_state(p)<>'stalled' or (
    to_jsonb(p.last_movement_at)=_metadata->'last_movement_at'
    and to_jsonb(p.movement_due_at)=_metadata->'movement_due_at'))
 );
$$;
revoke all on function public.shipment_watch_notice_current(uuid,jsonb) from public,anon,authenticated;

do $$declare definition text;anchor text:='where n.recipient_user_id=recipient';begin
 definition:=pg_get_functiondef('public.notification_inbox(text,text,integer)'::regprocedure);
 if position(anchor in definition)=0 then raise exception 'Notification inbox recipient filter was not found';end if;
 definition:=replace(definition,anchor,anchor||' and (n.notification_type<>''shipment_watch_alert'' or public.shipment_watch_notice_current(n.task_id,n.metadata))');
 execute definition;
end$$;

-- Old freshness stamps did not distinguish polls from webhook replays. Recheck existing trackers,
-- without registering any new tracking numbers or changing their saved movement/delivery evidence.
update public.shipment_watch_packages set movement_checked_at=null,next_check_at=least(next_check_at,now())
 where accepted_at is not null and stopped_at is null and delivered_at is null and not marketplace_delivered
 and registration_attempt_at is not null and packed_at>now()-interval '90 days';

-- Preserve the audit rows; stop showing already-resolved or now-unverified stall warnings.
update public.task_notifications n set read_at=coalesce(n.read_at,now()),metadata=n.metadata||'{"resolved":true}'::jsonb
 where n.notification_type='shipment_watch_alert' and not public.shipment_watch_notice_current(n.task_id,n.metadata);
