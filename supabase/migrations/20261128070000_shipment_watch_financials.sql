-- Thin, complete index for sorting/filtering across pages. Financial evidence
-- is fetched independently so it never blocks carrier records for workers.
create function public.shipment_watch_index(_filter text default 'active',_search text default '',_platform text default 'all') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then raise exception 'Inventory staff access required' using errcode='42501';end if;
 with packages as materialized (
  select p.id,p.due_at,p.accepted_at,p.delivered_at,p.marketplace_delivered,p.stopped_at,public.shipment_watch_state(p) state,
   coalesce(p.accepted_at<statement_timestamp()-interval '192 hours' and p.delivered_at is null and not p.marketplace_delivered and p.stopped_at is null,false) long_transit
  from public.shipment_watch_packages p
  where (_platform='all' or exists(select 1 from public.shipment_watch_items i where i.package_id=p.id and i.platform=_platform))
  and (coalesce(_search,'')='' or p.tracking_number ilike '%'||left(_search,120)||'%' or p.id::text=_search
   or exists(select 1 from public.shipment_watch_items i where i.package_id=p.id and concat_ws(' ',i.order_number,i.buyer,i.customer) ilike '%'||left(_search,120)||'%'))
 ), filtered as materialized (select * from packages where _filter='all' or (_filter='active' and state not in('delivered','stopped')) or (_filter='verification' and state in('unavailable','unverified','needs_carrier')) or (_filter='long_transit' and long_transit) or state=_filter),
 links as materialized (select distinct i.package_id,i.platform,i.order_id,i.order_number from public.shipment_watch_items i join filtered p on p.id=i.package_id)
 select jsonb_build_object('packages',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('orders',coalesce((select jsonb_agg(distinct i.platform||':'||i.order_id) from links i where i.package_id=p.id),'[]')) order by due_at,id) from filtered p),'[]'),
 'orders',coalesce((select jsonb_agg(to_jsonb(o)) from(select distinct platform,order_id,order_number from links)o),'[]'),
 'counts',(select coalesce(jsonb_object_agg(state,n),'{}') from(select state,count(*) n from packages group by state)c)||jsonb_build_object('long_transit',(select count(*) from packages where long_transit)),
 'settings',(public.shipment_watch_list(_filter,_search,0,_platform)->'settings')||jsonb_build_object('can_finance',exists(select 1 from public.employees where user_id=auth.uid() and active and lower(role)='admin'))) into result;
 return result;
end$$;

create function public.shipment_watch_page(_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then raise exception 'Inventory staff access required' using errcode='42501';end if;
 if coalesce(cardinality(_ids),0)>40 then raise exception 'Maximum 40 packages per page';end if;
 return coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('state',public.shipment_watch_state(p),
  'items',(select jsonb_agg(to_jsonb(i) order by i.closed_at,i.order_number) from public.shipment_watch_items i where i.package_id=p.id)) order by array_position(_ids,p.id))
  from public.shipment_watch_packages p where p.id=any(_ids)),'[]');
end$$;

-- Add an order scope to the established payout reader. Keep its exact credit,
-- hold, refund, Seller Hub freshness and payout matching rules.
do $$declare f text:=pg_get_functiondef('public.weekly_ebay_item_payments(date,date,timestamp,jsonb)'::regprocedure);begin
 if strpos(f,'FUNCTION public.weekly_ebay_item_payments(_start date, _end date, _cutoff timestamp without time zone, _sales jsonb)')=0
  or strpos(f,'where e.sale_date>=_start')=0 then raise exception 'Unexpected payment reader';end if;
 f:=replace(f,'FUNCTION public.weekly_ebay_item_payments(_start date, _end date, _cutoff timestamp without time zone, _sales jsonb)',
 'FUNCTION public.shipment_watch_ebay_payments(_start date, _end date, _cutoff timestamp without time zone, _sales jsonb, _orders text[])');
 execute replace(f,'where e.sale_date>=_start','where e.order_number=any(_orders) and e.sale_date>=_start');
end$$;
revoke all on function public.shipment_watch_ebay_payments(date,date,timestamp,jsonb,text[]) from public,anon,authenticated;

