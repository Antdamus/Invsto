-- Historical tracking is evidence of a label/shipment, never a fabricated packing scan.
alter table public.shipment_watch_packages add column source text not null default 'verified_close',
 add column date_basis text not null default 'packing',add column marketplace_delivered boolean not null default false,
 add column review_reason text,add column imported_at timestamptz;
alter table public.shipment_watch_items drop constraint shipment_watch_items_pkey;
alter table public.shipment_watch_items alter column session_id drop not null;
alter table public.shipment_watch_items add column id uuid primary key default gen_random_uuid();
create unique index shipment_watch_scan_item on public.shipment_watch_items(session_id,line_id);
create unique index shipment_watch_history_item on public.shipment_watch_items(package_id,platform,order_id) where session_id is null;
create table public.shipment_watch_history_gaps(
 platform text not null,order_id text not null,order_number text,customer text,buyer text,recorded_at timestamptz,
 reason text not null,imported_at timestamptz not null default now(),primary key(platform,order_id)
);
create table public.shipment_watch_history_runs(
 id uuid primary key default gen_random_uuid(),starts_at timestamptz not null,ends_at timestamptz not null,
 imported_at timestamptz not null default now(),result jsonb not null
);
alter table public.shipment_watch_history_gaps enable row level security;
alter table public.shipment_watch_history_runs enable row level security;
revoke all on public.shipment_watch_history_gaps,public.shipment_watch_history_runs from public,anon,authenticated;
grant all on public.shipment_watch_history_gaps,public.shipment_watch_history_runs to service_role;

create function public.shipment_watch_parse_date(_value text) returns timestamptz
language plpgsql immutable set search_path='' as $$
begin
 if _value ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}' then
  if _value ~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then return _value::timestamptz;end if;
  return _value::timestamp at time zone 'UTC';
 elsif _value ~ '^[0-9]{1,2}/[0-9]{1,2}/20[0-9]{2}' then return _value::timestamp at time zone 'UTC';end if;
 return null;
exception when others then return null;
end$$;
create or replace function public.shipment_watch_carrier(_tracking text) returns text
language sql immutable set search_path='' as $$
 select case when _tracking ~ '^9[0-9]{19,21}$' or _tracking ~ '^[A-Z]{2}[0-9]{9}US$' then 'usps'
 when _tracking ~ '^1Z[A-Z0-9]{16}$' then 'ups' else null end
$$;
create function public.shipment_watch_history_sources(_from timestamptz,_to timestamptz)
returns table(platform text,order_id text,order_number text,buyer text,customer text,recorded_at timestamptz,date_basis text,
 tracking text,carrier text,quantity integer,label_refs jsonb,delivered boolean,delivery_at timestamptz,review_reason text)
