begin;
set local lock_timeout='5s';

-- Keep Trading transaction dates separate from Fulfillment's creationDate.
-- Re-imports and report syncs can refresh the checkout without erasing a win.
create table public.ebay_order_time_checks (
  order_number text primary key check (order_number ~ '^[0-9]{2}-[0-9]{5}-[0-9]{5}$'),
  sales jsonb, paid_at timestamptz, checked_at timestamptz,
  ticket uuid, ticket_until timestamptz, next_check timestamptz not null default now()
);
alter table public.ebay_order_time_checks enable row level security;
revoke all on public.ebay_order_time_checks from public,anon,authenticated;
grant select,insert,update on public.ebay_order_time_checks to service_role;

-- Only fetch newly paid, open orders. A missing response leaves the order
-- eligible for retry, and completed checks are never polled repeatedly.
create function public.dispatch_ebay_sale_times() returns void
language plpgsql security definer set search_path='' as $$
declare token uuid:=gen_random_uuid();
begin
  insert into public.ebay_order_time_checks as c(order_number,ticket,ticket_until,next_check)
  select o.order_number,token,now()+interval '2 minutes',now()+interval '30 minutes'
  from public.ebay_orders o
  left join public.ebay_order_time_checks prior on prior.order_number=o.order_number
  where o.status in ('pending','partially_fulfilled')
    and o.order_number ~ '^[0-9]{2}-[0-9]{5}-[0-9]{5}$'
    and o.paid_on_date between now()-interval '90 days' and now()
    and o.raw_payload->>'orderPaymentStatus'='PAID'
    and prior.checked_at is null and (prior.next_check is null or prior.next_check<=now())
    and exists(select from public.ebay_order_lines l where l.order_id=o.id and l.line_status in ('pending','partially_fulfilled'))
  order by prior.next_check nulls first,o.paid_on_date desc,o.order_number limit 20
  on conflict(order_number) do update set ticket=excluded.ticket,ticket_until=excluded.ticket_until,next_check=excluded.next_check
    where c.checked_at is null and c.next_check<=now();
  if not found then return; end if;
  perform net.http_post(url:='https://byhytmarmigalvawkedi.supabase.co/functions/v1/ebay-pending-payment',
    headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('saleTimeTicket',token),timeout_milliseconds:=60000);
end$$;

create function public.claim_ebay_sale_times(_ticket uuid) returns setof text
language sql security definer set search_path='' as $$
  update public.ebay_order_time_checks set ticket=null,ticket_until=null
    where ticket=_ticket and ticket_until>now() and checked_at is null returning order_number;
$$;

-- Only the existing authorized queue calls this helper. Preserve paid_on_date
-- and any earlier known sale. Never infer a payment from an import or refresh.
create function public.ebay_queue_sale_time(o public.ebay_orders,l public.ebay_order_lines)
returns timestamptz language plpgsql stable set search_path='' as $$
declare sold timestamptz; original timestamptz;
begin
  if o.id is distinct from l.order_id or o.paid_on_date is null or o.sale_date is null
    or o.raw_payload->>'orderPaymentStatus' is distinct from 'PAID'
    or o.sale_date < o.paid_on_date-interval '1 minute'
    or o.raw_payload#>>'{date_precision,sale_date}'='day' then return o.sale_date; end if;

  -- The same listing can be sold repeatedly. Require the final order number,
  -- a unique line and the same quantity before using a transaction time.
  select (c.sales->l.item_number->>'sold')::timestamptz into sold
    from public.ebay_order_time_checks c
    where c.order_number=o.order_number and c.checked_at is not null
      and c.sales->l.item_number->>'quantity'=l.quantity::text
      and abs(extract(epoch from c.paid_at-o.paid_on_date))<=60
      and not exists(select from public.ebay_order_lines other where other.order_id=o.id
        and other.id<>l.id and other.item_number=l.item_number);
  if sold is not null and sold<=o.paid_on_date-interval '1 minute' then
    return least(sold,o.sale_date);
  end if;

  -- An item observed while unpaid can already have a verified checkout link.
  select p.sold_at into original from public.ebay_payment_review_items p
    where p.paid_line_id=l.id and p.paid_order=o.order_number and p.item_number=l.item_number
      and p.quantity=l.quantity and p.sold_at<=o.paid_on_date;
  if original is not null then return least(original,sold,o.sale_date); end if;

  -- Seller Hub gives minute precision for the original purchase. Only use
  -- an earlier minute with a verified single listing, buyer and paid order.
  select h.purchased into original from public.ebay_health_orders h
    where h.id=o.order_number and h.paid and lower(h.buyer)=lower(o.buyer_username)
      and h.purchased<date_trunc('minute',least(sold,o.sale_date,o.paid_on_date))
      and jsonb_array_length(h.items)=1 and h.items#>>'{0,id}'=l.item_number
      and not exists(select from public.ebay_order_lines other where other.order_id=o.id and other.id<>l.id);
  return least(original,sold,o.sale_date);
end$$;

revoke all on function public.dispatch_ebay_sale_times(),public.claim_ebay_sale_times(uuid),
 public.ebay_queue_sale_time(public.ebay_orders,public.ebay_order_lines) from public,anon,authenticated;
grant execute on function public.claim_ebay_sale_times(uuid) to service_role;

-- Retain the queue's permission checks, fields, pagination and delivery evidence.
do $$declare
  src text:=pg_get_functiondef('public.list_pending_ebay_order_queue_v2(text,boolean,integer,integer)'::regprocedure);
  marker text:='o.sale_date,';
begin
  if array_length(string_to_array(src,marker),1)<>2 then raise exception 'Unexpected eBay queue sale column';end if;
  execute replace(src,marker,'public.ebay_queue_sale_time(o,l::public.ebay_order_lines),');
end$$;
select cron.schedule('invsto-ebay-sale-times','*/2 * * * *','select public.dispatch_ebay_sale_times();');
notify pgrst,'reload schema';
commit;