create function public.shipment_watch_financials(_orders jsonb) returns jsonb
language plpgsql stable security definer set search_path='' set statement_timeout='20s' as $$
declare nums text[];first_day date;last_day date;financials jsonb;payments jsonb;result jsonb;mk text;other_rows jsonb;begin
 if not exists(select 1 from public.employees where user_id=auth.uid() and active and lower(role)='admin') then raise exception 'Active admin access required' using errcode='42501';end if;
 if jsonb_typeof(_orders) is distinct from 'array' or jsonb_array_length(_orders)>50 then raise exception 'Maximum 50 orders per batch';end if;
 select array_agg(distinct e.order_number),min((e.sale_date at time zone 'America/New_York')::date),max((e.sale_date at time zone 'America/New_York')::date)+1
 into nums,first_day,last_day from public.ebay_orders e join jsonb_to_recordset(_orders) x(platform text,order_id text) on x.platform='ebay' and x.order_id=e.id::text;
 financials:=public.get_order_history_financials(coalesce(nums,'{}'));
 payments:=public.shipment_watch_ebay_payments(first_day,last_day,statement_timestamp() at time zone 'America/New_York',
  coalesce((select jsonb_agg(jsonb_build_object('order_number',r->>'order_number','booked',r->'original','cancelled',r->'cancelled','refunded',r->'refunded',
   'net',r->'net_sales','needs_review',not coalesce((r->>'sales_complete')::boolean,false),'proceeds',r->'earnings','proceeds_complete',r->'earnings_complete')) from jsonb_array_elements(financials) r),'[]'),coalesce(nums,'{}'));
 select coalesce(jsonb_agg((f.value-'line_ids')||jsonb_build_object('key','ebay:'||e.id::text,'platform','ebay','order_number',e.order_number,'currency','USD',
  'payment',coalesce(p.value-'items'-'hold_detail'-'parts','{}'))),'[]') into result
 from public.ebay_orders e join jsonb_array_elements(financials) f on f.value->>'order_number'=e.order_number
 left join jsonb_array_elements(payments) p on p.value->>'id'=e.order_number;
 -- Other marketplaces reuse the dashboard's net-sales and refund coverage.
 -- A settlement is not proof of bank payment; funds remain unconfirmed here.
 foreach mk in array array['tiktok','whatnot'] loop
  if not exists(select 1 from jsonb_to_recordset(_orders) x(platform text) where x.platform=mk) then continue;end if;
  if mk='tiktok' then
   select min(public.weekly_sales_local_time(e.created_time)::date),max(public.weekly_sales_local_time(e.created_time)::date)+1 into first_day,last_day
   from public.tiktok_orders e join jsonb_to_recordset(_orders) x(platform text,order_id text) on x.platform=mk and x.order_id=e.id::text;
  else
   select min((e.purchased_at at time zone 'America/New_York')::date),max((e.purchased_at at time zone 'America/New_York')::date)+1 into first_day,last_day
   from public.whatnot_orders e join jsonb_to_recordset(_orders) x(platform text,order_id text) on x.platform=mk and x.order_id=e.id::text;
  end if;
  with selected as (
   select distinct x.order_id,case when mk='tiktok' then e.order_number else x.order_id end num from jsonb_to_recordset(_orders) x(platform text,order_id text)
   left join public.tiktok_orders e on mk='tiktok' and e.id::text=x.order_id where x.platform=mk
  ), sales as materialized (
   select s.*,o.order_id,not s.needs_review and f.state='ready' and f.through_at>=statement_timestamp()-interval '1 day'
    and f.progress->>'coverage_start' is not null and s.purchased>=(f.progress->>'coverage_start')::timestamptz at time zone 'America/New_York'
    and s.purchased<=f.through_at at time zone 'America/New_York' as complete
   from public.weekly_sales_order_rows_for_market(first_day,last_day,null,mk) s join selected o on o.num=s.order_number left join public.weekly_sales_feed f on f.market=mk
  ), proceeds as (select * from public.weekly_sales_proceeds_from_rows(first_day,last_day,null,coalesce((select jsonb_agg(to_jsonb(s)) from sales s),'[]'),mk))
  select coalesce(jsonb_agg(jsonb_build_object('key',mk||':'||s.order_id,'platform',mk,'order_number',s.order_number,'currency','USD',
   'original',s.booked,'cancelled',s.cancelled,'refunded',s.refunded,'net_sales',case when s.complete then greatest(0,s.booked-s.cancelled-s.refunded) end,
   'sales_complete',coalesce(s.complete,false),'earnings',p.posted,'earnings_complete',coalesce(p.complete,false),'payment','{}'::jsonb,
   'review_reason',case when not coalesce(s.complete,false) then 'Sales or refund feed needs verification' when not coalesce(p.complete,false) then 'Order deductions need verification' end)),'[]') into other_rows
  from sales s left join proceeds p on p.market=mk and p.order_number=s.order_number;
  result:=result||other_rows;
 end loop;
 return result;
end$$;
revoke all on function public.shipment_watch_index(text,text,text),public.shipment_watch_page(uuid[]),public.shipment_watch_financials(jsonb) from public,anon,authenticated;
grant execute on function public.shipment_watch_index(text,text,text),public.shipment_watch_page(uuid[]),public.shipment_watch_financials(jsonb) to authenticated;
notify pgrst,'reload schema';