language sql stable security definer set search_path='' as $$
 with ebay_closed as materialized (
  select l.order_id,sum(greatest(coalesce(nullif(l.fulfilled_quantity,0),l.quantity),1))::int qty,min(l.fulfilled_at) closed_at
  from public.ebay_order_lines l where l.line_status='fulfilled' group by l.order_id
 ), ebay as materialized (
  select o.*,c.qty,coalesce(o.shipped_on_date,o.label_uploaded_at,c.closed_at,o.sale_date) record_date,
   case when o.shipped_on_date is not null then 'shipment' when o.label_uploaded_at is not null then 'label' when c.closed_at is not null then 'closure' else 'purchase' end basis,
   public.shipping_label_metadata_codes(o.label_metadata,o.order_number) label_codes,
   public.shipping_scan_tracking(o.tracking_number) order_code,w.delivery
  from public.ebay_orders o join ebay_closed c on c.order_id=o.id left join public.ebay_report_watch w on w.order_number=o.order_number
 ), ebay_codes as (
  select e.*,case when cardinality(label_codes)>0 then label_codes else array_remove(array[order_code],null) end codes from ebay e
  where record_date>=_from and record_date<_to and record_date<=now()
 ), tk as materialized (
  select o.id,o.order_number,o.buyer_username,o.recipient_name,
   coalesce(public.shipment_watch_parse_date(o.shipped_time),min(l.fulfilled_at),public.shipment_watch_parse_date(o.created_time)) record_date,
   case when public.shipment_watch_parse_date(o.shipped_time) is not null then 'shipment' when min(l.fulfilled_at) is not null then 'closure' else 'purchase' end basis,
   public.shipping_scan_tracking(l.tracking_number) code,sum(l.quantity)::int qty
  from public.tiktok_orders o join public.tiktok_order_lines l on l.order_id=o.id
  where l.cancelled_at is null and (l.fulfilled_at is not null or (o.reopened_at is null and o.marketplace_status in('Shipped','Completed')))
   and o.marketplace_status not in('Canceled','Cancelled')
  group by o.id,public.shipping_scan_tracking(l.tracking_number)
 ), wn as materialized (
  select o.id,o.buyer_id,o.username,o.customer_name,
   coalesce(min(l.completed_at),o.purchased_at) record_date,case when min(l.completed_at) is null then 'purchase' else 'closure' end basis,
   public.shipping_scan_tracking(coalesce(nullif(l.last_mile_tracking,''),l.tracking_number)) code,
   sum(l.quantity)::int qty,bool_and(l.shipment_status='delivered') is_delivered,
   bool_or(l.replacement_shipment_id is not null) replaced,min(l.carrier) saved_carrier
  from public.whatnot_orders o join public.whatnot_order_lines l on l.order_id=o.id
  where o.cancelled_at is null and (l.work_state in('completed','external_history') or l.shipment_status in('delivered','in_transit','dropped_off'))
  group by o.id,public.shipping_scan_tracking(coalesce(nullif(l.last_mile_tracking,''),l.tracking_number))
 )
 select 'ebay',e.id::text,e.order_number,coalesce(nullif(lower(e.buyer_username),''),e.id::text),coalesce(nullif(e.buyer_name,''),e.buyer_username),e.record_date,e.basis,
  code,public.shipment_watch_carrier(code),case when cardinality(codes)=1 then e.qty else 0 end,
  case when e.label_file_path is null then '[]'::jsonb else jsonb_build_array(e.label_file_path) end,
  cardinality(codes)=1 and e.delivery->>'description'='Delivered' and public.shipment_watch_parse_date(e.delivery->>'at')<=now(),
  case when cardinality(codes)=1 and e.delivery->>'description'='Delivered' then public.shipment_watch_parse_date(e.delivery->>'at') end,
  case when cardinality(codes)>1 then 'Multiple saved tracking codes for this order; confirm which label was used.'
   when cardinality(label_codes)>0 and order_code is not null and not order_code=any(label_codes) then 'Saved label and marketplace tracking disagree; check for a replaced label.'
   when e.basis='purchase' then 'Only the purchase date is available; confirm when this package was closed or shipped.' end
 from ebay_codes e left join lateral unnest(e.codes) code on true
 union all
 select 'tiktok',t.id::text,t.order_number,coalesce(nullif(lower(t.buyer_username),''),t.id::text),coalesce(nullif(t.recipient_name,''),t.buyer_username),t.record_date,t.basis,
  t.code,public.shipment_watch_carrier(t.code),t.qty,
  coalesce((select jsonb_agg(d.path) from public.tiktok_order_documents d where d.order_id=t.id and d.kind='label' and public.shipping_scan_tracking(d.tracking_number)=t.code),'[]'),
  false,null,case when t.basis='purchase' then 'Only the purchase date is available; confirm when this package was closed or shipped.' end
 from tk t where record_date>=_from and record_date<_to and record_date<=now()
 union all
 select 'whatnot',w.id,w.id,coalesce(nullif(w.buyer_id,''),nullif(lower(w.username),''),w.id),coalesce(nullif(w.customer_name,''),w.username),w.record_date,w.basis,
  w.code,coalesce(public.shipment_watch_carrier(w.code),case when lower(w.saved_carrier) in('usps','ups','fedex','dhl_express') then lower(w.saved_carrier) end),w.qty,'[]',coalesce(w.is_delivered,false),null,
  case when w.replaced then 'Whatnot reports a replacement shipment; confirm the current tracking number.'
   when not coalesce(w.is_delivered,false) and w.basis='purchase' then 'Only the purchase date is available; confirm when this package was closed or shipped.' end
 from wn w where record_date>=_from and record_date<_to and record_date<=now()
