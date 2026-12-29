begin;
set local lock_timeout='3s';
set local statement_timeout='15s';

-- A missing or invalidated certificate holds its own line. When the caller
-- closes an entire order, every pending line of that order is still checked.
create or replace function public.assert_pending_work_scope_clear(_order_ids uuid[],_line_ids uuid[]) returns void
language plpgsql security definer set search_path='' as $$
declare b public.pending_order_work_blockers;
begin
 select x.* into b from public.pending_order_work_blockers x
 where x.buyer_key in (select public.pending_work_buyer_key(id) from public.ebay_orders where id=any(_order_ids))
 and x.released_at is null and public.pending_work_blocker_active(x)
 and exists(select 1 from public.pending_order_work_blocker_lines bl join public.ebay_order_lines l on l.id=bl.order_line_id
  where bl.blocker_id=x.id and l.line_status in ('pending','partially_fulfilled')
   and (x.kind not in ('watch_missing','box_missing','cgl_remake','cgl') or
    case when _line_ids is null then l.order_id=any(_order_ids) else l.id=any(_line_ids) end))
 order by x.created_at,x.id limit 1;
 if found then
  if b.kind='cgl' then
   raise exception 'Pending CGL. Leave this item unchecked or confirm its certificate before completing it.' using errcode='23514';
  end if;
  if b.kind='cgl_remake' then
   raise exception 'CGL remake needed. Leave this item unselected or complete the remake first.' using errcode='23514';
  end if;
  if b.kind='box_missing' then
   raise exception 'Missing box. Leave this item unselected or mark its box found before completing it.' using errcode='23514';
  end if;
  if b.kind='watch_missing' then
   raise exception 'Watch missing: leave this item unselected to ship the available items, or mark the watch found after checking it.' using errcode='23514';
  end if;
  raise exception 'Package is waiting: %. Resolve its blocker before completing this buyer''s items.',b.reason using errcode='23514';
 end if;
end $$;

-- Dispatch checks the saved contents, falling back to all order lines when
-- there are no contents yet. Pending cancellation still covers the order.
create or replace function public.guard_packaging_cgl_requirement() returns trigger
language plpgsql security definer set search_path='' as $$
declare missing_kind text;
begin
 if new.status in ('ready','dispatched') and (tg_op='INSERT' or new.status is distinct from old.status) then
  if exists(select 1 from public.pending_order_work_blockers b
   join public.pending_order_work_blocker_lines bl on bl.blocker_id=b.id
   join public.ebay_order_lines l on l.id=bl.order_line_id
   where l.order_id=any(new.order_ids) and b.kind='pending_cancel' and public.pending_work_blocker_active(b))
  then raise exception 'Pending to cancel: complete the cancellation or clear the marker before dispatch.' using errcode='23514';end if;
  select b.kind into missing_kind from public.pending_order_work_blockers b
   join public.pending_order_work_blocker_lines bl on bl.blocker_id=b.id
   join public.ebay_order_lines l on l.id=bl.order_line_id
   where l.order_id=any(new.order_ids) and b.kind in ('watch_missing','box_missing','cgl_remake','cgl') and public.pending_work_blocker_active(b)
   and (not exists(select 1 from public.packaging_items i where i.shipment_id=new.id)
    or exists(select 1 from public.packaging_items i where i.shipment_id=new.id and i.order_line_id=l.id))
   order by b.created_at,b.id limit 1;
  if missing_kind='cgl_remake' then
   raise exception 'CGL remake needed. Complete it before dispatching this item.' using errcode='23514';
  elsif missing_kind='box_missing' then
   raise exception 'Missing box. Mark the box found before dispatching this item.' using errcode='23514';
  elsif missing_kind='watch_missing' then
   raise exception 'Watch missing: locate and check the watch before dispatch.' using errcode='23514';
  elsif missing_kind='cgl' then
   raise exception 'Pending CGL. Confirm the correct certificate before dispatching this item.' using errcode='23514';
  end if;
 end if;
 return new;
end $$;

notify pgrst,'reload schema';
commit;
