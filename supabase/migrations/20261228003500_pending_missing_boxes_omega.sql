begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

-- The marker and the employee event must both accept an Omega watch.
alter table public.order_line_watch_flags drop constraint order_line_watch_flags_check,
 add constraint order_line_watch_flags_check check(brand is null or (is_watch and brand in ('cartier','rolex','ap','omega','other')));
alter table public.order_line_watch_events drop constraint order_line_watch_events_check,
 add constraint order_line_watch_events_check check(brand is null or (is_watch and brand in ('cartier','rolex','ap','omega','other')));

create or replace function public.set_order_line_watch_brand(_order_line_id uuid,_is_watch boolean,_expected_revision bigint,_brand text)
returns public.order_line_watch_flags language plpgsql security definer set search_path='' as $$
declare line public.ebay_order_lines; prior public.order_line_watch_flags; saved public.order_line_watch_flags; actor text; next_brand text;
begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then
  raise exception 'Staff access required' using errcode='42501';
 end if;
 if _is_watch is null or _expected_revision is null or _expected_revision<0 or
    (_brand is not null and (not _is_watch or _brand not in ('cartier','rolex','ap','omega','other'))) then
  raise exception 'Invalid Watch marker or brand' using errcode='22023';
 end if;
 select * into line from public.ebay_order_lines where id=_order_line_id for update;
 if not found then raise exception 'Order item not found' using errcode='P0002';end if;
 if line.line_status is null or line.line_status not in ('pending','partially_fulfilled') then
  raise exception 'This item is no longer pending. Refresh the order.' using errcode='22023';
 end if;
 select * into prior from public.order_line_watch_flags where order_line_id=line.id;
 -- Older clients can still mark a watch before a teammate identifies its brand.
 if _is_watch then next_brand:=coalesce(_brand,prior.brand);end if;
 if prior.is_watch=_is_watch and prior.brand is not distinct from next_brand then return prior;end if;
 if coalesce(prior.revision,0)<>_expected_revision then
  raise exception 'Another teammate changed this Watch marker. Refresh it and try again.' using errcode='40001';
 end if;
 select email into actor from auth.users where id=auth.uid();
 insert into public.order_line_watch_flags as f(order_line_id,is_watch,brand,updated_by,updated_by_email)
 values(line.id,_is_watch,next_brand,auth.uid(),coalesce(actor,'Staff'))
 on conflict(order_line_id) do update set is_watch=excluded.is_watch,brand=excluded.brand,
  revision=f.revision+1,updated_at=clock_timestamp(),updated_by=excluded.updated_by,updated_by_email=excluded.updated_by_email
 returning * into saved;
 -- Employee Work counts marker additions/removals. Editing the brand only updates the signed current record.
 if prior.is_watch is distinct from saved.is_watch then
  insert into public.order_line_watch_events(order_line_id,is_watch,brand,revision,signed_by,signed_by_email)
  values(line.id,saved.is_watch,saved.brand,saved.revision,auth.uid(),saved.updated_by_email);
 end if;
 begin
  perform realtime.send(jsonb_build_object('kind','watch_flag','line_id',line.id),'changed','pending-orders:updates',true);
 exception when others then raise warning 'Watch marker notification unavailable: %',sqlstate;
 end;
 return saved;
end$$;

-- A box can be missing independently of a watch, certificate or item search.
-- Lock the order line and reuse an active marker if two staff flag it together.
alter table public.pending_order_work_blockers drop constraint pending_order_work_blockers_kind_check,
 add constraint pending_order_work_blockers_kind_check check(kind in ('manual','task','cgl','watch_missing','box_missing','pending_cancel'));

