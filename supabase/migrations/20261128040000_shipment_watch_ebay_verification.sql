-- Exact eBay order/item evidence corrects historical label extraction without
-- rewriting packing photos, label files, fulfillment or worker scan proof.
create table public.shipment_watch_ebay_verified (
 order_id uuid primary key references public.ebay_orders(id),checked_at timestamptz not null,
 evidence jsonb not null,shipments jsonb not null check(jsonb_typeof(shipments)='array')
);
alter table public.shipment_watch_ebay_verified enable row level security;
revoke all on public.shipment_watch_ebay_verified from public,anon,authenticated;
grant all on public.shipment_watch_ebay_verified to service_role;
alter table public.shipment_watch_packages add column tracking_verified_at timestamptz;

alter function public.shipment_watch_history_sources(timestamptz,timestamptz) rename to shipment_watch_history_sources_saved;
create function public.shipment_watch_history_sources(_from timestamptz,_to timestamptz)
returns table(platform text,order_id text,order_number text,buyer text,customer text,recorded_at timestamptz,date_basis text,
 tracking text,carrier text,quantity integer,label_refs jsonb,delivered boolean,delivery_at timestamptz,review_reason text)
language sql stable security definer set search_path='' as $$
 select s.* from public.shipment_watch_history_sources_saved(_from,_to) s
 where s.platform<>'ebay' or not exists(select 1 from public.shipment_watch_ebay_verified v where v.order_id::text=s.order_id)
 union all
 select 'ebay',o.id::text,o.order_number,coalesce(nullif(lower(o.buyer_username),''),o.id::text),coalesce(nullif(o.buyer_name,''),o.buyer_username),
 f.shipped_at,'shipment',f.tracking,f.carrier,f.quantity,
 case when o.label_file_path is null then '[]'::jsonb else jsonb_build_array(o.label_file_path) end,false,null,
 case when f.overlap then 'eBay lists multiple labels for the same items; check the original packing evidence to identify which label was used.' end
 from public.shipment_watch_ebay_verified v join public.ebay_orders o on o.id=v.order_id
 cross join lateral jsonb_to_recordset(v.shipments) f(tracking text,carrier text,quantity integer,shipped_at timestamptz,overlap boolean)
 where f.shipped_at>=_from and f.shipped_at<_to and f.shipped_at<=now()
 and exists(select 1 from public.ebay_order_lines l where l.order_id=o.id and l.line_status='fulfilled')