$$;

create function public.import_shipment_watch_history(_from timestamptz,_to timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r record;p public.shipment_watch_packages;day_count integer;new_count integer:=0;linked integer:=0;gaps integer:=0;result jsonb;
begin
 if _from is null or _to is null or _to<=_from or _to-_from>interval '93 days' then raise exception 'Choose a historical window of up to 93 days';end if;
 perform pg_advisory_xact_lock(hashtextextended('shipment-watch-history-import',0));
 select business_days into day_count from public.shipment_watch_settings where singleton;
 for r in select * from public.shipment_watch_history_sources(_from,_to) order by recorded_at,platform,order_id,tracking loop
  if r.tracking is null then
   insert into public.shipment_watch_history_gaps(platform,order_id,order_number,customer,buyer,recorded_at,reason)
    values(r.platform,r.order_id,r.order_number,r.customer,r.buyer,r.recorded_at,'No usable full tracking number is saved for this closed/shipped order.')
    on conflict(platform,order_id) do update set reason=excluded.reason,recorded_at=excluded.recorded_at,imported_at=now();
   gaps:=gaps+1;continue;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('shipment-watch:'||r.tracking,0));
  select * into p from public.shipment_watch_packages where tracking_number=r.tracking and packed_at between r.recorded_at-interval '90 days' and r.recorded_at+interval '90 days' order by packed_at desc limit 1;
  if not found then
   insert into public.shipment_watch_packages(tracking_number,carrier,packed_at,due_at,source,date_basis,marketplace_delivered,delivered_at,review_reason,imported_at)
   values(r.tracking,r.carrier,r.recorded_at,public.shipment_watch_due(r.recorded_at,day_count),'historical',r.date_basis,coalesce(r.delivered,false),r.delivery_at,r.review_reason,now()) returning * into p;
   insert into public.shipment_watch_events(package_id,kind,details) values(p.id,'history','Historical '||r.platform||' label/shipment record added. No physical packing scan is implied.');
   new_count:=new_count+1;
  elsif p.source='historical' then
   update public.shipment_watch_packages set marketplace_delivered=marketplace_delivered or coalesce(r.delivered,false),delivered_at=coalesce(delivered_at,r.delivery_at),review_reason=coalesce(review_reason,r.review_reason),updated_at=now() where id=p.id;
  end if;
  if exists(select 1 from public.shipment_watch_items i where i.package_id=p.id and i.platform=r.platform and i.buyer is distinct from r.buyer) then
   update public.shipment_watch_packages set review_reason='This tracking number is linked to different buyers; review the saved labels.' where id=p.id;
  end if;
  insert into public.shipment_watch_items(package_id,session_id,line_id,platform,order_id,order_number,buyer,customer,title,quantity,closed_at,label_refs)
   select p.id,null,'history:'||r.order_id,r.platform,r.order_id,r.order_number,r.buyer,r.customer,
    case when r.quantity=0 then 'Historical order reference · package contents need review' else 'Historical order items · see original completion evidence' end,r.quantity,r.recorded_at,r.label_refs
   where not exists(select 1 from public.shipment_watch_items i where i.package_id=p.id and i.platform=r.platform and i.order_id=r.order_id and i.session_id is not null)
   on conflict(package_id,platform,order_id) where session_id is null do update set label_refs=excluded.label_refs;
  linked:=linked+1;
 end loop;
 result:=jsonb_build_object('new_packages',new_count,'order_tracking_links',linked,'records_without_tracking',gaps);
 insert into public.shipment_watch_history_runs(starts_at,ends_at,result) values(_from,_to,result);
 return result;
end$$;

