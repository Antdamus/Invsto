begin;
set local lock_timeout='5s';

-- One eBay line, one paid amount, any number of physical source rows. The
-- private ledger also keeps the pre-checkout reference for a partial line.
create table public.pending_checkout_pieces (
  stock_transaction_id uuid primary key,
  order_line_id uuid not null references public.ebay_order_lines(id),
  request_id uuid not null,
  sale_item_id uuid not null,
  item_id uuid not null,
  stock_location_row_id uuid not null,
  location_id uuid not null,
  batch_id uuid,
  quantity integer not null check(quantity>0),
  previous_fulfilled_quantity integer not null,
  previous_transaction_id uuid,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  reversed_at timestamptz
);
create unique index pending_checkout_active_piece on public.pending_checkout_pieces(order_line_id,stock_location_row_id)
  where reversed_at is null;
alter table public.pending_checkout_pieces enable row level security;
revoke all on public.pending_checkout_pieces from public,anon,authenticated,service_role;

-- Run only from the locked, idempotent bundle function below. Keep the entire
-- purchase amount on one sale item. Other pieces have no separate sale amount.
create function public.pack_pending_checkout_pieces(
  _entry jsonb, _request uuid, _store uuid, _note text, _seller uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  l public.ebay_order_lines;
  o public.ebay_orders;
  a public.pending_inventory_attachments;
  s public.item_stock_locations;
  i public.item_types;
  p record;
  units integer := (_entry->>'quantity')::integer;
  piece_count integer;
  available bigint;
  mail text;
  line_total numeric;
  payout numeric;
  fee numeric;
  fee_pct numeric;
  sale uuid;
  sale_item uuid;
  tx uuid;
  first_tx uuid;
  first_source uuid;
  first_location uuid;
  first_item uuid;
  first_sale_item uuid;
  amount numeric;
  snapshot jsonb := '[]';
  pieces jsonb := _entry->'pieces';
begin
  select * into strict l from public.ebay_order_lines where id=(_entry->>'order_line_id')::uuid for update;
  select * into strict o from public.ebay_orders where id=l.order_id for update;
  if l.line_status not in ('pending','partially_fulfilled') or o.status in ('cancelled','archived','fulfilled')
     or units is null or units<1 or units is distinct from l.quantity-l.fulfilled_quantity
     or l.fulfilled_quantity is distinct from (_entry->>'expected_fulfilled_quantity')::integer then
    raise exception 'The order changed. Refresh and review the whole remaining line.' using errcode='22023';
  end if;
  if exists(select 1 from public.shared_inventory_bag_links where order_line_id=l.id) then
    raise exception 'This order has a linked bag. Use Manage bag inventory to pack all its pieces.' using errcode='22023';
  end if;
  if jsonb_typeof(pieces) is distinct from 'array' or jsonb_array_length(pieces) not between 1 and 100
     or coalesce(_entry->>'quantity','') !~ '^[1-9][0-9]{0,5}$'
     or exists(select 1 from jsonb_array_elements(pieces) x where coalesce(x->>'quantity','') !~ '^[1-9][0-9]{0,5}$'
       or x->>'item_id' is null or x->>'location_id' is null or not (x ? 'batch_id'))
     or (select count(distinct (x->>'stock_location_row_id')::uuid) from jsonb_array_elements(pieces) x)<>jsonb_array_length(pieces) then
    raise exception 'Use one positive whole quantity per inventory source.' using errcode='22023';
  end if;
  select sum((x->>'quantity')::int) into piece_count from jsonb_array_elements(pieces) x;
  if piece_count<units then raise exception 'Scan at least one piece for every remaining eBay unit.' using errcode='22023'; end if;
  select * into a from public.pending_inventory_attachments where order_line_id=l.id and status='reserved' for update;
  if found and (a.checkout_store_id<>_store or not exists(
    select 1 from jsonb_to_recordset(pieces) x(item_id uuid,stock_location_row_id uuid,quantity int)
    where x.item_id=a.item_id and x.stock_location_row_id=a.stock_location_row_id and x.quantity>=a.quantity-a.consumed_quantity
  )) then raise exception 'Scan the reserved item and quantity from the saved location first.' using errcode='22023'; end if;

  if _seller is not null then perform public.assign_seller_to_ebay_order_line(l.id,_seller,null,null); end if;
  select email into mail from auth.users where id=auth.uid();
  line_total:=round(coalesce((_entry->>'sold_price')::numeric,l.sold_for,l.total_price/l.quantity,0)*units,2);
  if line_total<0 or line_total='NaN'::numeric then raise exception 'Check the sale amount.' using errcode='22023'; end if;
  -- The same line-level figures as direct checkout. Prorate a partial remainder
  -- by eBay quantity only, never by the number of scans.
  payout:=round(coalesce(
    l.net_payout*units/l.quantity,
    case when l.total_price>0 and o.total_price>0 then
      greatest(l.total_price-(coalesce(o.ebay_collected_tax,0)+coalesce(o.ebay_collected_charges,0)+coalesce(o.seller_collected_tax,0))*l.total_price/o.total_price,0)*units/l.quantity
    when l.total_price>0 then l.total_price*units/l.quantity
    when o.net_payout>0 and o.total_price>0 then o.net_payout*line_total/o.total_price end,
    line_total),2);
  fee:=greatest(line_total-payout,0);
  fee_pct:=case when line_total>0 then round(100*fee/line_total,4) else 0 end;
  select id into sale from public.sales where platform='ebay' and external_sales_id=o.order_number order by created_at desc limit 1;
  if sale is null then
    insert into public.sales(external_sales_id,user_id,email,platform,subtotal,credits_applied,total_discount,final_amount,
      platform_fee_amount,platform_fee_percent,profit_amount,flagged,verified_method,verified_at,created_at)
    values(o.order_number,auth.uid(),mail,'ebay',coalesce(nullif(o.total_price,0),line_total),0,0,
      coalesce(nullif(o.total_price,0),line_total),fee,fee_pct,payout,false,'authenticated_session',now(),now()) returning id into sale;
  end if;

  -- The reserved source, or otherwise the first scan, is the legacy primary.
  -- All source rows have already been locked in stable ID order by the caller.
  for p in select x.* from jsonb_array_elements(pieces) with ordinality y(piece,position_in_line)
    cross join lateral jsonb_to_record(y.piece) x(item_id uuid,stock_location_row_id uuid,quantity int,location_id uuid,batch_id uuid)
    order by (x.stock_location_row_id=a.stock_location_row_id) desc, y.position_in_line
  loop
    select * into s from public.item_stock_locations where id=p.stock_location_row_id and item_id=p.item_id
      and location_id=p.location_id and batch_id is not distinct from p.batch_id for update;
    if not found then raise exception 'A scanned source changed. Scan it again.' using errcode='22023'; end if;
    perform 1 from public.locations where id=s.location_id for share;
    perform 1 from public.locations where id=(select parent_location_id from public.locations where id=s.location_id) for share;
    select * into strict i from public.item_types where id=p.item_id for share;
    select (x->>'quantity')::integer into available from jsonb_array_elements(public.get_pending_checkout_stock(i.id,l.id,_store)) x
      where (x->>'id')::uuid=s.id;
    if available is null or available<p.quantity then
      raise exception 'Insufficient available stock for % at this source. Check the store and reservations.',i.title using errcode='22023';
    end if;
    update public.item_stock_locations set quantity=quantity-p.quantity,last_updated=now(),locked_by=null,locked_at=null
      where id=s.id returning * into s;
    amount:=case when first_tx is null then line_total else 0 end;
    insert into public.sale_items(sale_id,item_id,title,quantity,sale_price,discount_percent,discount_amount,final_price,
      remaining_stock_qty,location_id,photo_path)
    values(sale,i.id,i.title,p.quantity,round(amount/p.quantity,2),0,0,amount,s.quantity,s.location_id,coalesce(i.photos[1],'')) returning id into sale_item;
    insert into public.sale_item_categories(sale_item_id,category) select sale_item,unnest(i.categories);
    insert into public.stock_transactions(item_id,location_id,quantity,action_type,confirmed_at,user_id,email,notes,method,timestamp,
      source_stock_location_row_id,stock_condition,metadata)
    values(i.id,s.location_id,-p.quantity,'checkout',now(),auth.uid(),mail,concat_ws(' - ','eBay order '||o.order_number||' · multiple items',_note),
      'ebay_pending_order',now(),s.id,'good',jsonb_build_object('order_line_id',l.id,'pending_checkout_request_id',_request,
      'checkout_store_id',_store,'batch_id',s.batch_id,'sale_item_id',sale_item,'multiple_items',true)) returning id into tx;
    insert into public.pending_checkout_pieces(stock_transaction_id,order_line_id,request_id,sale_item_id,item_id,stock_location_row_id,
      location_id,batch_id,quantity,previous_fulfilled_quantity,previous_transaction_id)
      values(tx,l.id,_request,sale_item,i.id,s.id,s.location_id,s.batch_id,p.quantity,l.fulfilled_quantity,l.stock_transaction_id);
    snapshot:=snapshot||jsonb_build_array(jsonb_build_object('ebay_order_number',o.order_number,'ebay_item_number',l.item_number,
      'ebay_transaction_id',l.transaction_id,'ebay_buyer_username',o.buyer_username,'order_line_id',l.id,'item_id',i.id,
      'title',i.title,'barcode',i.barcode,'quantity',p.quantity,'sale_price',round(amount/p.quantity,2),'line_total',amount,
      'net_payout',case when first_tx is null then payout else 0 end,'source_stock_row_id',s.id,'location_id',s.location_id,
      'batch_id',s.batch_id,'sale_item_id',sale_item,'stock_transaction_id',tx));
    if first_tx is null then
      first_tx:=tx; first_source:=s.id; first_item:=i.id; first_location:=s.location_id; first_sale_item:=sale_item;
    end if;
  end loop;

  insert into public.sales_audit(external_sales_id,subtotal,credits_applied,owes_after_credit,per_item_discount,general_discount,
    effective_discount_pct,owes_store,platform_fee_amount,platform_fee_percent,profit_amount,platform,cart_snapshot,flagged,notes,
    verified_method,verified_at,created_at,email,user_id,credits_breakdown)
  values(o.order_number,line_total,0,line_total,0,0,0,line_total,fee,fee_pct,payout,'ebay',snapshot,false,
    coalesce(_note,'Multiple pieces on one eBay line'),'authenticated_session',now(),now(),mail,auth.uid(),'[]'::jsonb);

  -- Consume a verified attachment before the legacy single-source trigger runs.
  -- It is already part of this ledger and must not remove inventory again.
  if a.order_line_id is not null then
    update public.pending_inventory_attachments set status='consumed',consumed_quantity=quantity,revision=revision+1,updated_at=now()
      where order_line_id=l.id;
    insert into public.pending_inventory_attachment_events(order_line_id,action,snapshot,stock_transaction_id,created_by)
      values(l.id,'consumed',to_jsonb(a)||jsonb_build_object('consumed_now',a.quantity-a.consumed_quantity),first_tx,auth.uid());
  end if;
  update public.ebay_order_line_reservations set status='fulfilled',raw_payload=raw_payload||jsonb_build_object('checkout_request_id',_request)
    where order_line_id=l.id and status='reserved';
  -- All the usual payment, fulfillment, shipping-label and packaging gates run here.
  update public.ebay_order_lines set fulfilled_quantity=l.quantity,line_status='fulfilled',internal_item_id=first_item,
    stock_location_row_id=first_source,location_id=first_location,fulfilled_by=auth.uid(),fulfilled_by_email=mail,fulfilled_at=now(),
    sale_id=sale,sale_item_id=first_sale_item,stock_transaction_id=first_tx,notes=_note,updated_at=now() where id=l.id;
  update public.ebay_orders set status=case when exists(select 1 from public.ebay_order_lines
    where order_id=o.id and line_status not in ('fulfilled','cancelled','skipped')) then 'partially_fulfilled' else 'fulfilled' end,
    updated_at=now() where id=o.id;
  return jsonb_build_object('order_line_id',l.id,'order_id',o.id,'mode','pieces','quantity',units,'removed_units',piece_count,
    'sale_id',sale,'pieces',(select jsonb_agg(x-array['sale_price','line_total','net_payout','ebay_buyer_username']) from jsonb_array_elements(snapshot) x));
end $$;
revoke all on function public.pack_pending_checkout_pieces(jsonb,uuid,uuid,text,uuid) from public,anon,authenticated,service_role;

-- A separate entry point prevents older servers from accepting just one scan.
-- Mixed bundles use the original RPC for the other lines in this transaction.
create function public.fulfill_pending_checkout_pieces(
  _request_id uuid,_checkout_store_id uuid,_lines jsonb,_notes text default null,_seller_employee_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  prior public.pending_checkout_receipts;
  input jsonb;
  ordinary jsonb;
  entry jsonb;
  v_response jsonb;
  packed jsonb:='[]';
  note text:=nullif(btrim(_notes),'');
begin
  if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then
    raise exception 'Inventory access required' using errcode='42501';
  end if;
  if _request_id is null or _checkout_store_id is null or length(note)>2000
    or jsonb_typeof(_lines) is distinct from 'array' or jsonb_array_length(_lines) not between 1 and 100
    or not exists(select 1 from jsonb_array_elements(_lines) e where e->>'mode'='pieces')
    or exists(select 1 from jsonb_array_elements(_lines) e where (e ? 'pieces') is distinct from (e->>'mode'='pieces'))
    or (select count(distinct (e->>'order_line_id')::uuid) from jsonb_array_elements(_lines) e)<>jsonb_array_length(_lines) then
    raise exception 'Use one entry per eBay line and include its scanned pieces.' using errcode='22023';
  end if;
  select jsonb_agg(e order by e->>'order_line_id'),jsonb_agg(e order by e->>'order_line_id') filter(where e->>'mode'<>'pieces')
    into _lines,ordinary from jsonb_array_elements(_lines) e;
  input:=jsonb_build_object('store_id',_checkout_store_id,'lines',_lines,'notes',note,'seller_id',_seller_employee_id,'version','pieces-1');
  perform public.lock_shared_inventory();
  perform pg_advisory_xact_lock(hashtextextended('pending-checkout:'||auth.uid()::text||_request_id::text,0));
  select * into prior from public.pending_checkout_receipts where user_id=auth.uid() and request_id=_request_id;
  if found then
    if prior.payload is distinct from input then raise exception 'This checkout request already saved different items' using errcode='22023';end if;
    return prior.result;
  end if;

  lock table public.ebay_order_line_reservations,public.live_sale_lot_items in share row exclusive mode;
  perform 1 from public.store_locations where id=_checkout_store_id and active is true for share;
  if not found then raise exception 'Choose an active checkout store' using errcode='22023'; end if;
  perform 1 from public.ebay_order_lines where id in(select (e->>'order_line_id')::uuid from jsonb_array_elements(_lines) e) order by id for update;
  perform 1 from public.ebay_orders where id in(select l.order_id from public.ebay_order_lines l
    where l.id in(select (e->>'order_line_id')::uuid from jsonb_array_elements(_lines) e)) order by id for update;
  perform 1 from public.item_stock_locations where id in(
    select (p->>'stock_location_row_id')::uuid from jsonb_array_elements(_lines) e,
      lateral jsonb_array_elements(coalesce(e->'pieces',jsonb_build_array(e))) p
  ) order by id for update;
  for entry in select * from jsonb_array_elements(_lines) e where e->>'mode'='pieces' loop
    packed:=packed||jsonb_build_array(public.pack_pending_checkout_pieces(entry,_request_id,_checkout_store_id,note,_seller_employee_id));
  end loop;
  if ordinary is not null then
    v_response:=public.fulfill_pending_checkout_bundle(_request_id,_checkout_store_id,ordinary,note,_seller_employee_id);
    packed:=packed||(v_response->'lines');
  end if;
  v_response:=jsonb_build_object('request_id',_request_id,'lines',packed,'saved_at',now());
  if ordinary is not null then
    update public.pending_checkout_receipts set payload=input,result=v_response
      where user_id=auth.uid() and request_id=_request_id;
  else
    insert into public.pending_checkout_receipts(user_id,request_id,payload,result) values(auth.uid(),_request_id,input,v_response);
  end if;
  update public.metadata set inventory_version=gen_random_uuid()::text,updated_at=now(),
    changed_item_ids=array(select distinct p->>'item_id' from jsonb_array_elements(_lines) e,
      lateral jsonb_array_elements(coalesce(e->'pieces',jsonb_build_array(e))) p where p->>'item_id' is not null)
    where id='inventory';
  return v_response;
end $$;
revoke all on function public.fulfill_pending_checkout_pieces(uuid,uuid,jsonb,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.fulfill_pending_checkout_pieces(uuid,uuid,jsonb,text,uuid) to authenticated;

-- The line's current stock row can be the next reservation after a partial
-- checkout. Only the actual withdrawal is evidence for the earlier source.
create function public.restore_pending_checkout_pieces(_line uuid,_note text,_mail text)
returns integer language plpgsql security definer set search_path='' as $$
declare p record; restored integer:=0; prior_tx uuid; prior_qty int;
begin
  if not coalesce(public.can_revert_order_fulfillment(),false) then raise exception 'Manager access required' using errcode='42501';end if;
  select previous_fulfilled_quantity,previous_transaction_id into prior_qty,prior_tx
    from public.pending_checkout_pieces where order_line_id=_line and reversed_at is null limit 1;
  if prior_qty>0 and prior_tx is not null and not exists(
    select 1 from public.stock_transactions t where t.id=prior_tx and t.action_type='checkout'
      and t.quantity=-prior_qty and t.metadata->>'order_line_id'=_line::text and t.source_stock_location_row_id is not null
      and not exists(select 1 from public.stock_transactions r where r.source_transaction_id=t.id and r.action_type='correction')
  ) then raise exception 'Review earlier partial stock withdrawals before reversing this line.' using errcode='22023'; end if;
  for p in
    select stock_transaction_id,item_id,location_id,stock_location_row_id,batch_id,quantity,request_id
      from public.pending_checkout_pieces where order_line_id=_line and reversed_at is null
    union all
    select id,item_id,location_id,source_stock_location_row_id,(metadata->>'batch_id')::uuid,-quantity,
      (metadata->>'pending_checkout_request_id')::uuid from public.stock_transactions where prior_qty>0 and id=prior_tx
    order by stock_location_row_id
  loop
    update public.item_stock_locations set quantity=quantity+p.quantity,last_updated=now(),locked_by=null,locked_at=null
      where id=p.stock_location_row_id and item_id=p.item_id and location_id=p.location_id
      and batch_id is not distinct from p.batch_id and condition_status='good';
    if not found then raise exception 'A packed source changed. Review the original stock location before reversing.' using errcode='22023'; end if;
    insert into public.stock_transactions(item_id,location_id,quantity,action_type,confirmed_at,user_id,email,notes,method,timestamp,
      source_stock_location_row_id,source_transaction_id,stock_condition,metadata)
    values(p.item_id,p.location_id,p.quantity,'correction',now(),auth.uid(),_mail,'Reverted eBay receipt · '||_note,'admin_ebay_order_revert',
      now(),p.stock_location_row_id,p.stock_transaction_id,'good',jsonb_build_object('order_line_id',_line,'batch_id',p.batch_id,'request_id',p.request_id));
    update public.pending_checkout_pieces set reversed_at=now() where stock_transaction_id=p.stock_transaction_id;
    restored:=restored+p.quantity;
  end loop;
  update public.metadata set inventory_version=gen_random_uuid()::text,changed_item_ids=null,updated_at=now() where id='inventory';
  return restored;
end $$;
revoke all on function public.restore_pending_checkout_pieces(uuid,text,text) from public,anon,authenticated,service_role;

do $migration$
declare
  definition text:=pg_get_functiondef('public.admin_revert_ebay_order_lines_audited(uuid[],text,text)'::regprocedure);
  anchor text:='if v_live_units = 0 and v_qty > 0 and v_line.internal_item_id is not null and v_line.location_id is not null then';
begin
  if strpos(definition,anchor)=0 or strpos(definition,'public.can_revert_order_fulfillment()')=0 then
    raise exception 'Unrecognized manager reversal. Review the deployed version before applying this migration.';
  end if;
  execute replace(definition,anchor,$hook$
    if exists(select 1 from public.pending_checkout_pieces where order_line_id=v_line.id and reversed_at is null) then
      v_restored_units:=v_restored_units+public.restore_pending_checkout_pieces(v_line.id,v_note,v_signed_email);
      v_qty:=0;
    end if;
    $hook$||anchor);
end $migration$;
notify pgrst, 'reload schema';
commit;
