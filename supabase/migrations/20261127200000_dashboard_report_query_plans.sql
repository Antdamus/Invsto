begin;
set local lock_timeout='5s';

-- SQL-language functions plan the optional order/date filters without their
-- actual values. At production size that plan times out, although the same
-- calculation with a selected month completes promptly. Keep the formulas and
-- permissions, but give these two shared queries a parameter-specific plan.
do $$
declare signature text;definition text;body text;header text;old_join text;new_join text;
begin
 foreach signature in array array[
  'public.weekly_sales_order_rows_scoped(date,date,text[])',
  'public.weekly_sales_proceeds_scoped(date,date,text[])'
 ] loop
  definition:=pg_get_functiondef(signature::regprocedure);
  if strpos(definition,'LANGUAGE sql')=0 or strpos(definition,'$function$')=0 then
   raise exception 'Unexpected report function definition: %',signature;
  end if;
  header:=split_part(definition,'$function$',1);
  body:=btrim(split_part(definition,'$function$',2));
  if signature like '%proceeds_scoped%' then
   -- Read each candidate order's transaction array once. Retain the original
   -- per-transaction ID check and cross-order postage allocation exactly.
   old_join:=$old$from targets k join public.ebay_orders o on (o.raw_payload#>'{ebayFinance,transactionIds}') ? k.tid
 cross join lateral jsonb_array_elements(coalesce(o.raw_payload#>'{ebayFinance,transactions}','[]')) t
 where t->>'transactionId'=k.tid$old$;
   new_join:=$new$from public.ebay_orders o
 cross join lateral jsonb_array_elements(coalesce(o.raw_payload#>'{ebayFinance,transactions}','[]')) t
 join targets k on t->>'transactionId'=k.tid
 where (o.raw_payload#>'{ebayFinance,transactionIds}') ?| array(select tid from targets)
 and (o.raw_payload#>'{ebayFinance,transactionIds}') ? k.tid$new$;
   if strpos(body,old_join)=0 then raise exception 'Unexpected shared transaction lookup';end if;
   body:=replace(body,old_join,new_join);
  end if;
  header:=replace(header,'LANGUAGE sql','LANGUAGE plpgsql');
  header:=replace(header,'AS ',E'SET plan_cache_mode TO ''force_custom_plan''\nAS ');
  execute header||'$function$'||E'\n#variable_conflict use_column\nbegin\nreturn query\n'||rtrim(body,';')||E';\nend\n'||'$function$';
 end loop;
end$$;

-- Only this large read-only report gets a larger request budget. PostgREST
-- applies function statement_timeout at transaction scope; ordinary requests
-- retain the existing eight-second limit. The browser has its own deadline.
alter function public.get_weekly_sales_for_market(date,text) set statement_timeout='25s';
alter function public.get_weekly_marketplace_sales(date) set statement_timeout='25s';
notify pgrst,'reload schema';
commit;
