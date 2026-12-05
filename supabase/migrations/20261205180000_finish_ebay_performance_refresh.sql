begin;
set local lock_timeout='5s';

-- Fulfillment creationDate can be the payment time, not the auction win.
-- Accept the earlier Seller Hub sale only when the paid day, buyer, order,
-- and complete listing identities agree with the independently saved API order.
do $$declare
 src text:=pg_get_functiondef('public.finish_verified_ebay_health_job(uuid,jsonb,integer,text)'::regprocedure);
 guard text:='or exists(select from public.ebay_health_orders o where o.id=r->>''id''';
begin
 if strpos(src,guard)=0 then raise exception 'Unexpected late-payment validation';end if;
 execute replace(src,guard,$g$or exists(
   select from public.ebay_orders o
   where o.order_number=r->>'id' and lower(o.buyer_username)=lower(r->>'buyer')
    and o.raw_payload->>'source'='ebay_fulfillment_api'
    and (o.paid_on_date at time zone 'America/Los_Angeles')::date=(r->>'paid_day')::date
    and date_trunc('minute',o.sale_date)=date_trunc('minute',o.paid_on_date)
    and (r->>'purchased')::timestamptz<o.paid_on_date
    and exists(select from public.ebay_order_lines l where l.order_id=o.id)
    and not exists(select from public.ebay_order_lines l where l.order_id=o.id
      and (l.item_number is null or not exists(select from jsonb_array_elements(r->'items') it where it->>'id'=l.item_number)))
    and not exists(select from jsonb_array_elements(r->'items') it
      where not exists(select from public.ebay_order_lines l where l.order_id=o.id and l.item_number=it->>'id')))
   or exists(select from public.ebay_health_orders o where o.id=r->>'id'$g$);
end$$;

-- Never let hundreds of previously verified rechecks starve new evidence.
do $$declare src text:=pg_get_functiondef('public.claim_ebay_health_jobs()'::regprocedure);
begin
 if strpos(src,'then 0 else 1 end,due,id)')=0 then raise exception 'Unexpected performance queue order';end if;
 execute replace(src,'then 0 else 1 end,due,id)',
  'then 0 else 1 end,case when verified is null then 0 when note is not null then 1 else 2 end,due,id)');
end$$;

-- A bounded browser run returns jobs it has not started, without claiming
-- success or overwriting a different worker's reservation.
create function public.release_ebay_health_jobs(_tickets uuid[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform public.require_ebay_health_admin();
 update public.ebay_health_jobs set ticket=null,owner_id=null,lease_until=null
 where ticket=any(_tickets) and owner_id=auth.uid();
end$$;
revoke all on function public.release_ebay_health_jobs(uuid[]) from public,anon;
grant execute on function public.release_ebay_health_jobs(uuid[]) to authenticated;

-- Show the whole queue, not just the most recently successful page. Including
-- pending/error state in the version also invalidates the report's cached badge.
create or replace function public.ebay_health_freshness() returns jsonb language sql stable set search_path='' as $$
 with s as (
  select kind,jsonb_build_object('last',max(verified),'oldest',min(verified),
   'waiting',count(*) filter(where verified is null),
   'due',count(*) filter(where due<=now()),
   'checking',count(*) filter(where lease_until>now()),
   'errors',count(*) filter(where note is not null),
   'note',(array_agg(note order by attempted desc) filter(where note is not null))[1]) info
  from public.ebay_health_jobs
  where kind<>'orders' or id>=date_trunc('week',(now() at time zone 'America/Los_Angeles')-interval '4 months 1 day')::date::text
  group by kind
 ), packet as (select coalesce(jsonb_object_agg(kind,info),'{}') sources from s)
 select jsonb_build_object('version',md5(sources::text),'sources',sources) from packet;
$$;

-- Retry failed active weeks after installing the date-identity fix. Keep all
-- prior evidence and respect any check already in progress.
update public.ebay_health_jobs set due=least(due,now())
 where kind='orders' and note is not null and coalesce(lease_until,'-infinity')<now()
 and id>=date_trunc('week',(now() at time zone 'America/Los_Angeles')-interval '4 months 1 day')::date::text;
commit;
notify pgrst,'reload schema';
