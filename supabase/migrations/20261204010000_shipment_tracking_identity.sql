-- Preserve the physical scan while using corroborated marketplace tracking for queries.
alter table public.shipment_watch_packages add column scanned_tracking_number text;
create table public.shipment_watch_identity_evidence (
 package_id uuid primary key references public.shipment_watch_packages(id),
 original_tracking text not null,carrier text not null,tracking_number text not null,
 checked_at timestamptz not null,evidence jsonb not null,created_at timestamptz not null default now()
);
alter table public.shipment_watch_identity_evidence enable row level security;
revoke all on public.shipment_watch_identity_evidence from public,anon,authenticated;
grant all on public.shipment_watch_identity_evidence to service_role;

create function public.shipment_watch_reconcile_fedex(_id uuid,_evidence jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare p public.shipment_watch_packages; checked timestamptz; code text; r jsonb; nums text[];
begin
 select * into p from public.shipment_watch_packages where id=_id for update;
 if not found or p.stopped_at is not null or p.accepted_at is not null or p.delivered_at is not null
   or p.marketplace_delivered or p.registration_attempt_at is not null or p.review_reason is not null
   or p.carrier is not null then return false;end if;
 checked:=public.shipment_watch_parse_date(_evidence->>'checkedAt');
 if checked is null or checked>now()+interval '5 minutes' or checked<now()-interval '1 hour'
  or jsonb_typeof(_evidence->'results') is distinct from 'array' then raise exception 'Fresh eBay shipping evidence required';end if;
 select array_agg(distinct order_number) into nums from public.shipment_watch_items where package_id=_id;
 if coalesce(cardinality(nums),0) not between 1 and 50 or exists(select 1 from public.shipment_watch_items where package_id=_id and platform<>'ebay')
  or jsonb_array_length(_evidence->'results')<>cardinality(nums) then raise exception 'Complete linked eBay order evidence required';end if;
 if exists(select 1 from unnest(nums) n where (select count(*) from jsonb_array_elements(_evidence->'results') x where x->>'orderNumber'=n)<>1)
  then raise exception 'Complete linked eBay order evidence required';end if;
 for r in select value from jsonb_array_elements(_evidence->'results') loop
  if r ? 'error' or r->>'orderFulfillmentStatus' is distinct from 'FULFILLED'
   or jsonb_typeof(r->'lineItems') is distinct from 'array' or jsonb_array_length(r->'lineItems')=0
   or jsonb_typeof(r->'fulfillments') is distinct from 'array' or jsonb_array_length(r->'fulfillments')=0
   then raise exception 'Complete eBay fulfillment evidence required';end if;
  if exists(select 1 from jsonb_array_elements(r->'fulfillments') f where lower(coalesce(f->>'shippingCarrierCode',''))<>'fedex'
    or coalesce(f->>'shipmentTrackingNumber','') !~ '^[0-9]{12}$'
    or jsonb_typeof(f->'lineItems') is distinct from 'array' or jsonb_array_length(f->'lineItems')=0)
   or exists(select 1 from jsonb_array_elements(r->'lineItems') l where coalesce((l->>'quantity')::integer,0)<1 or nullif(l->>'lineItemId','') is null
    or not exists(select 1 from jsonb_array_elements(r->'fulfillments') f cross join lateral jsonb_array_elements(f->'lineItems') fl where fl->>'lineItemId'=l->>'lineItemId'))
   or exists(select 1 from jsonb_array_elements(r->'fulfillments') f cross join lateral jsonb_array_elements(f->'lineItems') fl where not exists(select 1 from jsonb_array_elements(r->'lineItems') l where l->>'lineItemId'=fl->>'lineItemId'))
   then raise exception 'One exact FedEx shipment must cover every purchased item';end if;
 end loop;
 select min(f->>'shipmentTrackingNumber') into code from jsonb_array_elements(_evidence->'results') proof cross join lateral jsonb_array_elements(proof->'fulfillments') f;
 if exists(select 1 from jsonb_array_elements(_evidence->'results') proof cross join lateral jsonb_array_elements(proof->'fulfillments') f where f->>'shipmentTrackingNumber'<>code)
  or not (p.tracking_number=code or (p.tracking_number ~ '^([0-9]{32}|[0-9]{34})$' and right(p.tracking_number,12)=code))
  then raise exception 'The eBay tracking number does not uniquely match the scanned label';end if;
 if exists(select 1 from public.shipment_watch_packages where id<>_id and tracking_number=code and packed_at>=p.packed_at-interval '90 days' and stopped_at is null)
  then raise exception 'Another package already uses this tracking number; review both records';end if;
 insert into public.shipment_watch_identity_evidence(package_id,original_tracking,carrier,tracking_number,checked_at,evidence)
 values(_id,p.tracking_number,'fedex',code,checked,_evidence);
 update public.shipment_watch_packages set scanned_tracking_number=p.tracking_number,tracking_number=code,carrier='fedex',
  tracking_verified_at=checked,last_error=null,next_check_at=now(),updated_at=now() where id=_id;
 insert into public.shipment_watch_events(package_id,kind,details) values(_id,'tracking_verified',
  'eBay confirmed FedEx tracking '||code||' for all '||cardinality(nums)||' linked orders. Original scanned label: '||p.tracking_number||'. Packing evidence retained; carrier acceptance and delivery are not inferred.');
 return true;
end$$;
revoke all on function public.shipment_watch_reconcile_fedex(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.shipment_watch_reconcile_fedex(uuid,jsonb) to service_role;

-- A later line closed with the same physical barcode must reuse the corrected package.
do $$declare f text:=pg_get_functiondef('public.watch_verified_shipment()'::regprocedure);begin
 if strpos(f,'where tracking_number=new.matched_tracking')=0 then raise exception 'Unexpected packing watcher';end if;
 execute replace(f,'where tracking_number=new.matched_tracking','where (tracking_number=new.matched_tracking or scanned_tracking_number=new.matched_tracking)');
end$$;

-- Expose non-sensitive tracking evidence in the complete index for report reconciliation.
do $$declare f text:=pg_get_functiondef('public.shipment_watch_index(text,text,text)'::regprocedure);begin
 if strpos(f,'select p.id,p.due_at,p.accepted_at')=0 then raise exception 'Unexpected shipment index';end if;
 execute replace(f,'select p.id,p.due_at,p.accepted_at',
  'select p.id,p.carrier,p.tracking_number,p.last_checked_at,p.carrier_status,p.status_details,p.last_error,p.due_at,p.accepted_at');
end$$;
notify pgrst,'reload schema';
