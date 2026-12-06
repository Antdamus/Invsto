-- The shipment report's order coverage is not the seller's account balance.
-- Expose the same complete, verified hold ledger used by the dashboard.
alter table public.ebay_account_holds
 add column if not exists api_available_cents bigint,
 add column if not exists api_processing_cents bigint,
 add column if not exists api_total_cents bigint;
create or replace function public.shipment_funds_account() returns jsonb
language plpgsql stable security definer set search_path='' set statement_timeout='20s' as $$
begin
 if not exists(select 1 from public.employees where user_id=auth.uid() and active and lower(role)='admin') then
  raise exception 'Active admin access required' using errcode='42501';
 end if;
 return (select jsonb_build_object('verified_at',h.verified_at,'ledger_cents',h.ledger_cents,
  'api_at',h.api_at,'api_cents',h.api_cents,'api_error',h.api_error,
  'api_available_cents',h.api_available_cents,'api_processing_cents',h.api_processing_cents,'api_total_cents',h.api_total_cents,
  'entries',case when jsonb_typeof(h.entries)='array' then
   (select coalesce(jsonb_agg(r.value||jsonb_build_object('order_id',e.id,'order_status',e.status,
    'label_status',e.label_status,'saved_tracking',coalesce(nullif(e.tracking_number,''),nullif(e.label_metadata->>'trackingNumber','')),
    'finance_checked',e.raw_payload#>>'{ebayFinance,syncedAt}',
    'release_observed',coalesce(f.released,false))),'[]'::jsonb)
    from jsonb_array_elements(h.entries) r
    left join public.ebay_orders e on e.order_number=r.value->>'oid'
    left join lateral (
     select count(*)>0 and bool_and(t->>'transactionStatus' in ('FUNDS_AVAILABLE_FOR_PAYOUT','PAYOUT_INITIATED','PAYOUT','PAID_OUT')) released
     from jsonb_array_elements(coalesce(e.raw_payload#>'{ebayFinance,transactions}','[]')) t
     where t->>'transactionType'='SALE' and t->>'bookingEntry'='CREDIT'
      and t->>'transactionStatus'<>'FAILED'
      and (t->>'orderNumber'=e.order_number or (nullif(t->>'orderNumber','') is null
       and e.raw_payload#>>'{ebayFinance,orderNumber}'=e.order_number
       and e.raw_payload#>>'{ebayFinance,source}'='ebay_finances_api'))
    ) f on true) else null end)
  from public.ebay_account_holds h where singleton);
end$$;
revoke all on function public.shipment_funds_account() from public,anon;
grant execute on function public.shipment_funds_account() to authenticated;
notify pgrst,'reload schema';
