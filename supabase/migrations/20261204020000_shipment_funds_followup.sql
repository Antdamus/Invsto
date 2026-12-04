-- Read-only evidence for payment follow-up. No shipment, case or payment is changed.
create or replace function public.shipment_funds_followup(_orders jsonb) returns jsonb
language plpgsql stable security definer set search_path='' set statement_timeout='20s' as $$
declare result jsonb; checked timestamptz;
begin
 if not exists(select 1 from public.employees where user_id=auth.uid() and active and lower(role)='admin') then
  raise exception 'Active admin access required' using errcode='42501';end if;
 if jsonb_typeof(_orders) is distinct from 'array' or jsonb_array_length(_orders)>50 then
  raise exception 'Maximum 50 orders per batch';end if;
 select case when count(last_success_at)=4 and max(last_success_at)<=statement_timestamp() then min(last_success_at) end into checked
 from public.ebay_issue_sync_lanes where lane in ('return','inquiry','case','payment_dispute');
 with wanted as (select distinct x.order_id from jsonb_to_recordset(_orders) x(platform text,order_id text) where platform='ebay'),
 evidence as (
 select e.id,e.order_number,e.buyer_username,e.raw_payload,e.status,
  coalesce((select jsonb_agg(jsonb_build_object('kind',coalesce(c.source_lane,c.issue_kind,'customer_issue'),
   'reference',c.ebay_return_id,'status',coalesce(c.ebay_status,c.status)))
   from public.ebay_return_cases c where (c.order_id=e.id or c.order_number=e.order_number) and
   case when upper(coalesce(c.ebay_status,''))='CLOSED_ESCALATED' then coalesce(c.status,'') not in ('closed','cancelled')
    when nullif(c.ebay_status,'') is not null then upper(c.ebay_status) !~ '(^|_)(CLOSED|CANCELLED|CANCELED|RESOLVED|SELLER_WON|SELLER_LOST|DISPUTE_REVERSED|REJECTED|DECLINED)($|_)'
    else coalesce(c.status,'') not in ('closed','cancelled') end),'[]') as issues,
  coalesce((select jsonb_agg(t->>'memo') from jsonb_array_elements(coalesce(e.raw_payload#>'{ebayFinance,transactions}','[]')) t
   where t->>'transactionType'='SALE' and t->>'bookingEntry'='CREDIT' and t->>'transactionStatus'='FUNDS_ON_HOLD'
   and nullif(t->>'memo','') is not null),'[]') as memos,
  exists(select 1 from jsonb_array_elements(coalesce(e.raw_payload#>'{order,paymentSummary,payments}','[]')) p
   cross join lateral jsonb_array_elements(coalesce(p->'paymentHolds','[]')) h
   where h->>'holdState'='HELD' and h->>'holdReason' ~* '(return|dispute|chargeback|refund|cancel|claim|compliance|restriction)') as issue_hold,
  exists(select 1 from jsonb_array_elements(coalesce(e.raw_payload#>'{ebayFinance,transactions}','[]')) t
   where t->>'transactionType'='REFUND' and t->>'transactionStatus'<>'FAILED') as has_refund
 from public.ebay_orders e join wanted w on w.order_id=e.id::text
 )
 select coalesce(jsonb_agg(jsonb_build_object('key','ebay:'||e.id::text,'buyer',e.buyer_username,
  'issues_checked_at',checked,'issues',e.issues,'hold_memos',e.memos,
  'delivery',(select delivery from public.ebay_report_watch where order_number=e.order_number),
  'exclusions',to_jsonb(array_remove(array[
   case when jsonb_array_length(e.issues)>0 then 'Active return, dispute or buyer claim' end,
   case when e.issue_hold or exists(select 1 from jsonb_array_elements_text(e.memos) m where m ~* '(open return|dispute|chargeback|refund|cancel|claim|compliance|account.{0,30}(restrict|suspend|verif))') then 'Issue-related payment hold' end,
   case when e.status='cancelled' or upper(coalesce(e.raw_payload->>'orderCancelStatus',e.raw_payload#>>'{order,cancelStatus,cancelState}',''))
    in ('CANCELED','CANCELLED','CANCEL_REQUESTED','CANCEL_PENDING','CANCEL_CLOSED_WITH_REFUND') then 'Cancellation' end,
   case when e.has_refund or jsonb_array_length(coalesce(e.raw_payload#>'{order,paymentSummary,refunds}','[]'))>0
    or upper(coalesce(e.raw_payload->>'orderPaymentStatus',e.raw_payload#>>'{order,orderPaymentStatus}','')) in ('REFUNDED','PARTIALLY_REFUNDED') then 'Refund recorded' end
  ]::text[],null)))),'[]') into result from evidence e;
 return result;
end$$;
revoke all on function public.shipment_funds_followup(jsonb) from public,anon;
grant execute on function public.shipment_funds_followup(jsonb) to authenticated;
notify pgrst,'reload schema';
