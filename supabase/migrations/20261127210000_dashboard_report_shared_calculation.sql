begin;
set local lock_timeout='5s';

-- A selected marketplace must not reconcile every other marketplace first.
-- Preserve the shared all-market/history API while allowing report pruning.
do $$
declare definition text;begin
 definition:=pg_get_functiondef('public.weekly_sales_order_rows_scoped(date,date,text[])'::regprocedure);
 if strpos(definition,'FUNCTION public.weekly_sales_order_rows_scoped(_start date, _end date, _orders text[])')=0
  or strpos(definition,'where (_orders is null or o.order_number=any(_orders))')=0
  or strpos(definition,'where purchased>=_start')=0
  or strpos(definition,'from public.whatnot_orders where status in')=0 then
  raise exception 'Unexpected sales classification';end if;
 definition:=replace(definition,
  'FUNCTION public.weekly_sales_order_rows_scoped(_start date, _end date, _orders text[])',
  'FUNCTION public.weekly_sales_order_rows_for_market(_start date, _end date, _orders text[], _market text)');
 definition:=replace(definition,'where (_orders is null or o.order_number=any(_orders))',
  'where _market in (''all'',''ebay'') and (_orders is null or o.order_number=any(_orders))');
 definition:=replace(definition,'where purchased>=_start','where _market in (''all'',''tiktok'') and purchased>=_start');
 definition:=replace(definition,'from public.whatnot_orders where status in',
  'from public.whatnot_orders where _market in (''all'',''whatnot'') and status in');
 execute definition;
end$$;
revoke all on function public.weekly_sales_order_rows_for_market(date,date,text[],text) from public,anon,authenticated;

create or replace function public.weekly_sales_order_rows_scoped(_start date,_end date,_orders text[])
returns table(market text,order_number text,purchased timestamp,booked numeric,cancelled numeric,refunded numeric,needs_review boolean)
language sql stable set search_path='' as $$
 select * from public.weekly_sales_order_rows_for_market(_start,_end,_orders,'all')
$$;

-- Sales and proceeds use the same refund classification. Compute those rows
-- once per report and pass that snapshot to proceeds, retaining the existing
-- order-history entry point and all financial reconciliation rules.
do $$
declare definition text;old_call text;new_call text;
begin
 definition:=pg_get_functiondef('public.weekly_sales_proceeds_scoped(date,date,text[])'::regprocedure);
 old_call:='public.weekly_sales_order_rows_scoped(_start,_end,_orders) o';
 if strpos(definition,'FUNCTION public.weekly_sales_proceeds_scoped(_start date, _end date, _orders text[])')=0
  or strpos(definition,old_call)=0 then raise exception 'Unexpected proceeds calculation';end if;
 definition:=replace(definition,
  'FUNCTION public.weekly_sales_proceeds_scoped(_start date, _end date, _orders text[])',
  'FUNCTION public.weekly_sales_proceeds_from_rows(_start date, _end date, _orders text[], _sales jsonb, _market text)');
 if strpos(definition,'where (_orders is null or o.order_number=any(_orders))')=0
  or strpos(definition,'where _orders is null group by')=0 then raise exception 'Unexpected proceeds market filters';end if;
 definition:=replace(definition,'where (_orders is null or o.order_number=any(_orders))',
  'where _market in (''all'',''ebay'') and (_orders is null or o.order_number=any(_orders))');
 definition:=replace(definition,'where _orders is null group by',
  'where _orders is null and (_market=''all'' or s.market=_market) group by');
 new_call:='jsonb_to_recordset(_sales) as o(market text,order_number text,booked numeric,cancelled numeric,refunded numeric,needs_review boolean)';
 execute replace(definition,old_call,new_call);
end$$;
revoke all on function public.weekly_sales_proceeds_from_rows(date,date,text[],jsonb,text) from public,anon,authenticated;

create or replace function public.weekly_sales_proceeds_scoped(_start date,_end date,_orders text[])
returns table(market text,order_number text,posted numeric,complete boolean)
language sql stable set search_path='' as $$
 select * from public.weekly_sales_proceeds_from_rows(_start,_end,_orders,
  coalesce((select jsonb_agg(to_jsonb(r)) from public.weekly_sales_order_rows_scoped(_start,_end,_orders) r),'[]'::jsonb),'all')
$$;

do $$
declare definition text;old_rows text;old_proceeds text;
begin
 definition:=pg_get_functiondef('public.get_weekly_sales_for_market(date,text)'::regprocedure);
 old_rows:='public.weekly_sales_order_rows(least(m,anchor-7),end_date) o';
 old_proceeds:='public.weekly_sales_proceeds(least(m,anchor-7),end_date) p';
 if strpos(definition,'with classified as (')=0 or strpos(definition,old_rows)=0 or strpos(definition,old_proceeds)=0 then
  raise exception 'Unexpected dashboard report calculation';end if;
 definition:=replace(definition,'with classified as (',$replacement$with source_orders as materialized (
  select * from public.weekly_sales_order_rows_for_market(least(m,anchor-7),end_date,null,_market)
 ), source_proceeds as materialized (
  select * from public.weekly_sales_proceeds_from_rows(least(m,anchor-7),end_date,null,
   coalesce((select jsonb_agg(to_jsonb(s)) from source_orders s),'[]'::jsonb),_market)
 ), classified as ($replacement$);
 definition:=replace(definition,old_rows,'source_orders o');
 definition:=replace(definition,old_proceeds,'source_proceeds p');
 execute definition;
end$$;

notify pgrst,'reload schema';
commit;
