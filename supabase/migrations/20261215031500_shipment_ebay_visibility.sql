-- Keep marketplace observations independent of the carrier and packing records.
begin;
set local lock_timeout='5s';
alter table public.ebay_report_watch
 add column if not exists seller_shipping_status text check (seller_shipping_status in
 ('label_created','no_tracking','delivered','authenticator','in_transit','out_for_delivery','shipped')),
 add column if not exists seller_shipping_checked_at timestamptz,
 add column if not exists seller_tracking_number text;

-- Preserve the deployed admin check, order selection, issue and payment logic.
do $migration$
declare
 fn text := pg_get_functiondef('public.shipment_funds_followup(jsonb)'::regprocedure);
 marker text := $old$'delivery',(select delivery from public.ebay_report_watch where order_number=e.order_number),$old$;
 extra text := $new$
  'ebay_shipping',(select jsonb_build_object(
    'status',w.seller_shipping_status,'checked',w.seller_shipping_checked_at,
    'tracking',w.seller_tracking_number,'browser_checked',w.browser_checked)
    from public.ebay_report_watch w where w.order_number=e.order_number),$new$;
begin
 if strpos(fn,'''ebay_shipping''')=0 then
  if strpos(fn,marker)=0 or strpos(fn,'Active admin access required')=0 then
   raise exception 'Unexpected follow-up function. Check before applying shipping status.';
  end if;
  execute replace(fn,marker,marker||extra);
 end if;
end $migration$;
notify pgrst,'reload schema';
commit;
