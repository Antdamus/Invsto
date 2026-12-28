begin;
set local lock_timeout='4s';
set local statement_timeout='45s';

-- Temporary indicators only. No assignment, fulfillment or inventory record is changed.
create table public.pending_batch_activity (
  actor_id uuid not null references auth.users(id) on delete cascade,
  tab_id uuid not null,
  line_id uuid not null references public.ebay_order_lines(id) on delete cascade,
  expires_at timestamptz not null,
  primary key(actor_id,tab_id)
);
alter table public.pending_batch_activity enable row level security;
revoke all on public.pending_batch_activity from public,anon,authenticated;

-- No arguments reads the current staff list. A tab can move or release only its
-- own user's indicator. Identity and buyer grouping are always server-derived.
create function public.sync_pending_batch_activity(_tab_id uuid default null, _line_id uuid default null)
returns table(buyer_key text, staff_id uuid, staff_name text, seconds_left int)
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  stamp timestamptz:=clock_timestamp();
  previous_line uuid;
  next_line uuid;
begin
  if actor is null or not coalesce(public.can_manage_inventory(),false) then
    raise exception 'Inventory staff access required' using errcode='42501';
  end if;
  if _tab_id is null and _line_id is not null then
    raise exception 'A tab ID is required' using errcode='22023';
  end if;
  if _tab_id is not null then
    delete from public.pending_batch_activity where expires_at<=stamp;
    select a.line_id into previous_line from public.pending_batch_activity a
      where a.actor_id=actor and a.tab_id=_tab_id for update;
    select l.id into next_line from public.ebay_order_lines l
      where l.id=_line_id and l.line_status in ('pending','partially_fulfilled');
    if next_line is null then
      delete from public.pending_batch_activity where actor_id=actor and tab_id=_tab_id;
    else
      insert into public.pending_batch_activity(actor_id,tab_id,line_id,expires_at)
        values(actor,_tab_id,next_line,stamp+interval '75 seconds')
        on conflict(actor_id,tab_id) do update set line_id=excluded.line_id,expires_at=excluded.expires_at;
    end if;
    if previous_line is distinct from next_line then
      begin
        perform realtime.send(jsonb_build_object('kind','batch_activity'),'changed','pending-orders:updates',true);
      exception when others then raise warning 'Batch activity broadcast unavailable: %',sqlstate;
      end;
    end if;
  end if;

  return query
    select public.pending_work_buyer_key(l.order_id),a.actor_id,
      coalesce(nullif(btrim(e.display_name),''),nullif(split_part(u.email,'@',1),''),'Staff'),
      ceil(extract(epoch from a.expires_at-stamp))::int
    from public.pending_batch_activity a
    join public.ebay_order_lines l on l.id=a.line_id
    join auth.users u on u.id=a.actor_id
    left join public.employees e on e.user_id=a.actor_id
    where a.expires_at>stamp and l.line_status in ('pending','partially_fulfilled') and e.active is not false;
end $$;
revoke all on function public.sync_pending_batch_activity(uuid,uuid) from public,anon;
grant execute on function public.sync_pending_batch_activity(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
