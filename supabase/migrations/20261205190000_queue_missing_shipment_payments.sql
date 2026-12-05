begin;
set local lock_timeout='5s';

-- Historical/closed orders can enter Shipment Watch without passing through
-- the paid-order import queue. Give each such order its first Finances check.
-- Existing attempts (including no-data results and live leases) are untouched.
create or replace function public.maintain_ebay_report_jobs() returns void
language plpgsql security definer set search_path='' as $$
declare ids text[];
begin
 select array_agg(q.order_number) into ids from (
  select o.order_number,
   bool_or(p.delivered_at is null and not coalesce(p.marketplace_delivered,false)) awaiting_delivery,
   max(p.packed_at) packed_at
  from public.shipment_watch_items i
  join public.shipment_watch_packages p on p.id=i.package_id and p.stopped_at is null
  join public.ebay_orders o on i.platform='ebay' and i.order_id=o.id::text
  where coalesce(o.raw_payload->>'orderPaymentStatus',o.raw_payload#>>'{order,orderPaymentStatus}')='PAID'
   and coalesce(o.raw_payload->'ebayFinance','null'::jsonb)='null'::jsonb
   and not exists(select from public.ebay_finance_jobs j where j.job_key=o.order_number)
  group by o.order_number
  order by awaiting_delivery desc,packed_at desc,o.order_number limit 32
 ) q;
 perform public.enqueue_ebay_finance_jobs(coalesce(ids,'{}'),false);

 -- Preserve the normal four-hour held-funds watch and account-level check.
 with due as (
  select w.order_number from public.ebay_report_watch w where w.active and w.next_finance<=now()
  order by w.next_finance,w.order_number limit 32 for update skip locked
 ), deferred as (
  update public.ebay_report_watch w set next_finance=now()+interval '4 hours' from due
  where w.order_number=due.order_number returning w.order_number
 ) select array_agg(order_number) into ids from deferred;
 perform public.enqueue_ebay_finance_jobs(coalesce(ids,'{}'),true);
end$$;
revoke all on function public.maintain_ebay_report_jobs() from public,anon,authenticated;

-- First-time evidence should not wait behind routine four-hour rechecks.
-- Keep the existing batch size, retry limits, and lease ownership unchanged.
do $$declare src text:=pg_get_functiondef('public.claim_ebay_finance_jobs(uuid)'::regprocedure);
begin
 if strpos(src,'order by requested_at,job_key limit 12')=0 then raise exception 'Unexpected finance queue priority';end if;
 execute replace(src,'order by requested_at,job_key limit 12',
  'order by case when last_checked_at is null and order_id is not null then 0 else 1 end,requested_at,job_key limit 12');
end$$;
commit;
