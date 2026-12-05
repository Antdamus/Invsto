begin;
set local lock_timeout='5s';

-- A paid-out retroactive hold and its exact paid-out release cancel each other.
-- Do not treat arbitrary credits as dispute resolutions or change sales amounts.
create or replace function public.ebay_has_unresolved_ledger_debit(_finance jsonb,_order text)
returns boolean language plpgsql stable set search_path='' as $$
declare debit jsonb; release jsonb; hold_id text; release_id text; matches integer;
begin
 for debit in select t from jsonb_path_query(_finance,
  '$.transactions[*] ? ((@.transactionType == "DISPUTE" || @.transactionType == "ADJUSTMENT") && @.bookingEntry == "DEBIT" && @.transactionStatus != "FAILED")') t
 loop
  hold_id:=debit->>'transactionId';
  if _finance->>'source' is distinct from 'ebay_finances_api'
   or nullif(_order,'') is null or _finance->>'orderNumber' is distinct from _order
   or debit->>'orderNumber' is distinct from _order
   or debit->>'transactionType' is distinct from 'DISPUTE'
   or debit->>'transactionStatus' is distinct from 'PAYOUT'
   or coalesce(hold_id !~ '^RETRO_HOLD-[0-9]+$',true) then return true;end if;
  release_id:='RETRO_RELEASE-'||substr(hold_id,length('RETRO_HOLD-')+1);
  select count(*) into matches from jsonb_array_elements(_finance->'transactions') t
   where t->>'transactionId'=hold_id;
  if matches<>1 then return true;end if;
  select count(*),jsonb_agg(t)->0 into matches,release
   from jsonb_array_elements(_finance->'transactions') t where t->>'transactionId'=release_id;
  if matches<>1 or release->>'transactionType' is distinct from 'CREDIT'
   or release->>'bookingEntry' is distinct from 'CREDIT'
   or release->>'transactionStatus' is distinct from 'PAYOUT'
   or release->>'orderNumber' is distinct from _order
   or debit->>'currency' is distinct from 'USD' or release->>'currency' is distinct from 'USD'
   or coalesce(debit->>'amount' !~ '^[0-9]+([.][0-9]+)?$',true)
   or coalesce(release->>'amount' !~ '^[0-9]+([.][0-9]+)?$',true)
   or coalesce(debit->>'transactionDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?Z$',true)
   or coalesce(release->>'transactionDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?Z$',true)
  then return true;end if;
  if (debit->>'amount')::numeric<=0
   or (debit->>'amount')::numeric<>(release->>'amount')::numeric
   or (release->>'transactionDate')::timestamptz<(debit->>'transactionDate')::timestamptz
  then return true;end if;
 end loop;
 return false;
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
 return true;
end$$;
revoke all on function public.ebay_has_unresolved_ledger_debit(jsonb,text) from public,anon,authenticated;

do $$
declare definition text; old_check text; new_check text;
begin
 definition:=pg_get_functiondef('public.weekly_sales_order_rows_for_market(date,date,text[],text)'::regprocedure);
 old_check:=$old$jsonb_path_exists(e.raw_payload,'$.ebayFinance.transactions[*] ? ((@.transactionType == "DISPUTE" || @.transactionType == "ADJUSTMENT") && @.bookingEntry == "DEBIT" && @.transactionStatus != "FAILED")')$old$;
 new_check:='public.ebay_has_unresolved_ledger_debit(e.raw_payload->''ebayFinance'',e.order_number)';
 if strpos(definition,old_check)>0 then execute replace(definition,old_check,new_check);
 elsif strpos(definition,new_check)=0 then raise exception 'Unexpected sales debit reconciliation';end if;
end$$;

notify pgrst,'reload schema';
commit;
