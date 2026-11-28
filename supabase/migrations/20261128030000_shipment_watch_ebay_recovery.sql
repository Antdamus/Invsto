-- Recover missing tracking from authenticated, order-specific eBay shipping evidence.
-- This never creates a packing scan, changes fulfillment, or proves carrier possession.
create table public.shipment_watch_ebay_recovery (
 id uuid primary key default gen_random_uuid(),order_id uuid not null references public.ebay_orders(id),
 order_number text not null,checked_at timestamptz not null,outcome text not null,
 tracking_number text,carrier text,detail text not null,evidence jsonb not null,
 created_at timestamptz not null default now(),unique(order_id,checked_at)
);
alter table public.shipment_watch_ebay_recovery enable row level security;
revoke all on public.shipment_watch_ebay_recovery from public,anon,authenticated;
grant all on public.shipment_watch_ebay_recovery to service_role;

create function public.recover_shipment_watch_ebay_tracking(_evidence jsonb,_from timestamptz,_to timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb;o public.ebay_orders;codes text[];carriers text[];code text;carrier text;
 checked timestamptz;outcome text;detail text;recovered integer:=0;reviewed integer:=0;missing integer:=0;imported jsonb;
begin
 if jsonb_typeof(_evidence->'results') is distinct from 'array' then raise exception 'Order shipping evidence is required';end if;
 if jsonb_array_length(_evidence->'results') not between 1 and 500 then raise exception 'Choose between 1 and 500 orders';end if;
 checked:=public.shipment_watch_parse_date(_evidence->>'checkedAt');
 if checked is null or checked>now()+interval '5 minutes' or checked<now()-interval '1 day' then raise exception 'Fresh eBay evidence is required';end if;
 perform pg_advisory_xact_lock(hashtextextended('shipment-watch-ebay-recovery',0));
 for r in select value from jsonb_array_elements(_evidence->'results') loop
  select e.* into o from public.ebay_orders e join public.shipment_watch_history_gaps g on g.platform='ebay' and g.order_id=e.id::text
   where e.order_number=r->>'orderNumber' for update of e;
  if not found then continue;end if;
  codes:=array[]::text[];carriers:=array[]::text[];code:=null;carrier:=null;outcome:='review';
  if r ? 'error' then
   outcome:='unavailable';detail:='The eBay shipping lookup could not finish. Retry the order lookup.';
  elsif jsonb_typeof(r->'fulfillments') is distinct from 'array' or jsonb_array_length(r->'fulfillments')=0 then
   outcome:='missing';detail:='eBay returned no shipping fulfillment for this order. Check the original label or shipment records.';
  else
   select array_agg(distinct public.shipping_scan_tracking(f->>'shipmentTrackingNumber')) filter(where public.shipping_scan_tracking(f->>'shipmentTrackingNumber') is not null),
    array_agg(distinct lower(f->>'shippingCarrierCode')) filter(where nullif(f->>'shippingCarrierCode','') is not null)
   into codes,carriers from jsonb_array_elements(r->'fulfillments') f;
   if coalesce(cardinality(codes),0)=0 then
    outcome:='missing';detail:='eBay marks this order shipped but supplies no tracking number. Check the original shipping label.';
   elsif cardinality(codes)>1 then
    detail:='eBay lists multiple tracking numbers: '||array_to_string(codes,', ')||'. Confirm which label was used.';
   elsif r->>'orderFulfillmentStatus' is distinct from 'FULFILLED'
     or jsonb_typeof(r->'lineItems') is distinct from 'array' or jsonb_array_length(r->'lineItems')=0 then
    detail:='eBay has shipping evidence, but complete order coverage is not confirmed. Review the items and label.';
   elsif exists(select 1 from jsonb_array_elements(r->'fulfillments') f where public.shipping_scan_tracking(f->>'shipmentTrackingNumber') is null)
     or exists(select 1 from jsonb_array_elements(r->'lineItems') l where nullif(l->>'lineItemId','') is null or not exists(
      select 1 from jsonb_array_elements(r->'fulfillments') f cross join lateral jsonb_array_elements(coalesce(f->'lineItems','[]')) fl where fl->>'lineItemId'=l->>'lineItemId'))
     or exists(select 1 from jsonb_array_elements(r->'fulfillments') f cross join lateral jsonb_array_elements(coalesce(f->'lineItems','[]')) fl where not exists(
      select 1 from jsonb_array_elements(r->'lineItems') l where l->>'lineItemId'=fl->>'lineItemId')) then
    detail:='eBay shipping records do not cover the same complete set of order items. Review the label before linking it.';
   elsif public.shipping_scan_tracking(o.tracking_number) is not null or cardinality(public.shipping_label_metadata_codes(o.label_metadata,o.order_number))>0 then
    detail:='Tracking was added locally after this audit. Review the current saved label; no existing tracking was overwritten.';
   elsif coalesce(cardinality(carriers),0)>1 then
    detail:='eBay returned conflicting carriers for the tracking number. Confirm the carrier before checking it.';
   else
    code:=codes[1];carrier:=case carriers[1] when 'usps' then 'usps' when 'ups' then 'ups' when 'fedex' then 'fedex' when 'dhl' then 'dhl_express' when 'dhl_express' then 'dhl_express' end;
    carrier:=coalesce(carrier,public.shipment_watch_carrier(code));
    if code !~ '^[A-Z0-9]{8,40}$' or code !~ '[0-9]' then
     code:=null;carrier:=null;detail:='eBay returned a tracking value that needs manual review.';
    else
     update public.ebay_orders set tracking_number=code where id=o.id;
     outcome:='recovered';detail:='Full tracking recovered from the eBay shipping fulfillment for this exact order. This is not a carrier scan.';
     recovered:=recovered+1;
    end if;
   end if;
  end if;
  insert into public.shipment_watch_ebay_recovery(order_id,order_number,checked_at,outcome,tracking_number,carrier,detail,evidence)
   values(o.id,o.order_number,checked,outcome,code,carrier,detail,r)
   on conflict(order_id,checked_at) do nothing;
  if outcome<>'recovered' then
   update public.shipment_watch_history_gaps set reason=detail where platform='ebay' and order_id=o.id::text;
   if outcome='review' then reviewed:=reviewed+1;else missing:=missing+1;end if;
  end if;
 end loop;
 imported:=public.import_shipment_watch_history(_from,_to);
 -- Preserve the provider's explicit carrier, especially numeric FedEx codes.
 update public.shipment_watch_packages p set carrier=a.carrier,next_check_at=now()
 from public.shipment_watch_ebay_recovery a join public.shipment_watch_items i on i.platform='ebay' and i.order_id=a.order_id::text
 where i.package_id=p.id and p.source='historical' and p.carrier is null and p.registration_attempt_at is null
  and p.tracking_number=a.tracking_number and a.carrier is not null and a.outcome='recovered';
 -- Resolve a gap only after its exact recovered code is linked in the watchlist.
 delete from public.shipment_watch_history_gaps g using public.shipment_watch_ebay_recovery a,public.shipment_watch_items i,public.shipment_watch_packages p
 where g.platform='ebay' and a.order_id::text=g.order_id and a.outcome='recovered' and i.platform='ebay' and i.order_id=g.order_id
  and p.id=i.package_id and p.tracking_number=a.tracking_number;
 -- Import refreshes generic gap descriptions; restore the checked eBay finding.
 update public.shipment_watch_history_gaps g set reason=a.detail from public.shipment_watch_ebay_recovery a
 where g.platform='ebay' and g.order_id=a.order_id::text and a.checked_at=checked and a.outcome<>'recovered';
 return jsonb_build_object('recovered_orders',recovered,'orders_needing_review',reviewed,'orders_without_usable_tracking',missing,'import',imported);
end$$;
revoke all on function public.recover_shipment_watch_ebay_tracking(jsonb,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.recover_shipment_watch_ebay_tracking(jsonb,timestamptz,timestamptz) to service_role;

-- Report the source of recovered tracking without exposing the service-only evidence.
do $$declare d text;begin
 d:=pg_get_functiondef('public.shipment_watch_coverage(integer)'::regprocedure);
 d:=replace(d,'''history_packages'',','''recovered_orders'',(select count(distinct order_id) from public.shipment_watch_ebay_recovery where outcome=''recovered''),''history_packages'',');
 execute d;
end$$;
