begin;
set local lock_timeout='5s';

-- An eBay payment dispute can identify an order without a physical return
-- or a row in ebay_return_items. Include other purchases by this exact buyer,
-- but keep their order numbers distinct from the order being packed.
create function public.pending_open_disputes(_buyer text,_number text)
returns jsonb language sql stable set search_path='' as $$
  with candidates as materialized (
    select c.id, c.order_number, c.source_lane, c.ebay_due_at,
      case when (c.source_lane='payment_dispute' and c.raw_payload#>>'{ebayDetail,paymentDisputeId}'=c.ebay_return_id)
             or (c.source_lane='case' and c.raw_payload#>>'{ebayDetail,caseId}'=c.ebay_return_id)
        then c.raw_payload->'ebayDetail' end detail,
      public.customer_issue_dispute_state(jsonb_build_object('issue_kind','dispute',
        'source_lane',c.source_lane,'ebay_status',c.ebay_status)) as state
    from public.ebay_return_cases c
    where (c.order_number=nullif(_number,'') or lower(btrim(c.buyer_username))=nullif(lower(btrim(_buyer)),''))
      and (c.issue_kind='dispute' or c.source_lane in ('case','payment_dispute'))
      and c.status not in ('closed','cancelled','canceled','resolved')
      and c.closed_at is null and c.raw_payload->>'ebayClosedOnEbay' is distinct from 'true'
      and coalesce(nullif(upper(btrim(c.ebay_status)),''),'UNKNOWN')<>'UNKNOWN'
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',d.id, 'order',d.order_number, 'payment',d.source_lane='payment_dispute',
    'action',d.state='response_needed', 'due',case when d.state='response_needed' then d.ebay_due_at end,
    'canView',public.can_access_post_order_issues(),
    'lines',(select array_agg(distinct l.id) from public.ebay_orders o
      join public.ebay_order_lines l on l.order_id=o.id
      where o.order_number=d.order_number and (
        exists(select from public.ebay_return_items i where i.return_case_id=d.id and i.order_line_id=l.id)
        or (d.detail->>'orderId'=o.order_number and exists(select from jsonb_array_elements(
          case when jsonb_typeof(d.detail->'lineItems')='array' then d.detail->'lineItems' else '[]'::jsonb end) it
          where it->>'lineItemId'=l.transaction_id)))),
    'items',(select array_agg(distinct item order by item) from (
      select i.item_number as item from public.ebay_return_items i where i.return_case_id=d.id
      union all
      select coalesce(it->>'legacyItemId',it->>'itemId') from jsonb_array_elements(
        case when jsonb_typeof(d.detail->'lineItems')='array' then d.detail->'lineItems' else '[]'::jsonb end) it
      union all
      select d.detail#>>'{item,itemId}'
    ) ids where item ~ '^[0-9]{6,20}$')
  )) order by (d.state='response_needed') desc,d.ebay_due_at,d.id),'[]'::jsonb)
  from candidates d where d.state not like 'closed%';
$$;
revoke all on function public.pending_open_disputes(text,text) from public,anon,authenticated;

-- Both callers already require inventory access. Keep ordinary requests in
-- the existing badge and use only eBay's dispute category for urgent alerts.
do $$declare
  q text:=pg_get_functiondef('public.list_pending_ebay_order_queue_v2(text,boolean,integer,integer)'::regprocedure);
  p text:=pg_get_functiondef('public.payment_reviews(text[])'::regprocedure);
  payload text:='coalesce(o.raw_payload, ''{}''::jsonb)';
  active text:='and c.status not in (''closed'', ''cancelled'')';
  category text:='rc.issue_text ~ ''(dispute|escalat|case)''';
  event_key text:='''event_id'',(select min(a.event_id)';
begin
  if array_length(string_to_array(q,payload),1)<>2 or strpos(q,active)=0 or strpos(q,category)=0
    or strpos(p,event_key)=0 then raise exception 'Unexpected eBay pending queue or payment review definition'; end if;
  q:=replace(q,payload,payload||$part$ || jsonb_build_object('open_disputes',public.pending_open_disputes(o.buyer_username,o.order_number))$part$);
  q:=replace(q,active,active||$part$
        and c.closed_at is null and c.raw_payload->>'ebayClosedOnEbay' is distinct from 'true'
        and upper(coalesce(c.ebay_status,'')) !~ '(^|_)(CLOSED|CANCELLED|CANCELED|RESOLVED|SELLER_WON|SELLER_LOST|DISPUTE_REVERSED)($|_)'$part$);
  q:=replace(q,category,$part$(rc.issue_kind='dispute' or rc.source_lane in ('case','payment_dispute'))$part$);
  execute q;
  execute replace(p,event_key,$part$'open_disputes',public.pending_open_disputes(p.buyer,coalesce(p.paid_order,p.unpaid_order)),
     $part$||event_key);
end$$;
notify pgrst,'reload schema';
commit;
