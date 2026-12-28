begin;
alter table public.shipment_watch_packages
  add column if not exists estimated_delivery_date date,
  add column if not exists eta_checked_at timestamptz;

-- Update the ETA only after the existing identity, date and movement checks.
-- A new lookup can revise or withdraw an ETA without a new physical scan.
-- A replayed webhook at the same scan time cannot undo that revision.
do $patch$
declare
  f text := pg_get_functiondef('public.shipment_watch_apply(uuid,jsonb)'::regprocedure);
  lock_fields constant text := 'select next_check_at into previous_check from public.shipment_watch_packages';
  update_fields constant text := 'set last_movement_at=movement,movement_due_at=deadline,';
begin
  if strpos(f,'eta_checked_at')>0 then return; end if;
  if strpos(f,lock_fields)=0 or strpos(f,update_fields)=0 or strpos(f,'previous_check timestamptz;')=0
     or strpos(f,'event_at<p.status_at')=0 or strpos(f,'public.shipment_watch_apply_carrier(_id,_event)')=0 then
    raise exception 'Unexpected shipment tracking writer';
  end if;
  f := replace(f,'previous_check timestamptz;', 'previous_check timestamptz; previous_status timestamptz; record_eta boolean;');
  f := replace(f,lock_fields,'select next_check_at,status_at into previous_check,previous_status from public.shipment_watch_packages');
  f := replace(f,'update public.shipment_watch_packages '||update_fields,$fields$
 record_eta:=_event ? 'estimated_delivery_date' and event_at is not null and
   (_event->>'movement_check_source'='carrier_poll' or previous_status is null or event_at>previous_status or p.eta_checked_at is null);
 update public.shipment_watch_packages set last_movement_at=movement,movement_due_at=deadline,
  estimated_delivery_date=case when record_eta then (_event->>'estimated_delivery_date')::date else p.estimated_delivery_date end,
  eta_checked_at=case when record_eta then now() else p.eta_checked_at end,$fields$);
  if strpos(f,'estimated_delivery_date=case')=0 then raise exception 'Missing carrier estimate update'; end if;
  execute f;
end $patch$;
notify pgrst,'reload schema';
commit;
