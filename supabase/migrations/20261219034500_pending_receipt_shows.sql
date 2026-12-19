begin;
set local lock_timeout='5s';

-- Return only show IDs for the requested lines. Take sale times from the
-- server, never from a browser-supplied date or the time payment cleared.
create function public.pending_receipt_shows(_line_ids uuid[], _refs text[])
returns table (ref text, item_number text, event_id text, basis text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not coalesce(public.can_manage_inventory(),false) then
    raise exception 'Inventory staff only' using errcode='42501';
  end if;
  if coalesce(cardinality(_line_ids),0)+coalesce(cardinality(_refs),0)>1000 then raise exception 'Too many items'; end if;

  return query
  with requested as materialized (
    select l.id::text as key,l.id,l.item_number as item,l.item_title as title,o.buyer_username as buyer,
      -- Newly synced paid orders can still have checkout in sale_date.
      -- Wait for independent timing evidence before suggesting any replay.
      case when c.checked_at is not null and c.sales->l.item_number->>'quantity'=l.quantity::text
             and abs(extract(epoch from c.paid_at-o.paid_on_date))<=60
             and not exists(select from public.ebay_order_lines x where x.order_id=l.order_id
               and x.item_number=l.item_number and x.id<>l.id)
           then (c.sales->l.item_number->>'sold')::timestamptz
           when p.item_number=l.item_number and p.paid_order=o.order_number then p.sold_at
           when h.paid and jsonb_array_length(h.items)=1 and h.items#>>'{0,id}'=l.item_number
             and lower(h.buyer)=lower(o.buyer_username) then h.purchased end as sold
    from public.ebay_order_lines l join public.ebay_orders o on o.id=l.order_id
    left join public.ebay_order_time_checks c on c.order_number=o.order_number
    left join public.ebay_health_orders h on h.id=o.order_number
    left join public.ebay_payment_review_items p on p.paid_line_id=l.id
    where l.id=any(_line_ids) and l.line_status in ('pending','partially_fulfilled')
    union all
    select p.ref,p.paid_line_id,p.item_number,p.title,p.buyer,p.sold_at
    from public.ebay_payment_review_items p where p.ref=any(_refs)
  ), purchases as materialized (
    -- Seller Hub has the original purchase minute even for a late checkout.
    select distinct h.id as number,h.items#>>'{0,id}' as item,h.purchased as sold
    from requested r join public.ebay_health_orders h
      on h.purchased between r.sold-interval '61 min' and r.sold+interval '61 min'
    where h.paid and jsonb_array_length(h.items)=1
    union all
    -- Trading can already have the exact timestamp before the next Hub import.
    select c.order_number,s.key,(s.value->>'sold')::timestamptz
    from public.ebay_order_time_checks c cross join lateral jsonb_each(c.sales) s
    where c.checked_at is not null and c.paid_at >= (select min(sold) from requested)-interval '61 min'
      and exists(select from requested r where (s.value->>'sold')::timestamptz
        between r.sold-interval '61 min' and r.sold+interval '61 min')
      and not exists(select from public.ebay_health_orders h where h.id=c.order_number and h.paid
        and jsonb_array_length(h.items)=1 and h.items#>>'{0,id}'=s.key)
  ), anchors as materialized (
    -- Use only captures tied to this exact order, line, item and eBay event.
    -- Exclude suggestions opened by time so they can't reinforce each other.
    select distinct b.sold,l.item_number as item,p#>>'{metadata,eventId}' as show,
      string_to_array(replace(substring(p#>>'{metadata,videoReceiptUrl}' from '[?&]itemIds=([^&#]+)'),
        '%2C',','),',') as items
    from purchases b join public.ebay_orders o on o.order_number=b.number
    join public.ebay_order_lines l on l.order_id=o.id and l.item_number=b.item
    join public.ebay_order_tasks t on t.order_id=o.id
    join public.ebay_order_task_events e on e.task_id=t.id and e.order_id=o.id
    cross join lateral jsonb_array_elements(e.photo_attachments) p
    where p#>>'{metadata,orderLineId}'=l.id::text and p#>>'{metadata,selectedItemId}'=l.item_number
      and p#>>'{metadata,eventId}' ~ '^[a-zA-Z0-9_-]+$' and l.item_number ~ '^[0-9]{6,20}$'
      and substring(p#>>'{metadata,videoReceiptUrl}' from '^https://(?:www[.])?ebay[.]com/ebaylive/events/([A-Za-z0-9_-]+)/stream[?]')=p#>>'{metadata,eventId}'
      and substring(p#>>'{metadata,videoReceiptUrl}' from '[?&]selectedItemId=([0-9]+)(?:&|$)')=l.item_number
      and p#>>'{metadata,videoReceiptUrl}' not like '%og-time-match%'
  ), nearby as materialized (
    select r.key,a.show,a.item as source_item,r.item=any(a.items) as listed,
      extract(epoch from a.sold-r.sold) as distance
    from requested r join anchors a on a.sold between r.sold-interval '61 min' and r.sold+interval '61 min'
    where a.item<>r.item
  ), evidence as (
    select r.key,a.event_id as show from requested r join public.ebay_live_attempts a on a.listing_id=r.item
    left join public.ebay_live_connections conn on conn.event_id=a.event_id
    where a.merged_into is null and a.event_exclusion is null and (a.order_line_id=r.id or
      (a.order_line_id is null and (a.sold_at between r.sold-interval '2 minutes' and r.sold+interval '2 minutes'
        or (a.sold_at is null and lower(a.buyer)=lower(nullif(r.buyer,''))
          and r.sold between conn.stream_start_at and conn.broadcast_ended_at))))
    union
    select n.key,n.show from nearby n where n.listed
  ), candidates as (
    select n.key,n.show,
      min(abs(n.distance)) as closest,
      bool_or(n.distance<=0) and bool_or(n.distance>=0) as surrounded,
      count(distinct n.source_item) filter(where abs(n.distance)<=2700) as items
    from nearby n group by n.key,n.show
  ), suggestions as (
    select a.key,a.show from candidates a
    where (a.surrounded or (a.closest<=1500 and a.items>=2))
      and not exists(select from candidates b where b.key=a.key and b.show<>a.show
        and (b.surrounded or b.closest<=case when a.surrounded then 600 else 2100 end))
  )
  select r.key,r.item,min(e.show),'listing'::text from requested r join evidence e on e.key=r.key
    group by r.key,r.item having count(distinct e.show)=1
  union all
  select r.key,r.item,s.show,'time'::text from requested r join suggestions s on s.key=r.key
    where r.title ~* '(^[[:space:]]*#[[:space:]]*[0-9]+|as seen on (the )?screen|live auction)'
      and not exists(select from evidence e where e.key=r.key);
end$$;
revoke all on function public.pending_receipt_shows(uuid[],text[]) from public,anon;
grant execute on function public.pending_receipt_shows(uuid[],text[]) to authenticated;
notify pgrst,'reload schema';
commit;
