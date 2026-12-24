-- Default financial report. Full history stays in shipment_watch_index for explicit exports.
-- Use positive release or settlement evidence, never the age of an order, to skip it.
create or replace function public.shipment_funds_worklist(_platform text default 'all')
returns jsonb language plpgsql stable security definer set search_path='' set statement_timeout='15s' as $$
declare scans jsonb;
begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) or not exists (
   select 1 from public.employees where user_id=auth.uid() and active and lower(role)='admin'
 ) then raise exception 'Active admin access required' using errcode='42501'; end if;
 if _platform is null or _platform not in ('all','ebay','tiktok','whatnot') then
   raise exception 'Unknown marketplace';
 end if;
 scans:=public.shipment_funds_scan_queue(_platform);
 return (
 with links as materialized (
   select distinct i.platform,i.order_id,i.order_number,i.package_id,
     p.delivered_at is null and not coalesce(p.marketplace_delivered,false) as in_flight
   from public.shipment_watch_items i join public.shipment_watch_packages p on p.id=i.package_id
   where p.stopped_at is null and (_platform='all' or i.platform=_platform)
 ), tracked as materialized (
   select platform,order_id,order_number,bool_or(in_flight) as in_flight
   from links group by platform,order_id,order_number
 ), held as materialized (
   -- Preserve both sales and reserves. Absence on the hold list is never release evidence.
   select distinct v->>'oid' order_number from public.ebay_account_holds a
   cross join lateral jsonb_array_elements(a.entries) v
   where a.singleton and nullif(v->>'oid','') is not null
 ), open_labels as (
   -- Keep the package for shared labels even if its original order is already released.
   select distinct l.platform,l.order_id from links l
   join jsonb_to_recordset(coalesce(scans,'[]')) x(package_id text,is_open boolean)
     on l.package_id::text=x.package_id where x.is_open
 ), issues as materialized (
   -- Same definition of unresolved issues as shipment_funds_followup.
   select c.order_id,c.order_number,c.updated_at from public.ebay_return_cases c
   where case when upper(coalesce(c.ebay_status,''))='CLOSED_ESCALATED' then coalesce(c.status,'') not in ('closed','cancelled')
    when nullif(c.ebay_status,'') is not null then upper(c.ebay_status) !~ '(^|_)(CLOSED|CANCELLED|CANCELED|RESOLVED|SELLER_WON|SELLER_LOST|DISPUTE_REVERSED|REJECTED|DECLINED)($|_)'
    else coalesce(c.status,'') not in ('closed','cancelled') end
 ), ebay as (
   select t.platform,t.order_id,t.order_number,
     jsonb_build_array(e.updated_at,w.state_at,w.active,h.checked_at,h.funds,s.modified_at,j.updated_at,j.state,
       ci.changed,ci.n,a.order_number is not null) revision
   from tracked t
   left join public.ebay_orders e on e.order_number=t.order_number and e.id::text=t.order_id
   left join public.ebay_report_watch w on w.order_number=e.order_number
   left join public.weekly_ebay_payment_observations h on h.order_number=e.order_number
   left join public.weekly_ebay_sale_updates s on s.order_number=e.order_number
   left join public.ebay_finance_jobs j on j.job_key=e.order_number
   left join held a on a.order_number=t.order_number
   left join open_labels q on q.platform=t.platform and q.order_id=t.order_id
   left join lateral (select count(*) n,max(c.updated_at) changed from issues c
      where c.order_id=e.id or c.order_number=t.order_number) ci on true
   where t.platform='ebay' and (
     t.in_flight or q.order_id is not null or e.id is null or a.order_number is not null
     or ci.n>0 or w.active or j.state in ('queued','working','retry')
     -- An old failed job cannot override a newer positive release observation.
     or (j.state in ('failed','no_data') and j.updated_at>greatest(w.state_at,h.checked_at))
     or (h.checked_at>=coalesce(w.state_at,'-infinity') and h.funds not in ('available','paid_out'))
     -- The watch trigger deactivates only after positive sale release evidence.
     -- Historical orders without that evidence stay in the verification set.
     or case when w.active is false and w.state_at<=statement_timestamp() then false
       when w.active is null then public.ebay_sale_watch_state(e.order_number,e.raw_payload->'ebayFinance') is distinct from false
         or nullif(e.raw_payload#>>'{ebayFinance,syncedAt}','') is null
       else true end
     -- Reopen a previously released sale when a refund/cancellation update arrives.
     or s.modified_at>=coalesce(w.state_at,'-infinity')
     or (s.changes->>'orderCancelStatus' in ('CANCEL_REQUESTED','CANCEL_PENDING'))
     or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(s.changes->'refunds')='array'
        then s.changes->'refunds' else '[]'::jsonb end) r where upper(r->>'refundStatus') in ('PENDING','PROCESSING','IN_PROGRESS'))
     or jsonb_path_exists(e.raw_payload,
       '$.ebayFinance.transactions[*] ? ((@.transactionType == "REFUND" || @.transactionType == "DISPUTE" || @.transactionType == "ADJUSTMENT") && (@.transactionStatus == "PENDING" || @.transactionStatus == "FUNDS_PROCESSING" || @.transactionStatus == "FUNDS_ON_HOLD" || @.transactionStatus == "IN_PROGRESS"))')
     or (e.updated_at>greatest(w.state_at,j.last_checked_at) and
       (e.updated_at>statement_timestamp()-interval '24 hours'
         or public.ebay_sale_watch_state(e.order_number,e.raw_payload->'ebayFinance') is distinct from false
         or upper(coalesce(e.raw_payload->>'orderPaymentStatus',e.raw_payload#>>'{order,orderPaymentStatus}',''))
             in ('PENDING','FAILED','PARTIALLY_REFUNDED','REFUNDED','FULLY_REFUNDED')
         or upper(coalesce(e.raw_payload->>'orderCancelStatus',e.raw_payload#>>'{order,cancelStatus,cancelState}',''))
             in ('CANCEL_REQUESTED','CANCEL_PENDING')))
   )
 ), other as (
   select t.platform,t.order_id,t.order_number,
      jsonb_build_array(tt.updated_at,wn.source_updated_at,refund.changed,settled.checked,refund.unresolved) revision
   from tracked t
   left join open_labels q on q.platform=t.platform and q.order_id=t.order_id
   left join public.tiktok_orders tt on t.platform='tiktok' and tt.order_number=t.order_number
   left join public.whatnot_orders wn on t.platform='whatnot' and wn.id=t.order_number
   left join lateral (select max(source_updated_at) changed,bool_or(state='pending' or
      (state='completed' and (item_amount is null or currency is distinct from 'USD'))) unresolved
     from public.weekly_sales_refunds where market=t.platform and order_number=t.order_number) refund on true
   left join public.weekly_sales_feed feed on feed.market=t.platform
   left join lateral (select max(checked_at) checked,bool_and(currency='USD' and checked_at<=statement_timestamp()
       and (market<>'tiktok' or checked_at>statement_timestamp()-interval '7 days')) verified
     from public.weekly_sales_settlements where market=t.platform and order_number=t.order_number) settled on true
   where t.platform in ('tiktok','whatnot') and (t.in_flight or q.order_id is not null
     or refund.unresolved or settled.verified is not true or refund.changed>=settled.checked
     or feed.state is distinct from 'ready' or feed.through_at is null or feed.through_at<statement_timestamp()-interval '1 day'
     or nullif(tt.cancel_return,'') is not null or tt.reopened_at is not null
     or wn.cancelled_at>settled.checked or wn.source_updated_at>settled.checked)
 ), selected as materialized (
   select * from ebay union all select * from other
 ), package_orders as (
   select l.package_id,jsonb_agg(distinct l.platform||':'||l.order_id) orders
   from links l join selected s using(platform,order_id) group by l.package_id
 ), packages as (
   select p.id,p.carrier,p.tracking_number,p.last_checked_at,p.due_at,p.accepted_at,p.delivered_at,
     p.marketplace_delivered,public.shipment_watch_state(p) state,o.orders
   from package_orders o join public.shipment_watch_packages p on p.id=o.package_id
 )
 select jsonb_build_object('settings',jsonb_build_object('can_finance',true),
   'orders',coalesce((select jsonb_agg(to_jsonb(s) order by s.platform,s.order_number) from selected s),'[]'),
   'packages',coalesce((select jsonb_agg(to_jsonb(p) order by p.due_at,p.id) from packages p),'[]'),
   'history_orders',(select count(*) from tracked)-(select count(*) from selected),
   'queue',scans)
 );
end$$;
revoke all on function public.shipment_funds_worklist(text) from public,anon,authenticated;
grant execute on function public.shipment_funds_worklist(text) to authenticated;
notify pgrst,'reload schema';
