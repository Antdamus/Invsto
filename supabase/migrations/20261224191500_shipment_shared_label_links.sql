-- An accepted combined package may already exist before the first saved-label
-- pass. Include its unclosed orders using the same proof as the scan queue.
-- Reuse the package, never copy a packing quantity or a marketplace delivery.
set local lock_timeout='5s';
do $patch$
declare
 f text:=pg_get_functiondef('public.sync_shipment_saved_labels()'::regprocedure);
 guard constant text:='if p.stopped_at is not null or p.source<>''saved_label'' or exists(';
begin
 if strpos(f,guard)=0 or strpos(f,'if r.delivered and not p.marketplace_delivered')=0 then
   raise exception 'Unexpected pending label synchronizer';
 end if;
 f:=replace(f,guard,$shared$
     if p.source<>'saved_label' then
       if p.source<>'verified_close' or p.review_reason is not null
         or p.tracking_number<>r.tracking or p.delivered_at is not null or p.marketplace_delivered
         or p.accepted_at is null or p.accepted_at>statement_timestamp()
         or exists(select 1 from public.shipment_watch_packages other
             where other.tracking_number=r.tracking and other.id<>p.id and other.stopped_at is null)
         or not exists(
           select 1 from public.shipment_watch_items i
           join public.shipping_label_scan_index z on z.platform=i.platform and z.buyer=i.buyer
             and z.tracking=r.tracking and z.order_number=r.order_number
             and z.label_ref<>'' and i.label_refs ? z.label_ref
           where i.package_id=p.id and not i.label_only and i.platform=r.platform
             and i.buyer=r.buyer and i.order_id<>r.order_id
         ) then continue;end if;
     end if;
     if p.stopped_at is not null or exists($shared$);
 execute replace(f,'if r.delivered and not p.marketplace_delivered',
    'if r.delivered and p.source=''saved_label'' and not p.marketplace_delivered');
end $patch$;