create or replace function public.shipment_watch_state(p public.shipment_watch_packages) returns text
language sql stable set search_path='' as $$
 select case when p.stopped_at is not null then 'stopped' when p.review_reason is not null then 'review'
 when p.delivered_at is not null or p.marketplace_delivered then 'delivered'
 when p.carrier_status in('RETURNED','FAILURE') then 'exception' when p.accepted_at is not null then 'moving'
 when p.carrier is null then 'needs_carrier' when p.last_checked_at is null then 'unverified'
 when p.last_error is not null or p.last_checked_at<now()-interval '12 hours' or p.carrier_status='UNKNOWN' then 'unavailable'
 when p.carrier_status='PRE_TRANSIT' and p.due_at<=now() then 'overdue' else 'awaiting' end
$$;
-- Retain proven delivery without paying to rediscover it. Ambiguous legacy labels need review first.
do $$declare d text;begin
 d:=pg_get_functiondef('public.shipment_watch_jobs()'::regprocedure);
 d:=replace(d,'where stopped_at is null and delivered_at is null and carrier is not null','where stopped_at is null and delivered_at is null and not marketplace_delivered and review_reason is null and carrier is not null');
 execute d;
 d:=pg_get_functiondef('public.shipment_watch_alerts()'::regprocedure);
 d:=replace(d,'and p.stopped_at is null and p.delivered_at is null','and p.stopped_at is null and p.delivered_at is null and not p.marketplace_delivered');
 d:=replace(d,'where e.user_id is not null','where e.user_id is not null and (p.source<>''historical'' or p.last_checked_at is not null or p.imported_at<now()-interval ''1 day'')');
 d:=replace(d,'p.stopped_at is not null or p.delivered_at is not null','p.stopped_at is not null or p.delivered_at is not null or p.marketplace_delivered');
 execute d;
end$$;

create function public.shipment_watch_coverage(_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then raise exception 'Inventory staff access required' using errcode='42501';end if;
 return jsonb_build_object('runs',coalesce((select jsonb_agg(to_jsonb(r)) from(select * from public.shipment_watch_history_runs order by imported_at desc limit 5)r),'[]'),
  'gap_count',(select count(*) from public.shipment_watch_history_gaps),
  'gaps',coalesce((select jsonb_agg(to_jsonb(g)) from(select * from public.shipment_watch_history_gaps order by recorded_at desc,platform,order_id limit 40 offset greatest(coalesce(_offset,0),0))g),'[]'),
  'history_packages',(select count(*) from public.shipment_watch_packages where source='historical'),
  'marketplace_delivered',(select count(*) from public.shipment_watch_packages where source='historical' and marketplace_delivered),
  'review_count',(select count(*) from public.shipment_watch_packages where review_reason is not null and stopped_at is null));
end$$;
create function public.shipment_watch_confirm_history(_id uuid,_note text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.employees where user_id=auth.uid() and role='admin' and active is distinct from false) then raise exception 'Administrator access required';end if;
 if length(trim(coalesce(_note,''))) not between 10 and 1000 then raise exception 'Describe how you verified the tracking number and customer';end if;
 update public.shipment_watch_packages set review_reason=null,next_check_at=now() where id=_id and source='historical' and carrier is not null and stopped_at is null and review_reason is not null;
 if not found then raise exception 'Confirm the carrier first, or refresh this package';end if;
 insert into public.shipment_watch_events(package_id,kind,details,actor_id) values(_id,'history_review','Historical label confirmed: '||trim(_note),auth.uid());
end$$;
revoke all on function public.shipment_watch_parse_date(text),public.shipment_watch_history_sources(timestamptz,timestamptz),public.import_shipment_watch_history(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.shipment_watch_history_sources(timestamptz,timestamptz),public.import_shipment_watch_history(timestamptz,timestamptz) to service_role;
revoke all on function public.shipment_watch_coverage(integer) from public,anon;
grant execute on function public.shipment_watch_coverage(integer) to authenticated;
revoke all on function public.shipment_watch_confirm_history(uuid,text) from public,anon;
grant execute on function public.shipment_watch_confirm_history(uuid,text) to authenticated;
