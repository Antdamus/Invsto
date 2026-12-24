-- A saved label is a carrier lookup, never a physical scan, closeout or payment.
-- Keep the existing package identity, worker, monthly allowance and webhook.
set local lock_timeout='5s';
alter table public.shipment_watch_items
  add column label_only boolean not null default false,
  alter column closed_at drop not null,
  add constraint shipment_watch_link_kind check (
    case when label_only then closed_at is null and quantity=0 and session_id is null
         else closed_at is not null end
  );
create index shipment_watch_saved_orders on public.shipment_watch_items(package_id,platform,order_id)
  where label_only;

-- The packing reader already knows each marketplace's open-line rules. Keep
-- provisional labels in packing until the carrier supplies independent evidence.
-- Never take the first tracking number of a multi-buyer PDF as a fallback.
do $patch$
declare f text:=pg_get_functiondef('public.shipment_funds_packing(text,jsonb)'::regprocedure);
begin
 if strpos(f,'where i.platform=l.platform and i.order_id=l.order_id')=0
    or strpos(f,'nullif(trim(o.label_metadata->>''trackingNumber''),'''')')=0 then
   raise exception 'Unexpected shipment packing reader';
 end if;
 f:=replace(f,'where i.platform=l.platform and i.order_id=l.order_id',
              'where not i.label_only and i.platform=l.platform and i.order_id=l.order_id');
 f:=replace(f,'nullif(trim(o.label_metadata->>''trackingNumber''),'''')',
              'case when not coalesce(o.label_metadata ? ''labelRows'',false) then nullif(trim(o.label_metadata->>''trackingNumber''),'''') end');
 execute f;
end $patch$;

-- Compute only pending labels. Index entries represent the current upload,
-- including order-specific pages of bulk PDFs. A shared label needs one owner.
create function public.shipment_saved_label_candidates() returns table(
 platform text, order_id text, order_number text, buyer text, tracking text,
 anchor timestamptz, due_at timestamptz, refs jsonb, delivered boolean
) language sql stable set search_path='' as $candidates$
 with pending as materialized (
   select x.*, public.shipping_scan_tracking(x.tracking) code
   from jsonb_to_recordset(public.shipment_funds_packing('all','[]')) x(
     platform text,order_id text,order_number text,buyer text,tracking text,due_at timestamptz,review text)
   where nullif(x.tracking,'') is not null and x.tracking not like '% / %'
     and x.review is distinct from 'Check payment or cancellation'
 ), labels as materialized (
   select x.platform,x.order_id,x.order_number,
     coalesce(z.owner,nullif(lower(x.buyer),''),x.order_id) buyer,x.code tracking,
     case x.platform when 'ebay' then coalesce(e.label_uploaded_at,e.shipped_on_date,e.sale_date)
       when 'tiktok' then coalesce(public.shipment_watch_parse_date(t.shipped_time),public.shipment_watch_parse_date(t.created_time))
       else w.purchased_at end anchor, x.due_at, coalesce(z.refs,'[]') refs,
     coalesce(wn.delivered,false) delivered
   from pending x
   left join public.ebay_orders e on x.platform='ebay' and e.order_number=x.order_number
   left join public.tiktok_orders t on x.platform='tiktok' and t.order_number=x.order_number
   left join public.whatnot_orders w on x.platform='whatnot' and w.id=x.order_number
   left join lateral (
     select min(i.buyer) owner,jsonb_agg(distinct i.label_ref) refs
     from public.shipping_label_scan_index i where i.platform=x.platform and i.order_number=x.order_number and i.tracking=x.code
   ) z on true
   left join lateral (
     select bool_and(lower(l.shipment_status)='delivered') delivered,
       bool_or(l.replacement_shipment_id is not null) replaced
     from public.whatnot_order_lines l where x.platform='whatnot' and l.order_id=x.order_id
       and x.code in (public.shipping_scan_tracking(l.tracking_number),public.shipping_scan_tracking(l.last_mile_tracking))
   ) wn on true
   where x.code is not null and not coalesce(wn.replaced,false)
     and (x.platform<>'ebay' or (e.status is distinct from 'cancelled' and
       lower(coalesce(e.label_status,'')) not in ('void','voided','cancelled','canceled','removed')))
 ), owners as (
   select l.tracking from labels l group by l.tracking
   having count(distinct (l.platform,l.buyer))=1
 )
 select l.* from labels l join owners o using(tracking)
 where (l.delivered or l.anchor between statement_timestamp()-interval '90 days' and statement_timestamp())
   and not exists(select 1 from public.shipping_label_scan_index z where z.tracking=l.tracking
     and (z.buyer<>l.buyer or z.platform<>l.platform))
$candidates$;
revoke all on function public.shipment_saved_label_candidates() from public,anon,authenticated;

-- Recalculate open associations in the worker, outside interactive checkout.
-- Synchronize with the physical scan trigger using the same tracking lock.
create function public.sync_shipment_saved_labels() returns void
language plpgsql set search_path='' as $sync$
declare
  candidates jsonb;
  r record; p public.shipment_watch_packages; days integer;
begin
 select business_days into days from public.shipment_watch_settings where singleton;
 select coalesce(jsonb_agg(to_jsonb(x) order by tracking,order_id),'[]') into candidates
 from public.shipment_saved_label_candidates() x;

 -- A removed, voided or replaced label must not keep an order in handoff.
 -- Retain real scans, manual stops and in-flight evidence for human review.
 for r in
   select i.id,i.package_id,q.tracking_number from public.shipment_watch_items i
   join public.shipment_watch_packages q on i.package_id=q.id
   where i.label_only and q.stopped_at is null and q.accepted_at is null
     and q.delivered_at is null and not q.marketplace_delivered
     and not exists(select 1 from jsonb_to_recordset(candidates) c(platform text,order_id text,tracking text)
       where c.platform=i.platform and c.order_id=i.order_id and c.tracking in (q.tracking_number,q.scanned_tracking_number))
   order by q.tracking_number
 loop
   if not pg_try_advisory_xact_lock(hashtextextended('shipment-watch:'||r.tracking_number,0)) then continue;end if;
   select * into p from public.shipment_watch_packages where id=r.package_id for update;
   if p.stopped_at is not null or p.accepted_at is not null or p.delivered_at is not null or p.marketplace_delivered then continue;end if;
   delete from public.shipment_watch_items where id=r.id and label_only;
   if found and p.source='saved_label' and not exists(select 1 from public.shipment_watch_items where package_id=p.id) then
     update public.shipment_watch_packages set stopped_at=now(),stop_reason='Pending label removed or replaced',updated_at=now() where id=p.id;
     insert into public.shipment_watch_events(package_id,kind,details) values(p.id,'stopped','Pending label removed or replaced before pickup.');
   end if;
 end loop;

 for r in select * from jsonb_to_recordset(candidates) c(platform text,order_id text,order_number text,buyer text,
     tracking text,anchor timestamptz,due_at timestamptz,refs jsonb,delivered boolean)
 loop
   if not pg_try_advisory_xact_lock(hashtextextended('shipment-watch:'||r.tracking,0)) then continue;end if;
   -- Ignore a concurrent physical close, or a different active label on this order.
   if exists(select 1 from public.shipment_watch_items i join public.shipment_watch_packages j on j.id=i.package_id
       where i.platform=r.platform and i.order_id=r.order_id and j.stopped_at is null
         and (not i.label_only or not r.delivered or j.marketplace_delivered or j.delivered_at is not null
           or (j.tracking_number<>r.tracking and j.scanned_tracking_number is distinct from r.tracking))) then continue;end if;
   select * into p from public.shipment_watch_packages
     where (tracking_number=r.tracking or scanned_tracking_number=r.tracking)
       and (packed_at>=now()-interval '90 days' or source='saved_label')
     order by packed_at desc limit 1 for update;
   if found then
     if p.stopped_at is not null or p.source<>'saved_label' or exists(
       select 1 from public.shipment_watch_items i where i.package_id=p.id and (i.buyer<>r.buyer or i.platform<>r.platform)
     ) then continue;end if;
     if r.delivered and not p.marketplace_delivered and p.delivered_at is null and p.carrier_status not in ('RETURNED','FAILURE') then
       update public.shipment_watch_packages set marketplace_delivered=true,updated_at=now() where id=p.id;
     end if;
   else
     insert into public.shipment_watch_packages(tracking_number,carrier,packed_at,due_at,source,date_basis,marketplace_delivered)
     values(r.tracking,public.shipment_watch_carrier(r.tracking),coalesce(r.anchor,now()),
       coalesce(r.due_at,public.shipment_watch_due(coalesce(r.anchor,now()),days)),
       'saved_label','label',r.delivered) returning * into p;
     insert into public.shipment_watch_events(package_id,kind,details)
       values(p.id,'saved_label',case when r.delivered then 'Marketplace reports delivery. Packing remains open.'
         else 'Monitoring the saved label. Packing remains open.' end);
   end if;
   insert into public.shipment_watch_items(package_id,platform,order_id,order_number,buyer,line_id,quantity,title,label_refs,label_only)
     values(p.id,r.platform,r.order_id,r.order_number,r.buyer,'label:'||r.order_id,0,'Saved label only',r.refs,true)
     on conflict(package_id,platform,order_id) where session_id is null do nothing;
 end loop;
end $sync$;
revoke all on function public.sync_shipment_saved_labels() from public,anon,authenticated;

-- The dispatcher already holds the settings lock and enforces the monthly
-- registration limit. Discover labels once per worker run, never per viewer.
do $patch$
declare f text:=pg_get_functiondef('public.shipment_watch_jobs()'::regprocedure);
begin
 if strpos(f,'select count(*) into used')=0 or strpos(f,'used>=s.monthly_limit')=0 then
   raise exception 'Unexpected shipment job allocator';
 end if;
 execute replace(f,'select count(*) into used',$worker$
   begin
     perform public.sync_shipment_saved_labels();
   exception when others then
     -- One bad inbound label must not prevent polling existing shipments.
     raise warning 'Shipment label sync failed (%). Retrying on the next worker run.',SQLSTATE;
   end;
   select count(*) into used$worker$);

 f:=pg_get_functiondef('public.watch_verified_shipment()'::regprocedure);
 if strpos(f,'select coalesce(jsonb_agg(x->>''ref'')')=0 or strpos(f,'scanned_tracking_number=new.matched_tracking')=0 then
   raise exception 'Unexpected packing watcher';
 end if;
 -- Upgrade the very same package on close. Preserve tracking, carrier times
 -- and registration. Only a real scan can supply physical item quantities.
 f:=replace(f,'and packed_at>=new.consumed_at-interval ''90 days''',
    'and (packed_at>=new.consumed_at-interval ''90 days'' or (source=''saved_label'' and stopped_at is null))');
 execute replace(f,'select coalesce(jsonb_agg(x->>''ref'')',$upgrade$
 if p.source='saved_label' and p.stopped_at is null then
   select business_days into days from public.shipment_watch_settings where singleton;
   update public.shipment_watch_packages set source='verified_close',date_basis='packing',
     packed_at=new.consumed_at,created_by=s.owner_id,updated_at=now(),
     fallback_due_at=public.shipment_watch_due(new.consumed_at,days) where id=p.id;
   insert into public.shipment_watch_events(package_id,kind,details,actor_id)
     values(p.id,'packed','Physical label matched at packing. Existing carrier history retained.',s.owner_id);
 end if;
 delete from public.shipment_watch_items where package_id=p.id and platform=s.platform
   and order_id=new.context->>'order_id' and label_only;
 select coalesce(jsonb_agg(x->>'ref')$upgrade$);
 f:=pg_get_functiondef('public.shipment_watch_alerts()'::regprocedure);
 execute replace(replace(f,'Closed package has no carrier scan','Package has no carrier scan'),
   'Closed package needs a tracking check','Package needs a tracking check');
end $patch$;
notify pgrst,'reload schema';