create or replace function public.create_pending_order_work(_id uuid,_line_ids uuid[],_kind text,_reason text,
 _task_source text default null,_task_id uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare k text; n integer; t jsonb; buyer text; actor text; existing public.pending_order_work_blockers;
begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then raise exception 'Inventory staff access required' using errcode='42501';end if;
 if _id is null or coalesce(cardinality(_line_ids),0) not between 1 and 500 or _kind not in ('manual','task','cgl','watch_missing','box_missing','pending_cancel')
 or nullif(btrim(_reason),'') is null or length(_reason)>2000 then raise exception 'Select items and enter a waiting reason' using errcode='22023';end if;
 -- Serializes create/retry for this request. No automatic tasks are generated.
 perform pg_advisory_xact_lock(hashtextextended(_id::text,0));
 select * into existing from public.pending_order_work_blockers where id=_id;
 if found then
  if existing.created_by<>auth.uid() then raise exception 'Request belongs to another employee' using errcode='42501';end if;
  return existing.id;
 end if;
 perform 1 from public.ebay_order_lines where id=any(_line_ids) order by id for update;
 select count(*),min(public.pending_work_buyer_key(order_id)) into n,k from public.ebay_order_lines
 where id=any(_line_ids) and line_status in ('pending','partially_fulfilled');
 if n<>(select count(distinct x) from unnest(_line_ids) x) or n=0
 or exists(select 1 from public.ebay_order_lines where id=any(_line_ids) and public.pending_work_buyer_key(order_id)<>k)
 then raise exception 'These items changed or belong to different buyers. Refresh the queue.' using errcode='40001';end if;
 if _kind in ('cgl','watch_missing') then
  if n<>1 or not exists(select 1 from public.order_line_watch_flags where order_line_id=_line_ids[1] and is_watch)
  then raise exception 'Mark this item Watch before setting Pending CGL or Watch missing';end if;
 end if;
 if _kind='box_missing' and n<>1 then raise exception 'Mark one missing box at a time' using errcode='22023';end if;
 if _kind='pending_cancel' and n<>1 then raise exception 'Mark one order line pending to cancel at a time';end if;
 if _kind in ('cgl','watch_missing','box_missing','pending_cancel') then
  select b.* into existing from public.pending_order_work_blockers b join public.pending_order_work_blocker_lines bl on bl.blocker_id=b.id
  where bl.order_line_id=_line_ids[1] and b.kind=_kind and b.released_at is null for update of b;
  if found then return existing.id;end if;
 end if;
 if _kind='task' then
  t:=public.pending_work_task(_task_source,_task_id);
  if t is null or not public.pending_work_task_is_open(t) then raise exception 'Choose an open task';end if;
  if _task_source='team' and not coalesce((public.is_admin() or (t->>'created_by')::uuid=auth.uid()
   or (t->>'assigned_to_user_id')::uuid=auth.uid() or exists(select 1 from public.task_followers where source='team' and task_id=_task_id and user_id=auth.uid())),false)
  then raise exception 'Task access required' using errcode='42501';end if;
  if _task_source='order' then buyer:=public.pending_work_buyer_key((t->>'order_id')::uuid);
  elsif _task_source='return' then
   if not coalesce(public.can_access_post_order_issues(),false) or not public.customer_issue_is_employee_task(t) then raise exception 'Choose a staff-created case task' using errcode='42501';end if;
   select lower(btrim(buyer_username)) into buyer from public.ebay_return_cases where id=(t->>'return_case_id')::uuid;
  else
   buyer:=lower(btrim(coalesce(nullif(t#>>'{metadata,buyer_username}',''),nullif(t#>>'{metadata,buyerUsername}',''))));
   if nullif(buyer,'') is null and t#>>'{metadata,conversation_id}' ~* '^[0-9a-f-]{36}$' then
    select lower(btrim(other_party_username)) into buyer from public.ebay_conversations where id=(t#>>'{metadata,conversation_id}')::uuid;
    if nullif(buyer,'') is null then
     select min(lower(btrim(coalesce(nullif(buyer_username,''),matched_value)))) into buyer from public.ebay_conversation_links
     where conversation_id=(t#>>'{metadata,conversation_id}')::uuid and status='confirmed' and link_type='buyer_username'
     having count(distinct lower(btrim(coalesce(nullif(buyer_username,''),matched_value))))=1;
    end if;
   end if;
  end if;
  if buyer is distinct from k then raise exception 'This task belongs to a different customer';end if;
 elsif _task_source is not null or _task_id is not null then raise exception 'Only task holds can link a task';end if;
 select coalesce(email,'Staff') into actor from auth.users where id=auth.uid();
 insert into public.pending_order_work_blockers(id,buyer_key,kind,reason,task_source,task_id,created_by,created_by_email)
 values(_id,k,_kind,btrim(_reason),_task_source,_task_id,auth.uid(),coalesce(actor,'Staff'));
 insert into public.pending_order_work_blocker_lines select _id,x from (select distinct unnest(_line_ids) x) ids;
 insert into public.pending_order_work_events(blocker_id,action,signed_by,signed_by_email) values(_id,'waiting',auth.uid(),actor);
 return _id;
end $$;

-- Closing a line retires the marker without claiming the box was found.
create or replace function public.resolve_pending_cancel_on_line_close() returns trigger
language plpgsql security definer set search_path='' as $$
declare b public.pending_order_work_blockers;
begin
 if new.line_status in ('cancelled','fulfilled','skipped') and new.line_status is distinct from old.line_status then
  for b in select w.* from public.pending_order_work_blockers w
   join public.pending_order_work_blocker_lines bl on bl.blocker_id=w.id
   where bl.order_line_id=new.id and w.kind in ('pending_cancel','box_missing') and w.released_at is null for update of w
  loop
   update public.pending_order_work_blockers set released_at=now(),released_by=auth.uid(),
    release_reason='Order line closed: '||new.line_status,revision=revision+1 where id=b.id;
   insert into public.pending_order_work_events(blocker_id,action,details,signed_by,signed_by_email)
   values(b.id,'line_closed',jsonb_build_object('order_line_id',new.id,'line_status',new.line_status),
    auth.uid(),(select email from auth.users where id=auth.uid()));
  end loop;
 end if;
 return new;
end $$;

-- A missing box only holds that line. Other items can ship separately.
create or replace function public.assert_pending_work_scope_clear(_order_ids uuid[],_line_ids uuid[]) returns void
language plpgsql security definer set search_path='' as $$
declare b public.pending_order_work_blockers;
begin
 select x.* into b from public.pending_order_work_blockers x
 where x.buyer_key in (select public.pending_work_buyer_key(id) from public.ebay_orders where id=any(_order_ids))
 and x.released_at is null and public.pending_work_blocker_active(x)
 and exists(select 1 from public.pending_order_work_blocker_lines bl join public.ebay_order_lines l on l.id=bl.order_line_id
  where bl.blocker_id=x.id and l.line_status in ('pending','partially_fulfilled')
   and (x.kind not in ('watch_missing','box_missing') or
    case when _line_ids is null then l.order_id=any(_order_ids) else l.id=any(_line_ids) end))
 order by x.created_at,x.id limit 1;
 if found then
  if b.kind='box_missing' then
   raise exception 'Missing box. Leave this item unselected or mark its box found before completing it.' using errcode='23514';
  end if;
  if b.kind='watch_missing' then
   raise exception 'Watch missing: leave this item unselected to ship the available items, or mark the watch found after checking it.' using errcode='23514';
  end if;
  raise exception 'Package is waiting: %. Resolve its blocker before completing this buyer''s items.',b.reason using errcode='23514';
 end if;
end $$;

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
   where l.order_id=any(new.order_ids) and b.kind in ('watch_missing','box_missing') and public.pending_work_blocker_active(b)
   and (not exists(select 1 from public.packaging_items i where i.shipment_id=new.id)
    or exists(select 1 from public.packaging_items i where i.shipment_id=new.id and i.order_line_id=l.id))
   order by b.created_at,b.id limit 1;
  if missing_kind='box_missing' then
   raise exception 'Missing box. Mark the box found before dispatching this item.' using errcode='23514';
  elsif missing_kind='watch_missing' then raise exception 'Watch missing: locate and check the watch before dispatch.' using errcode='23514';end if;
  if exists(select 1 from public.pending_order_work_blockers b
   join public.pending_order_work_blocker_lines bl on bl.blocker_id=b.id
   join public.ebay_order_lines l on l.id=bl.order_line_id
   where l.order_id=any(new.order_ids) and b.kind='cgl' and public.pending_work_blocker_active(b))
  then raise exception 'Pending CGL: a required certificate is missing or marked incorrect. Confirm the correct certificate before dispatch.' using errcode='23514';end if;
 end if;
 return new;
end $$;

notify pgrst,'reload schema';
commit;
