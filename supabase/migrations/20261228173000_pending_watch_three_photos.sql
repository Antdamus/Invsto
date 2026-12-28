begin;
set local lock_timeout='4s';
set local statement_timeout='45s';

-- Preserve the existing photo sets and their original 1-of-1 and 2-of-2 paths.
alter table public.order_line_watch_flags
  drop constraint watch_photo_instead_of_number,
  add constraint watch_photo_instead_of_number check (
    watch_photo_paths is null or (
      cardinality(watch_photo_paths) between 1 and 3
      and watch_model is null and watch_serial is null
    )
  );

-- Update only the maximum in the existing staff action. The upload ownership,
-- path, size and per-line checks already iterate over each photo.
do $migration$
declare
  definition text:=pg_get_functiondef('public.record_pending_watch(uuid,text,text,text,text[],text,bigint,uuid)'::regprocedure);
  previous_limit constant text:='cardinality(p) not between 1 and 2';
begin
  if strpos(definition,previous_limit)=0 then
    raise exception 'Unexpected record_pending_watch definition. Check the photo limit before applying.';
  end if;
  execute replace(definition,previous_limit,'cardinality(p) not between 1 and 3');
end
$migration$;
commit;
