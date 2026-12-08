-- Soft-clear only the three obsolete labels authorized by the owner.
-- PDFs stay in private storage; exact prior associations are recoverable below.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
alter table public.ebay_order_label_events drop constraint if exists ebay_order_label_events_action_check;
alter table public.ebay_order_label_events add constraint ebay_order_label_events_action_check
 check(action in ('attached','replaced','tracking_backfilled','extra_label','cleared'));

create table if not exists public.ebay_order_label_clear_events (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 order_ids uuid[] not null,
 reason text not null,
 requested_via text not null,
 previous_order_labels jsonb not null,
 previous_label_events jsonb not null
);
alter table public.ebay_order_label_clear_events enable row level security;
revoke all on public.ebay_order_label_clear_events from public,anon,authenticated;
grant select on public.ebay_order_label_clear_events to authenticated;
drop policy if exists label_clear_admin_read on public.ebay_order_label_clear_events;
create policy label_clear_admin_read on public.ebay_order_label_clear_events for select to authenticated
 using(exists(select 1 from public.employees where user_id=auth.uid() and active and lower(role)='admin'));

do $$
declare
 ids uuid[]:=array['f75e1802-080a-4446-b248-3a5cb5fe61ea','984b74a6-b7e2-442e-bc87-a1f27c54a3d5']::uuid[];
 events uuid[]:=array['be06b1d0-5c28-4e68-8782-65b3a28b8e50','f86afc91-b37c-4821-a3f3-c2451442c0dd','bc2cbc28-ad25-4555-9f0e-bb37545eca5b']::uuid[];
 aid uuid:='6f77d61c-1865-4d69-9b43-73736996a1b7';
 reason text:='Owner requested clearing all saved labels from avisaa1 pending group so replacement labels can be added. FedEx 386313465640 belongs to omar28legend and remains attached to that buyer''s orders. No order cancellation, fulfillment or carrier-label void requested.';
begin
 if exists(select 1 from public.ebay_order_label_clear_events where id=aid) then return;end if;
 perform id from public.ebay_orders where id=any(ids) order by id for update;
 if not found then return;end if; -- No production-specific correction in a fresh environment.
 if (select count(*) from public.ebay_orders where id=any(ids) and buyer_username='avisaa1'
      and status='pending' and label_status='label_uploaded'
      and order_number in ('20-15474-42673','24-15481-90217'))<>2 then
  raise exception 'The avisaa1 pending orders changed; review before clearing labels';
 end if;
 if exists(select 1 from public.ebay_order_lines where order_id=any(ids)
      and (line_status<>'pending' or coalesce(fulfilled_quantity,0)<>0 or fulfilled_at is not null)) then
  raise exception 'Packing state changed; labels were not cleared';
 end if;
 perform id from public.ebay_order_label_events where order_ids && ids order by id for update;
 if (select count(*) from public.ebay_order_label_events where id=any(events)
     and action in ('attached','replaced','extra_label') and cardinality(order_ids)=1 and order_ids<@ids)<>3
    or exists(select 1 from public.ebay_order_label_events where order_ids && ids
      and action in ('attached','replaced','extra_label') and not(id=any(events)))
    or exists(select 1 from public.ebay_orders o where o.id=any(ids) and not exists(
      select 1 from public.ebay_order_label_events e where e.id=any(events) and o.id=any(e.order_ids)
       and e.label_file_path=o.label_file_path and e.label_storage_bucket=o.label_storage_bucket)) then
  raise exception 'Saved labels changed; refresh and review before clearing';
 end if;
 insert into public.ebay_order_label_clear_events(id,order_ids,reason,requested_via,previous_order_labels,previous_label_events)
 select aid,ids,reason,'Owner instruction in Codex chat; administrative correction',
  (select jsonb_agg(jsonb_build_object('id',id,'order_number',order_number,'status',status,
    'tracking_number',tracking_number,'ebay_shipment_id',ebay_shipment_id,'label_status',label_status,
    'label_storage_bucket',label_storage_bucket,'label_file_path',label_file_path,'label_uploaded_at',label_uploaded_at,
    'label_uploaded_by',label_uploaded_by,'label_metadata',label_metadata)) from public.ebay_orders where id=any(ids)),
  (select jsonb_agg(to_jsonb(e)) from public.ebay_order_label_events e where id=any(events));
 update public.ebay_order_label_events set action='cleared',
  label_metadata=label_metadata||jsonb_build_object('clearAuditId',aid,'clearedAt',now(),'clearReason',reason)
  where id=any(events);
 update public.ebay_orders set label_status='awaiting_label',label_file_path=null,
  label_uploaded_at=null,label_uploaded_by=null,label_metadata='{}',ebay_shipment_id=null,tracking_number='',updated_at=now()
  where id=any(ids);
end$$;
commit;
notify pgrst,'reload schema';