$$;
revoke all on function public.shipment_watch_history_sources(timestamptz,timestamptz),public.shipment_watch_history_sources_saved(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.shipment_watch_history_sources(timestamptz,timestamptz) to service_role;

create function public.verify_shipment_watch_ebay(_evidence jsonb,_from timestamptz,_to timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb;o public.ebay_orders;checked timestamptz;ships jsonb;codes text[];
 verified uuid[]:='{}';affected uuid[]:='{}';n integer:=0;skipped integer:=0;imported jsonb;
begin
 checked:=public.shipment_watch_parse_date(_evidence->>'checkedAt');
 if checked is null or checked>now()+interval '5 minutes' or checked<now()-interval '1 day' then raise exception 'Fresh eBay evidence required';end if;
 if jsonb_typeof(_evidence->'results') is distinct from 'array' or jsonb_array_length(_evidence->'results') not between 1 and 250 then raise exception 'Choose 1 to 250 orders';end if;
 if _from is null or _to is null or _to<=_from or _to-_from>interval '93 days' then raise exception 'Choose a historical window of up to 93 days';end if;
 perform pg_advisory_xact_lock(hashtextextended('shipment-watch-ebay-recovery',0));
 perform pg_advisory_xact_lock(hashtextextended('shipment-watch-history-import',0));
 for r in select value from jsonb_array_elements(_evidence->'results') loop
  select e.* into o from public.ebay_orders e where e.order_number=r->>'orderNumber'
   and exists(select 1 from public.ebay_order_lines l where l.order_id=e.id and l.line_status='fulfilled')
   and (exists(select 1 from public.shipment_watch_items i where i.platform='ebay' and i.order_id=e.id::text and i.session_id is null)
     or exists(select 1 from public.shipment_watch_history_gaps g where g.platform='ebay' and g.order_id=e.id::text)) for update;
  if not found then skipped:=skipped+1;continue;end if;
  -- Never remap a package proved by the current physical packing scan workflow.
  if exists(select 1 from public.shipment_watch_items i where i.platform='ebay' and i.order_id=o.id::text and i.session_id is not null) then skipped:=skipped+1;continue;end if;
  if r ? 'error' or r->>'orderFulfillmentStatus' is distinct from 'FULFILLED'
   or jsonb_typeof(r->'lineItems') is distinct from 'array' or jsonb_array_length(r->'lineItems')=0
   or jsonb_typeof(r->'fulfillments') is distinct from 'array' or jsonb_array_length(r->'fulfillments')=0 then skipped:=skipped+1;continue;end if;
  if exists(select 1 from jsonb_array_elements(r->'fulfillments') f where
    coalesce(f->>'shipmentTrackingNumber','') !~ '^[A-Z0-9]{8,40}$' or coalesce(f->>'shipmentTrackingNumber','') !~ '[0-9]'
    or lower(coalesce(f->>'shippingCarrierCode','')) not in('usps','ups','fedex','dhl','dhl_express')
    or public.shipment_watch_parse_date(f->>'shippedDate') is null
    or public.shipment_watch_parse_date(f->>'shippedDate') not between _from and least(_to,now())
    or jsonb_typeof(f->'lineItems') is distinct from 'array' or jsonb_array_length(f->'lineItems')=0)
   or exists(select 1 from jsonb_array_elements(r->'lineItems') l where nullif(l->>'lineItemId','') is null
    or coalesce((l->>'quantity')::integer,0)<1 or not exists(select 1 from jsonb_array_elements(r->'fulfillments') f
      cross join lateral jsonb_array_elements(f->'lineItems') fl where fl->>'lineItemId'=l->>'lineItemId'))
   or exists(select 1 from jsonb_array_elements(r->'fulfillments') f cross join lateral jsonb_array_elements(f->'lineItems') fl
    where not exists(select 1 from jsonb_array_elements(r->'lineItems') l where l->>'lineItemId'=fl->>'lineItemId'))
   or exists(select 1 from jsonb_array_elements(r->'fulfillments') f group by f->>'shipmentTrackingNumber' having count(distinct lower(f->>'shippingCarrierCode'))>1)
  then skipped:=skipped+1;continue;end if;
  with fs as (select f->>'shipmentTrackingNumber' code,case lower(f->>'shippingCarrierCode') when 'dhl' then 'dhl_express' else lower(f->>'shippingCarrierCode') end carrier,
    public.shipment_watch_parse_date(f->>'shippedDate') shipped,fl->>'lineItemId' line
    from jsonb_array_elements(r->'fulfillments') f cross join lateral jsonb_array_elements(f->'lineItems') fl),
   lines as (select distinct code,carrier,line from fs),
   mapped as (select x.code,x.carrier,min(fs.shipped) shipped,
    bool_or(exists(select 1 from lines other where other.line=x.line and other.code<>x.code)) overlap,
    sum((l->>'quantity')::integer)::integer qty
    from lines x join lateral(select min(shipped) shipped from fs where fs.code=x.code and fs.line=x.line) fs on true
    join jsonb_array_elements(r->'lineItems') l on l->>'lineItemId'=x.line group by x.code,x.carrier)
  select jsonb_agg(jsonb_build_object('tracking',code,'carrier',carrier,'shipped_at',shipped,'overlap',overlap,'quantity',case when overlap then 0 else qty end)),array_agg(code)
  into ships,codes from mapped;
  insert into public.shipment_watch_ebay_recovery(order_id,order_number,checked_at,outcome,tracking_number,carrier,detail,evidence)
  values(o.id,o.order_number,checked,'verified',case when cardinality(codes)=1 then codes[1] end,
   case when cardinality(codes)=1 then ships->0->>'carrier' end,
   'Historical shipment links reconciled against exact eBay order and item fulfillments. Original labels and packing evidence retained; carrier possession must be checked separately.',
   jsonb_build_object('source','ebay_order_verification','ebay',r,'previous_tracking',o.tracking_number,
    'previous_watch_items',coalesce((select jsonb_agg(to_jsonb(i)) from public.shipment_watch_items i where i.platform='ebay' and i.order_id=o.id::text),'[]')))
  on conflict(order_id,checked_at) do nothing;
  insert into public.shipment_watch_ebay_verified values(o.id,checked,r,ships)
   on conflict(order_id) do update set checked_at=excluded.checked_at,evidence=excluded.evidence,shipments=excluded.shipments;
  if cardinality(codes)=1 then update public.ebay_orders set tracking_number=codes[1] where id=o.id and tracking_number is distinct from codes[1];end if;
  affected:=affected||array(select distinct package_id from public.shipment_watch_items where platform='ebay' and order_id=o.id::text and session_id is null);
  delete from public.shipment_watch_items where platform='ebay' and order_id=o.id::text and session_id is null;
  verified:=array_append(verified,o.id);n:=n+1;
 end loop;
 imported:=public.import_shipment_watch_history(_from,_to);
 affected:=affected||array(select distinct package_id from public.shipment_watch_items where platform='ebay' and order_id=any(verified::text[]));
 -- Recompute package review after removing incorrect bulk-PDF associations.
 update public.shipment_watch_packages p set carrier=c.carrier,tracking_verified_at=checked,
  review_reason=case when c.buyers>1 then 'This tracking number is linked to different buyers; review the saved labels.'
    when c.overlap then 'eBay lists multiple labels for the same items; check the original packing evidence to identify which label was used.' end,
  next_check_at=now(),updated_at=now()
 from (select i.package_id,min(f->>'carrier') carrier,count(distinct i.buyer) buyers,bool_or((f->>'overlap')::boolean) overlap
  from public.shipment_watch_items i join public.shipment_watch_ebay_verified v on i.platform='ebay' and i.order_id=v.order_id::text
  cross join lateral jsonb_array_elements(v.shipments) f join public.shipment_watch_packages pp on pp.id=i.package_id and pp.tracking_number=f->>'tracking'
  where i.package_id=any(affected) and not exists(select 1 from public.shipment_watch_items x where x.package_id=i.package_id
    and (x.session_id is not null or x.platform<>'ebay' or not exists(select 1 from public.shipment_watch_ebay_verified vx where vx.order_id::text=x.order_id)))
  group by i.package_id having count(distinct f->>'carrier')=1)c
 where p.id=c.package_id and p.source='historical' and p.stopped_at is null
  and (p.registration_attempt_at is null or p.carrier=c.carrier);
 update public.shipment_watch_packages p set stopped_at=now(),stop_reason='Historical label reference superseded by verified eBay order records. Original labels and reconciliation audit retained.',updated_at=now()
 where p.id=any(affected) and p.source='historical' and p.stopped_at is null and not exists(select 1 from public.shipment_watch_items i where i.package_id=p.id);
 insert into public.shipment_watch_events(package_id,kind,details)
 select distinct p.id,'ebay_verification',case when p.stopped_at is not null then p.stop_reason
  else 'Compared the exact orders and item IDs with fresh eBay shipping fulfillments. Tracking and order links reconciled; original packing evidence retained. Carrier status is checked separately.' end
 from public.shipment_watch_packages p where p.id=any(affected);
 delete from public.shipment_watch_history_gaps g where g.platform='ebay' and g.order_id=any(verified::text[])
  and exists(select 1 from public.shipment_watch_items i where i.platform='ebay' and i.order_id=g.order_id);
 -- Preserve earlier explicit findings for records eBay still cannot resolve.
 update public.shipment_watch_history_gaps g set reason=a.detail from (select distinct on(order_id) order_id,detail from public.shipment_watch_ebay_recovery order by order_id,checked_at desc)a
 where g.platform='ebay' and g.order_id=a.order_id::text;
 perform public.shipment_watch_alerts();
 return jsonb_build_object('verified_orders',n,'unresolved_orders',skipped,'import',imported);
end$$;
revoke all on function public.verify_shipment_watch_ebay(jsonb,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.verify_shipment_watch_ebay(jsonb,timestamptz,timestamptz) to service_role;

-- Corroborated alternatives can be checked without pretending their contents are resolved.
do $$declare d text;begin
 d:=pg_get_functiondef('public.shipment_watch_jobs()'::regprocedure);
 d:=replace(d,'and review_reason is null and carrier is not null',
  'and (review_reason is null or (tracking_verified_at is not null and review_reason like ''eBay lists multiple labels%'')) and carrier is not null');
 execute d;
end$$;
