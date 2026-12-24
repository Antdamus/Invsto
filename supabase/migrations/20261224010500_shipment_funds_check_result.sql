-- Only open items that have no active Shipment Watch record. The existing scan
-- queue also covers a forgotten close on a shared, already accepted label.
-- This helper is private to the admin report. Never create a tracker or infer
-- acceptance from a saved number, a marketplace status or a packing scan.
create function public.shipment_funds_packing(_platform text, _scans jsonb)
returns jsonb language sql stable set search_path='' as $body$
 with lines as (
   select 'ebay'::text platform,o.id::text order_id,o.order_number,o.buyer_username buyer,l.id::text line_id,
     coalesce(nullif(trim(o.tracking_number),''),nullif(trim(o.label_metadata->>'trackingNumber'),''),
       nullif(trim(l.raw_payload->>'tracking_number'),'')) tracking,
     case when o.raw_payload#>>'{date_precision,ship_by_date}'='day'
       then (((o.ship_by_date at time zone 'UTC')::date+1)::timestamp at time zone 'America/Los_Angeles')-interval '1 second'
       else o.ship_by_date end due_at,o.updated_at changed,
     case when upper(coalesce(o.raw_payload->>'orderCancelStatus',o.raw_payload#>>'{order,cancelStatus,cancelState}',''))
              in ('CANCEL_REQUESTED','CANCEL_PENDING','CANCELED','CANCELLED')
            or upper(coalesce(o.raw_payload->>'orderPaymentStatus',o.raw_payload#>>'{order,orderPaymentStatus}',''))
              in ('PENDING','FAILED','UNPAID','REFUNDED','FULLY_REFUNDED')
          then 'Check payment or cancellation'
          when o.shipped_on_date is not null or l.raw_payload#>>'{shipping_reconciliation,note}' is not null
            or o.raw_payload#>>'{order,orderFulfillmentStatus}' in ('FULFILLED','IN_PROGRESS')
            or w.seller_shipping_status in ('delivered','in_transit','out_for_delivery','shipped','authenticator')
          then 'Check existing shipment' end review
   from public.ebay_order_lines l join public.ebay_orders o on o.id=l.order_id
   left join public.ebay_report_watch w on w.order_number=o.order_number
   where _platform in ('all','ebay') and l.line_status in ('pending','partially_fulfilled')
   union all
   select 'tiktok',o.id::text,o.order_number,o.buyer_username,l.id::text,nullif(trim(l.tracking_number),''),
     ((o.ship_by_date+1)::timestamp at time zone 'America/New_York')-interval '1 second',o.updated_at,
     case when o.marketplace_status in ('Shipped','Completed') then 'Check existing shipment' end
   from public.tiktok_order_lines l join public.tiktok_orders o on o.id=l.order_id
   where _platform in ('all','tiktok') and l.fulfilled_at is null and l.cancelled_at is null
     and o.stage not in ('completed','dispatched') and o.marketplace_status not in ('Canceled','Cancelled')
     and coalesce(o.cancel_return,'')=''
     and not exists(select 1 from public.tiktok_order_cancellations c where c.order_id=o.id and c.pending)
     and (o.reopened_at is not null or o.marketplace_status not in ('Shipped','Completed')
       or exists(select 1 from public.tiktok_order_lines other left join public.tiktok_inventory_attachments a on a.line_id=other.id
         where other.order_id=o.id and (other.fulfilled_at is not null or a.quantity>a.consumed_quantity)))
   union all
   select 'whatnot',o.id,o.id,o.username,l.id,nullif(trim(l.tracking_number),''),
     ((l.ship_by_date+1)::timestamp at time zone 'America/New_York')-interval '1 second',o.source_updated_at,
     case when o.status='completed' or lower(l.shipment_status) in ('shipped','delivered','in_transit')
       then 'Check existing shipment' end
   from public.whatnot_order_lines l join public.whatnot_orders o on o.id=l.order_id
   where _platform in ('all','whatnot') and o.cancelled_at is null
     and ((l.work_state='pending' and o.status='completed') or public.whatnot_line_scope(l,o)='pending')
 ), pending as materialized (
   select l.* from lines l
   where not exists(select 1 from public.shipment_watch_items i join public.shipment_watch_packages p on p.id=i.package_id
     where i.platform=l.platform and i.order_id=l.order_id and p.stopped_at is null)
   and not exists(select 1 from jsonb_to_recordset(_scans) s(platform text,order_id text)
     where s.platform=l.platform and s.order_id=l.order_id)
 ), packing as (
   select l.platform,l.order_id,l.order_number,l.buyer,min(l.due_at) due_at,max(l.changed) revision,
     string_agg(distinct coalesce(nullif(trim(z.tracking),''),l.tracking),' / ' order by coalesce(nullif(trim(z.tracking),''),l.tracking)) tracking,
     coalesce(max(l.review),case when bool_or(p.id is not null) then 'Check existing shipment' end) review
   from pending l left join public.shipping_label_scan_index z on z.platform=l.platform and z.line_id=l.line_id and z.order_number=l.order_number
   left join public.shipment_watch_packages p on p.tracking_number=coalesce(nullif(trim(z.tracking),''),l.tracking)
     and p.stopped_at is null and (p.accepted_at<=statement_timestamp() or p.delivered_at is not null or p.marketplace_delivered)
   group by l.platform,l.order_id,l.order_number,l.buyer
 )
 select coalesce(jsonb_agg(to_jsonb(packing) order by due_at,platform,order_number),'[]'::jsonb) from packing;
$body$;
revoke all on function public.shipment_funds_packing(text,jsonb) from public,anon,authenticated;

-- Reuse the authorized worklist and its scan snapshot. Only project a check
-- failure flag, without returning error messages or requesting a second index.
do $$
declare
  f text := pg_get_functiondef('public.shipment_funds_worklist(text)'::regprocedure);
  fields constant text := 'p.tracking_number,p.last_checked_at,p.due_at';
begin
  if strpos(f,fields)=0 or strpos(f,'''queue'',scans')=0 or strpos(f,'Active admin access required')=0 then
    raise exception 'Unexpected shipment funds worklist';
  end if;
  f:=replace(f,fields,'p.tracking_number,p.last_checked_at,p.last_error is not null as check_failed,p.due_at');
  execute replace(f,'''queue'',scans','''queue'',scans,''packing'',public.shipment_funds_packing(_platform,scans)');
end$$;
notify pgrst,'reload schema';
