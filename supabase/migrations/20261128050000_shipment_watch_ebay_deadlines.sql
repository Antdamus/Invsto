-- Use the marketplace's shipping obligation without changing carrier evidence.
alter table public.shipment_watch_packages
 add column fallback_due_at timestamptz,
 add column due_source text not null default 'calculated' check(due_source in('calculated','ebay'));
update public.shipment_watch_packages set fallback_due_at=due_at;
alter table public.shipment_watch_packages alter column fallback_due_at set not null;
create index shipment_watch_items_order on public.shipment_watch_items(platform,order_id,package_id);

create function public.shipment_watch_initialize_deadline() returns trigger
language plpgsql set search_path='' as $$
begin
 -- Retain the policy in effect at packing/import time, including for other marketplaces.
 new.fallback_due_at:=coalesce(new.fallback_due_at,new.due_at);
 return new;
end$$;
create trigger shipment_watch_initial_deadline before insert on public.shipment_watch_packages
 for each row execute function public.shipment_watch_initialize_deadline();

create function public.shipment_watch_refresh_deadline(_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare p public.shipment_watch_packages;deadline timestamptz;basis text;
begin
 select * into p from public.shipment_watch_packages where id=_id for update;
 if not found then return;end if;
 -- eBay item links contain the order UUID. The earliest order deadline governs a shared package.
 select min(o.ship_by_date) into deadline
 from public.shipment_watch_items i join public.ebay_orders o on o.id=case when i.platform='ebay' then i.order_id::uuid end
 where i.package_id=_id and i.platform='ebay';
 basis:=case when deadline is not null then 'ebay' else 'calculated' end;
 deadline:=coalesce(deadline,p.fallback_due_at);
 if p.due_at is distinct from deadline or p.due_source is distinct from basis then
  update public.shipment_watch_packages set due_at=deadline,due_source=basis,updated_at=now() where id=_id;
  insert into public.shipment_watch_events(package_id,kind,details)
  values(_id,'deadline',case when basis='ebay' then 'Shipping deadline updated from the earliest saved eBay ship-by date: '
   else 'No saved eBay ship-by date is available; using the original Invsto fallback deadline: ' end
   ||to_char(deadline at time zone 'America/New_York','YYYY-MM-DD HH24:MI')||' ET. Carrier scan evidence is unchanged.');
 end if;
end$$;

create function public.shipment_watch_item_deadline() returns trigger
language plpgsql security definer set search_path='' as $$
declare package_ids uuid[];pid uuid;
begin
 if tg_op='INSERT' then package_ids:=array[new.package_id];
 elsif tg_op='DELETE' then package_ids:=array[old.package_id];
 else package_ids:=array[old.package_id,new.package_id];end if;
 for pid in select distinct x from unnest(package_ids) x order by x loop
  perform public.shipment_watch_refresh_deadline(pid);
 end loop;
 return null;
end$$;
create trigger shipment_watch_item_deadline after insert or delete or update of package_id,platform,order_id
 on public.shipment_watch_items for each row execute function public.shipment_watch_item_deadline();

create function public.shipment_watch_order_deadline() returns trigger
language plpgsql security definer set search_path='' as $$
declare pid uuid;
begin
 for pid in select distinct package_id from public.shipment_watch_items
  where platform='ebay' and order_id=new.id::text order by package_id loop
  perform public.shipment_watch_refresh_deadline(pid);
 end loop;
 return null;
end$$;
create trigger shipment_watch_order_deadline after update of ship_by_date on public.ebay_orders
 for each row when(old.ship_by_date is distinct from new.ship_by_date)
 execute function public.shipment_watch_order_deadline();

revoke all on function public.shipment_watch_initialize_deadline(),public.shipment_watch_refresh_deadline(uuid),
 public.shipment_watch_item_deadline(),public.shipment_watch_order_deadline() from public,anon,authenticated;

-- Backfill every linked historical and packed package; never recreate trackers or alter delivery/closure facts.
do $$declare pid uuid;begin
 for pid in select distinct package_id from public.shipment_watch_items where platform='ebay' order by package_id loop
  perform public.shipment_watch_refresh_deadline(pid);
 end loop;
end$$;

create or replace function public.shipment_watch_alerts() returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into public.task_notifications(recipient_user_id,source,task_id,notification_type,title,body,priority,metadata)
 select distinct e.user_id,'order',p.id,'shipment_watch_alert',
  case when public.shipment_watch_state(p)='overdue' then 'Closed package has no carrier scan' when public.shipment_watch_state(p)='exception' then 'Carrier reported a shipment problem' else 'Closed package needs a tracking check' end,
  'Tracking '||p.tracking_number||'. '||case when public.shipment_watch_state(p)='overdue'
   then 'The carrier still reports pre-transit after '||case when p.due_source='ebay' then 'the eBay ship-by deadline.' else 'the Invsto fallback deadline.' end
   else 'Open Shipment Watch to review the package and tracking status.' end,
  'high',jsonb_build_object('shipment_id',p.id,'state',public.shipment_watch_state(p),'due_at',p.due_at,'due_source',p.due_source)
 from public.shipment_watch_packages p join public.employees e on e.active is distinct from false and (e.role='admin' or e.user_id=p.created_by)
 where e.user_id is not null and (p.source<>'historical' or p.last_checked_at is not null or p.imported_at<now()-interval '1 day')
 and p.stopped_at is null and p.delivered_at is null and not p.marketplace_delivered
 and (public.shipment_watch_state(p) in('overdue','exception') or (p.accepted_at is null and p.due_at<=now() and public.shipment_watch_state(p) in('unavailable','unverified','needs_carrier')))
 on conflict(recipient_user_id,task_id,notification_type) where notification_type='shipment_watch_alert'
 do update set title=excluded.title,body=excluded.body,metadata=excluded.metadata,read_at=null,created_at=now()
 where task_notifications.metadata->>'state' is distinct from excluded.metadata->>'state'
  or task_notifications.metadata->>'resolved'='true'
  or task_notifications.metadata->>'due_at' is distinct from excluded.metadata->>'due_at';
 -- A corrected/extended platform deadline also clears premature warnings. They can reopen when due again.
 update public.task_notifications n set read_at=coalesce(n.read_at,now()),metadata=n.metadata||'{"resolved":true}'::jsonb
 from public.shipment_watch_packages p where n.notification_type='shipment_watch_alert' and n.task_id=p.id
 and (public.shipment_watch_state(p) not in('overdue','exception','unavailable','unverified','needs_carrier')
  or (p.due_at>now() and public.shipment_watch_state(p)<>'exception'));
end$$;
select public.shipment_watch_alerts();
