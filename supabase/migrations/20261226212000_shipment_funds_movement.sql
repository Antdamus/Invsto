-- Project the scan clock and last confirmed history lookup in the existing
-- admin-only snapshot. No additional package reads or changes to alert timing.
do $patch$
declare
  f text := pg_get_functiondef('public.shipment_funds_worklist(text)'::regprocedure);
  fields constant text := 'p.tracking_number,p.last_checked_at,p.last_error is not null as check_failed,p.due_at';
begin
  if strpos(f,'Active admin access required')=0 or strpos(f,fields)=0 then
    raise exception 'Unexpected shipment funds worklist';
  end if;
  if strpos(f,'p.movement_checked_at')=0 then
    execute replace(f,fields,fields||',p.last_movement_at,p.movement_checked_at');
  end if;
end $patch$;
notify pgrst,'reload schema';
