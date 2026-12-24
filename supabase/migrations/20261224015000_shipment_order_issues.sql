-- Use one order-level decision for the staff carrier index and the admin report.
-- Keep case details private. Never alter a package, a pending line or a payment.
set local lock_timeout='5s';

create or replace function public.shipment_order_checks(_orders jsonb)
returns table (key text, issues_checked_at timestamptz, issues jsonb, exclusions jsonb, hold_memos jsonb)
language sql stable set search_path='' as $checks$
 with wanted as materialized (
   select distinct platform,order_id from jsonb_to_recordset(_orders) x(platform text,order_id text)
 ), checked as (
   select case when count(last_success_at)=4 and max(last_success_at)<=statement_timestamp()
     then min(last_success_at) end as at
   from public.ebay_issue_sync_lanes where lane in ('return','inquiry','case','payment_dispute')
 ), reserves as (
   select distinct v->>'oid' as oid from public.ebay_account_holds a
   cross join lateral jsonb_array_elements(a.entries) v
   where a.singleton and v->>'kind'<>'sale' and (v->>'cents')::bigint>0
 ), orders as materialized (
   select e.id,e.order_number,e.status,e.raw_payload as raw,u.changes
   from wanted w join public.ebay_orders e on w.platform='ebay' and e.id::text=w.order_id
   left join public.weekly_ebay_sale_updates u on u.order_number=e.order_number
 ), evidence as (
   select e.*,
    coalesce((select jsonb_agg(jsonb_build_object('kind',coalesce(c.source_lane,c.issue_kind,'customer_issue'),
     'reference',c.ebay_return_id,'status',coalesce(nullif(c.ebay_status,''),c.status),
     'case_id',c.id,'action_required',c.provider_action_required,'due_at',c.ebay_due_at) order by c.ebay_due_at,c.id)
     from public.ebay_return_cases c where (c.order_id=e.id or c.order_number=e.order_number) and
     case when upper(coalesce(c.ebay_status,''))='CLOSED_ESCALATED' then coalesce(c.status,'') not in ('closed','cancelled')
      when nullif(c.ebay_status,'') is not null then upper(c.ebay_status) !~ '(^|_)(CLOSED|CANCELLED|CANCELED|RESOLVED|SELLER_WON|SELLER_LOST|DISPUTE_REVERSED|REJECTED|DECLINED)($|_)'
      else coalesce(c.status,'') not in ('closed','cancelled') end),'[]') as open_cases,
    f.memos,f.refund,
    exists(select 1 from jsonb_array_elements(case when jsonb_typeof(e.raw#>'{order,paymentSummary,payments}')='array'
       then e.raw#>'{order,paymentSummary,payments}' else '[]'::jsonb end) p
      cross join lateral jsonb_array_elements(case when jsonb_typeof(p->'paymentHolds')='array' then p->'paymentHolds' else '[]'::jsonb end) h
      where h->>'holdState'='HELD' and h->>'holdReason' ~* '(return|dispute|chargeback|refund|cancel|claim|compliance|restriction|open.case|open.request)') as hold
   from orders e cross join lateral (
     select coalesce(jsonb_agg(t->>'memo') filter(where t->>'transactionType'='SALE' and t->>'bookingEntry'='CREDIT'
       and t->>'transactionStatus'='FUNDS_ON_HOLD' and nullif(t->>'memo','') is not null),'[]') memos,
       bool_or(t->>'transactionType'='REFUND' and t->>'transactionStatus' is distinct from 'FAILED') refund
     from jsonb_array_elements(case when jsonb_typeof(e.raw#>'{ebayFinance,transactions}')='array'
       then e.raw#>'{ebayFinance,transactions}' else '[]'::jsonb end) t
   ) f
 ), other as (
   select w.platform,w.order_id,t.order_number,t.cancel_return,
     t.marketplace_status in ('Cancelled','Canceled') or exists(
       select 1 from public.tiktok_order_cancellations c where c.order_id=t.id and c.pending) cancelled
   from wanted w join public.tiktok_orders t on w.platform='tiktok' and t.id::text=w.order_id
   union all
   select w.platform,w.order_id,o.id,null,o.cancelled_at is not null
   from wanted w join public.whatnot_orders o on w.platform='whatnot' and o.id=w.order_id
 )
 select 'ebay:'||e.id::text,checked.at,e.open_cases,to_jsonb(array_remove(array[
   case when jsonb_array_length(e.open_cases)>0 then 'Active return, dispute or buyer claim' end,
   case when e.hold or exists(select 1 from jsonb_array_elements_text(e.memos) m where m ~* '(open (return|case|request)|dispute|chargeback|refund|cancel|claim|compliance|account.{0,30}(restrict|suspend|verif))')
     or exists(select 1 from reserves r where r.oid=e.order_number) then 'Issue-related payment hold' end,
   case when e.status='cancelled' or exists(select 1 from public.ebay_order_lines l where l.order_id=e.id and l.line_status='cancelled')
     or exists(select 1 from unnest(array[e.changes->>'orderCancelStatus',e.raw->>'orderCancelStatus',e.raw#>>'{order,cancelStatus,cancelState}']) s
       where upper(s) in ('CANCELED','CANCELLED','CANCEL_REQUESTED','CANCEL_PENDING','CANCEL_CLOSED_WITH_REFUND')) then 'Cancellation' end,
   case when e.refund or exists(select 1 from jsonb_array_elements(
     (case when jsonb_typeof(e.changes->'refunds')='array' then e.changes->'refunds' else '[]'::jsonb end) ||
     (case when jsonb_typeof(e.raw#>'{order,paymentSummary,refunds}')='array' then e.raw#>'{order,paymentSummary,refunds}' else '[]'::jsonb end)
    ) r where upper(coalesce(r->>'refundStatus','')) not in ('FAILED','CANCELED','CANCELLED','REJECTED'))
    or exists(select 1 from unnest(array[e.changes->>'orderPaymentStatus',e.raw->>'orderPaymentStatus',e.raw#>>'{order,orderPaymentStatus}']) s
       where upper(s) in ('REFUNDED','PARTIALLY_REFUNDED','FULLY_REFUNDED')) then 'Refund recorded' end
 ]::text[],null)),e.memos
 from evidence e cross join checked
 union all
 select o.platform||':'||o.order_id,case when f.state='ready' then f.through_at end,'[]'::jsonb,
   to_jsonb(array_remove(array[
     case when o.cancelled then 'Cancellation' end,
     case when nullif(o.cancel_return,'') is not null then 'Return or cancellation' end,
     case when exists(select 1 from public.weekly_sales_refunds r where r.market=o.platform
       and r.order_number=o.order_number and r.state in ('pending','completed')) then 'Refund recorded' end
   ]::text[],null)),'[]'::jsonb
 from other o left join public.weekly_sales_feed f on f.market=o.platform;
$checks$;
revoke all on function public.shipment_order_checks(jsonb) from public,anon,authenticated;

create or replace function public.shipment_funds_followup(_orders jsonb) returns jsonb
language plpgsql stable security definer set search_path='' set statement_timeout='20s' as $followup$
begin
 if not exists(select 1 from public.employees where user_id=auth.uid() and active and lower(role)='admin') then
  raise exception 'Active admin access required' using errcode='42501';end if;
 if jsonb_typeof(_orders) is distinct from 'array' or jsonb_array_length(_orders)>50 then
  raise exception 'Maximum 50 orders per batch';end if;
 return (select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('buyer',e.buyer_username,'delivery',w.delivery,
  'ebay_shipping',case when w.order_number is not null then jsonb_build_object(
    'status',w.seller_shipping_status,'checked',w.seller_shipping_checked_at,
    'tracking',w.seller_tracking_number,'browser_checked',w.browser_checked) end)), '[]')
  from public.shipment_order_checks(_orders) c
  left join public.ebay_orders e on c.key='ebay:'||e.id::text
  left join public.ebay_report_watch w on w.order_number=e.order_number);
end
$followup$;
revoke all on function public.shipment_funds_followup(jsonb) from public,anon;
grant execute on function public.shipment_funds_followup(jsonb) to authenticated;

-- Active packages only for routine checks. A mixed label keeps its valid orders
-- in the carrier queue. Review counts are distinct orders, not additional parcels.
create or replace function public.shipment_watch_index(_filter text default 'active',_search text default '',_platform text default 'all')
returns jsonb language plpgsql stable security definer set search_path='' as $index$
declare result jsonb;
begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then
   raise exception 'Inventory staff access required' using errcode='42501';end if;
 with packages as materialized (
  select p.id,p.carrier,p.tracking_number,p.last_checked_at,p.carrier_status,p.status_details,p.last_error,
    p.due_at,p.accepted_at,p.delivered_at,p.marketplace_delivered,p.stopped_at,public.shipment_watch_state(p) state,
    coalesce(p.accepted_at<statement_timestamp()-interval '192 hours' and p.delivered_at is null and not p.marketplace_delivered and p.stopped_at is null,false) long_transit
  from public.shipment_watch_packages p
  where (_platform='all' or exists(select 1 from public.shipment_watch_items i where i.package_id=p.id and i.platform=_platform))
  and (coalesce(_search,'')='' or p.tracking_number ilike '%'||left(_search,120)||'%' or p.id::text=_search
   or exists(select 1 from public.shipment_watch_items i where i.package_id=p.id and concat_ws(' ',i.order_number,i.buyer,i.customer) ilike '%'||left(_search,120)||'%'))
 ), links as materialized (
  select distinct i.package_id,i.platform,i.order_id,i.order_number,i.platform||':'||i.order_id as key,
    p.state not in ('delivered','stopped') as active
  from public.shipment_watch_items i join packages p on p.id=i.package_id
  where (_platform='all' or i.platform=_platform) and
    (p.state not in ('delivered','stopped') or _filter in ('all',p.state))
 ), wanted as materialized (
  select platform,order_id,key,bool_or(active) as active from links group by platform,order_id,key
 ), flags as materialized (
  select w.key,w.active from wanted w left join public.shipment_order_checks(
    (select coalesce(jsonb_agg(jsonb_build_object('platform',platform,'order_id',order_id)),'[]') from wanted)
  ) c on c.key=w.key
  where jsonb_array_length(c.exclusions)>0 or c.issues_checked_at is null
     or c.issues_checked_at not between statement_timestamp()-interval '24 hours' and statement_timestamp()
 ), parcels as (
  select l.package_id,jsonb_agg(distinct l.key) orders,bool_or(f.key is null) has_regular,bool_or(f.key is not null) has_review
  from links l left join flags f using(key) group by l.package_id
 ), classified as materialized (
  select p.*,coalesce(s.orders,'[]') orders,coalesce(s.has_regular,true) has_regular,coalesce(s.has_review,false) has_review
  from packages p left join parcels s on s.package_id=p.id
 ), filtered as materialized (
  select * from classified where _filter='all' or (_filter in ('delivered','stopped') and state=_filter)
   or (_filter='order_review' and has_review and state not in ('delivered','stopped'))
   or (has_regular and ((_filter='active' and state not in ('delivered','stopped'))
     or (_filter='verification' and state in ('unavailable','unverified','needs_carrier'))
     or (_filter='long_transit' and long_transit) or state=_filter))
 ), visible as materialized (
  select distinct l.platform,l.order_id,l.order_number,l.key from links l join filtered p on p.id=l.package_id
 )
 select jsonb_build_object(
  'packages',coalesce((select jsonb_agg(to_jsonb(p)-'has_regular'-'has_review' order by due_at,id) from filtered p),'[]'),
  'orders',coalesce((select jsonb_agg(to_jsonb(o)-'key') from visible o),'[]'),
  'review_keys',coalesce((select jsonb_agg(distinct f.key) from flags f join visible v using(key)),'[]'),
  'counts',(select coalesce(jsonb_object_agg(state,n),'{}') from
     (select state,count(*) n from classified where has_regular or state in ('delivered','stopped') group by state)c)
   ||jsonb_build_object('long_transit',(select count(*) from classified where has_regular and long_transit),
                         'order_review',(select count(*) from flags where active)),
  'settings',(public.shipment_watch_list(case when _filter='order_review' then 'active' else _filter end,_search,0,_platform)->'settings')
    ||jsonb_build_object('can_finance',exists(select 1 from public.employees where user_id=auth.uid() and active and lower(role)='admin'))
 ) into result;
 return result;
end
$index$;
revoke all on function public.shipment_watch_index(text,text,text) from public,anon;
grant execute on function public.shipment_watch_index(text,text,text) to authenticated;
notify pgrst,'reload schema';
