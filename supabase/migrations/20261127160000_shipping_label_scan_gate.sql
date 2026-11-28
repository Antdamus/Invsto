-- A physical label check belongs to one packing attempt, not to a buyer forever.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';

create table public.shipping_label_scan_sessions (
 id uuid primary key default gen_random_uuid(), platform text not null check(platform in('ebay','tiktok','whatnot')),
 owner_id uuid not null references auth.users(id), phone_id uuid references auth.users(id),
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '15 minutes',
 closed_at timestamptz
);
create table public.shipping_label_scan_checks (
 session_id uuid not null references public.shipping_label_scan_sessions(id), line_id text not null,
 context jsonb not null, scanned_code text, matched_tracking text, match_kind text,
 scanned_by uuid references auth.users(id), scanned_at timestamptz, consumed_at timestamptz,
 completed_quantity integer, primary key(session_id,line_id)
);
create index shipping_label_scan_line on public.shipping_label_scan_checks(line_id,session_id) where consumed_at is null;
create table public.shipping_label_scan_attempts (
 id bigint generated always as identity primary key, session_id uuid not null references public.shipping_label_scan_sessions(id),
 actor uuid not null references auth.users(id), scanned_code text not null, outcome text not null, created_at timestamptz not null default now()
);
alter table public.shipping_label_scan_sessions enable row level security;
alter table public.shipping_label_scan_checks enable row level security;
alter table public.shipping_label_scan_attempts enable row level security;
revoke all on public.shipping_label_scan_sessions,public.shipping_label_scan_checks,public.shipping_label_scan_attempts from public,anon,authenticated;

create function public.shipping_scan_clean(_code text) returns text language sql immutable as $$
 select pg_catalog.upper(pg_catalog.regexp_replace(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(_code,'')),'^\][A-Za-z0-9]{2}','',''), '[[:space:]\x1d-]','','g'));
$$;
create function public.shipping_scan_tracking(_code text) returns text language plpgsql immutable set search_path='' as $$
declare c text; routed text;
begin
 if _code ~ '^[A-Z0-9]{10,40}$' then c:=_code;else c:=public.shipping_scan_clean(_code);end if;
 if c !~ '^[A-Z0-9]{10,40}$' then return null;end if;
 if left(c,3)<>'420' then return c;end if;
 routed:=substring(c from '^420(?:[0-9]{5}|[0-9]{9})(9[0-9]{19,21})$');
 return coalesce(routed,c);
end$$;

-- Bulk PDFs contain several buyers. Never flatten another row's tracking into this order.
create function public.shipping_label_metadata_codes(_meta jsonb,_order_number text) returns text[]
language plpgsql immutable set search_path='' as $$
declare rows jsonb; r jsonb; result text[]:='{}'; vals text[]; code text;
begin
 if jsonb_typeof(_meta->'labelRows')='array' and jsonb_array_length(_meta->'labelRows')>0 then
  select coalesce(jsonb_agg(value),'[]') into rows from jsonb_array_elements(_meta->'labelRows')
   where value->>'orderNumber'=_order_number or value->>'orderId'=_order_number
    or coalesce(value->'orderNumbers','[]') ? _order_number or coalesce(value->'orderIds','[]') ? _order_number;
 else rows:=jsonb_build_array(coalesce(_meta,'{}'));end if;
 for r in select value from jsonb_array_elements(rows) loop
  vals:=array[r->>'trackingNumber',r->>'shippingBarcodeNumber'];
  if jsonb_typeof(r->'trackingNumbers')='array' then vals:=vals||array(select jsonb_array_elements_text(r->'trackingNumbers'));end if;
  if jsonb_typeof(r->'shippingBarcodeNumbers')='array' then vals:=vals||array(select jsonb_array_elements_text(r->'shippingBarcodeNumbers'));end if;
  foreach code in array vals loop
   code:=public.shipping_scan_tracking(code);
   if code is not null and not code=any(result) then result:=array_append(result,code);end if;
  end loop;
 end loop;
 return array(select unnest(result) order by 1);
end$$;

-- Only current primary labels and extra labels since the last replacement qualify.
create view public.shipping_label_scan_sources as
 with ebay_labels as (
  select o.id order_id,o.order_number,o.buyer_username,o.label_file_path path,o.label_metadata meta
   from public.ebay_orders o where nullif(o.label_file_path,'') is not null
  union all
  select o.id,o.order_number,o.buyer_username,e.label_file_path,e.label_metadata
   from public.ebay_orders o join public.ebay_order_label_events e on o.id=any(e.order_ids)
   where e.action='extra_label' and nullif(o.label_file_path,'') is not null and nullif(e.label_file_path,'') is not null
    and e.created_at>=coalesce((select max(r.created_at) from public.ebay_order_label_events r where o.id=any(r.order_ids) and r.action='replaced'),'-infinity'::timestamptz)
 ), ebay as (
  select distinct 'ebay'::text platform,l.id::text line_id,o.order_number,
   coalesce(nullif(lower(o.buyer_username),''),o.order_id::text) buyer,code tracking,o.path label_ref
   from ebay_labels o join public.ebay_order_lines l on l.order_id=o.order_id
   cross join lateral unnest(public.shipping_label_metadata_codes(o.meta,o.order_number)) code
 ), tiktok as (
  select distinct 'tiktok'::text platform,l.id::text line_id,o.order_number,
   coalesce(nullif(lower(o.buyer_username),''),o.id::text) buyer,public.shipping_scan_tracking(l.tracking_number) tracking,d.path label_ref
   from public.tiktok_order_lines l join public.tiktok_orders o on o.id=l.order_id
   join public.tiktok_order_documents d on d.order_id=o.id and d.kind='label'
   where public.shipping_scan_tracking(l.tracking_number) is not null
    and exists(select 1 from regexp_split_to_table(coalesce(d.tracking_number,''),'[,;]') code
     where public.shipping_scan_tracking(code)=public.shipping_scan_tracking(l.tracking_number))
 ), whatnot_labels as materialized (
  -- Check only the lines actually named by a saved PDF. Building and searching
  -- a PDF snapshot against every historical line makes the initial lookup slow.
  select distinct f.path,l.id from public.whatnot_order_files f
   cross join lateral unnest(f.line_ids) ids(id)
   join public.whatnot_order_lines l on l.id=ids.id
   where f.kind='label' and f.snapshot @> jsonb_build_array(jsonb_build_object('id',l.id,'quantity',l.quantity,'tracking_number',l.tracking_number))
 ), whatnot as (
  select distinct 'whatnot'::text platform,l.id line_id,o.id order_number,
   coalesce(nullif(o.buyer_id,''),nullif(lower(o.username),''),o.id) buyer,
   public.shipping_scan_tracking(code) tracking,
   coalesce(f.path,'shipment:'||l.shipment_id) label_ref
   from public.whatnot_order_lines l join public.whatnot_orders o on o.id=l.order_id
   left join whatnot_labels f on f.id=l.id
   cross join lateral unnest(array[l.tracking_number,l.last_mile_tracking]) code
   where public.shipping_scan_tracking(code) is not null and (f.path is not null or
    (l.shipment_id is not null and l.replacement_shipment_id is null and l.shipment_status in('label_generated','dropped_off','in_transit','delivered')))
 ) select * from ebay union all select * from tiktok union all select * from whatnot;
revoke all on public.shipping_label_scan_sources from public,anon,authenticated;

-- Keep normalized label lookup separate from the much larger order history.
-- Source edits update this index in the same transaction; phone polling and
-- barcode checks never rebuild every marketplace's shipping metadata.
create table public.shipping_label_scan_index (
 platform text not null,line_id text not null,order_number text not null,buyer text not null,tracking text not null,label_ref text not null,
 primary key(platform,line_id,tracking,label_ref)
);
create index shipping_label_scan_index_order on public.shipping_label_scan_index(platform,order_number);
create index shipping_label_scan_index_tracking on public.shipping_label_scan_index(tracking);
alter table public.shipping_label_scan_index enable row level security;
revoke all on public.shipping_label_scan_index from public,anon,authenticated;

create function public.refresh_shipping_label_scan_index(_platform text,_order_ids text[]) returns void
language plpgsql security definer set search_path='' as $$
declare nums text[];
begin
 if _platform='ebay' then select array_agg(order_number) into nums from public.ebay_orders where id=any(_order_ids::uuid[]);
 elsif _platform='tiktok' then select array_agg(order_number) into nums from public.tiktok_orders where id=any(_order_ids::uuid[]);
 elsif _platform='whatnot' then nums:=_order_ids;
 else raise exception 'Unknown marketplace';end if;
 if coalesce(cardinality(nums),0)=0 then return;end if;
 delete from public.shipping_label_scan_index where platform=_platform and order_number=any(nums);
 insert into public.shipping_label_scan_index select distinct * from public.shipping_label_scan_sources
  where platform=_platform and order_number=any(nums);
end$$;
create function public.sync_shipping_label_scan_index() returns trigger
language plpgsql security definer set search_path='' as $$
declare n jsonb:='{}';o jsonb:='{}';ids text[]:='{}';v_lines text[]:='{}';p text:=split_part(tg_table_name,'_',1);keys text[];key text;changed boolean:=false;
begin
 if tg_op<>'DELETE' then n:=to_jsonb(new);end if;
 if tg_op<>'INSERT' then o:=to_jsonb(old);end if;
 if tg_table_name in('ebay_orders','tiktok_orders','whatnot_orders') then
  keys:=array['id','order_number','buyer_username','buyer_id','username','label_file_path','label_metadata'];
  ids:=array[n->>'id',o->>'id'];
  if tg_op='DELETE' or n->>'order_number' is distinct from o->>'order_number' then
   delete from public.shipping_label_scan_index where platform=p and order_number=coalesce(o->>'order_number',o->>'id');
  end if;
 elsif tg_table_name in('ebay_order_lines','tiktok_order_lines','whatnot_order_lines') then
  keys:=array['id','order_id','quantity','tracking_number','last_mile_tracking','shipment_id','shipment_status','replacement_shipment_id'];
  ids:=array[n->>'order_id',o->>'order_id'];
  if tg_op='DELETE' or n->>'id' is distinct from o->>'id' or n->>'order_id' is distinct from o->>'order_id' then
   delete from public.shipping_label_scan_index where platform=p and line_id=o->>'id';
  end if;
 elsif tg_table_name='ebay_order_label_events' then
  keys:=array['order_ids','action','label_file_path','label_metadata','created_at'];
  select array_agg(value) into ids from jsonb_array_elements_text(coalesce(n->'order_ids','[]')||coalesce(o->'order_ids','[]'));
 elsif tg_table_name='tiktok_order_documents' then
  if coalesce(n->>'kind','')<>'label' and coalesce(o->>'kind','')<>'label' then return null;end if;
  keys:=array['order_id','kind','path','tracking_number'];ids:=array[n->>'order_id',o->>'order_id'];
 else
  if coalesce(n->>'kind','')<>'label' and coalesce(o->>'kind','')<>'label' then return null;end if;
  keys:=array['kind','path','line_ids','snapshot'];
  select array_agg(value) into v_lines from jsonb_array_elements_text(coalesce(n->'line_ids','[]')||coalesce(o->'line_ids','[]'));
  select array_agg(distinct order_id) into ids from public.whatnot_order_lines where id=any(v_lines);
 end if;
 foreach key in array keys loop if n->key is distinct from o->key then changed:=true;exit;end if;end loop;
 if changed then perform public.refresh_shipping_label_scan_index(p,array_remove(ids,null));end if;
 return null;
end$$;
create trigger shipping_label_scan_index_sync after insert or update or delete on public.ebay_orders for each row execute function public.sync_shipping_label_scan_index();
create trigger shipping_label_scan_index_sync after insert or update or delete on public.ebay_order_lines for each row execute function public.sync_shipping_label_scan_index();
create trigger shipping_label_scan_index_sync after insert or update or delete on public.ebay_order_label_events for each row execute function public.sync_shipping_label_scan_index();
create trigger shipping_label_scan_index_sync after insert or update or delete on public.tiktok_orders for each row execute function public.sync_shipping_label_scan_index();
create trigger shipping_label_scan_index_sync after insert or update or delete on public.tiktok_order_lines for each row execute function public.sync_shipping_label_scan_index();
create trigger shipping_label_scan_index_sync after insert or update or delete on public.tiktok_order_documents for each row execute function public.sync_shipping_label_scan_index();
create trigger shipping_label_scan_index_sync after insert or update or delete on public.whatnot_orders for each row execute function public.sync_shipping_label_scan_index();
create trigger shipping_label_scan_index_sync after insert or update or delete on public.whatnot_order_lines for each row execute function public.sync_shipping_label_scan_index();
create trigger shipping_label_scan_index_sync after insert or update or delete on public.whatnot_order_files for each row execute function public.sync_shipping_label_scan_index();
insert into public.shipping_label_scan_index select distinct * from public.shipping_label_scan_sources;

-- Serialize label/destination edits with the completion check, including writes
-- from another browser or an importer. No check-to-commit race is allowed.
create function public.lock_shipping_scan_orders(_platform text,_ids text[],_write boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if _platform not in('ebay','tiktok','whatnot') then raise exception 'Unknown marketplace';end if;
 execute format('select id from public.%I where id=any($1%s) order by id for %s',
  _platform||'_orders',case when _platform='whatnot' then '' else '::uuid[]' end,case when _write then 'update' else 'share' end) using _ids;
end$$;
create function public.shipping_scan_label_write_lock() returns trigger language plpgsql security definer set search_path='' as $$
declare ids text[]:='{}';v_lines text[]:='{}';p text;
begin
 if tg_table_name='ebay_order_label_events' then
  p:='ebay';
  if tg_op<>'INSERT' then ids:=ids||old.order_ids::text[];end if;
  if tg_op<>'DELETE' then ids:=ids||new.order_ids::text[];end if;
 elsif tg_table_name='tiktok_order_documents' then
  p:='tiktok';
  if tg_op<>'INSERT' and old.kind='label' then ids:=array_append(ids,old.order_id::text);end if;
  if tg_op<>'DELETE' and new.kind='label' then ids:=array_append(ids,new.order_id::text);end if;
 else
  p:='whatnot';
  if tg_op<>'INSERT' and old.kind='label' then v_lines:=v_lines||old.line_ids;end if;
  if tg_op<>'DELETE' and new.kind='label' then v_lines:=v_lines||new.line_ids;end if;
  select array_agg(distinct order_id) into ids from public.whatnot_order_lines where id=any(v_lines);
 end if;
 if coalesce(cardinality(ids),0)>0 then perform public.lock_shipping_scan_orders(p,ids,true);end if;
 if tg_op='DELETE' then return old;end if;return new;
end$$;
create trigger shipping_scan_label_lock before insert or update or delete on public.ebay_order_label_events for each row execute function public.shipping_scan_label_write_lock();
create trigger shipping_scan_label_lock before insert or update or delete on public.tiktok_order_documents for each row execute function public.shipping_scan_label_write_lock();
create trigger shipping_scan_label_lock before insert or update or delete on public.whatnot_order_files for each row execute function public.shipping_scan_label_write_lock();

create function public.shipping_scan_line_context(_platform text,_line_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare l jsonb;o jsonb;labels jsonb;buyer text; customer text;
begin
 if _platform='ebay' then
  select to_jsonb(x),to_jsonb(y) into l,o from public.ebay_order_lines x join public.ebay_orders y on y.id=x.order_id where x.id=_line_id::uuid;
 elsif _platform='tiktok' then
  select to_jsonb(x),to_jsonb(y) into l,o from public.tiktok_order_lines x join public.tiktok_orders y on y.id=x.order_id where x.id=_line_id::uuid;
 elsif _platform='whatnot' then
  select to_jsonb(x),to_jsonb(y) into l,o from public.whatnot_order_lines x join public.whatnot_orders y on y.id=x.order_id where x.id=_line_id;
 else raise exception 'Unknown marketplace';end if;
 if l is null then raise exception 'This item no longer exists. Refresh the order.';end if;
 select jsonb_agg(jsonb_build_object('tracking',tracking,'ref',label_ref) order by tracking,label_ref),min(s.buyer)
  into labels,buyer from public.shipping_label_scan_index s where s.platform=_platform and s.line_id=_line_id;
 customer:=coalesce(nullif(o->>'buyer_name',''),nullif(o->>'recipient_name',''),nullif(o->>'customer_name',''),nullif(o->>'buyer_username',''),o->>'username','Customer');
 return jsonb_build_object('line_id',_line_id,'order_id',o->>'id','order_number',coalesce(o->>'order_number',o->>'id'),
  'buyer',buyer,'customer',customer,'title',coalesce(l->>'item_title',l->>'title','Item'),
  'labels',coalesce(labels,'[]'),'quantity',l->'quantity','fulfilled_quantity',l->'fulfilled_quantity',
  'fulfilled_at',l->'fulfilled_at','line_status',coalesce(l->>'line_status',l->>'work_state'),
  'cancelled_at',l->'cancelled_at',
  'destination',coalesce(o->'shipping_address',o#>'{raw_payload,order,fulfillmentStartInstructions}',o->'recipient_address'));
end$$;

create function public.begin_shipping_label_scan(_platform text,_line_ids text[]) returns uuid
language plpgsql security definer set search_path='' as $$
declare sid uuid; ids text[]; lid text; ctx jsonb; buyer text;
begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then raise exception 'Inventory staff sign-in required' using errcode='42501';end if;
 select array_agg(distinct id order by id) into ids from unnest(_line_ids) id where id is not null;
 if coalesce(cardinality(ids),0) not between 1 and 250 then raise exception 'Select 1–250 items to verify';end if;
 -- Only one live packing check per worker, including other browser tabs.
 perform pg_advisory_xact_lock(hashtextextended('shipping-scan:'||auth.uid()::text,0));
 update public.shipping_label_scan_sessions set closed_at=now() where owner_id=auth.uid() and closed_at is null;
 insert into public.shipping_label_scan_sessions(platform,owner_id) values(_platform,auth.uid()) returning id into sid;
 foreach lid in array ids loop
  ctx:=public.shipping_scan_line_context(_platform,lid);
  if jsonb_array_length(ctx->'labels')=0 then raise exception 'Order % needs a saved shipping label with its full tracking number before scanning.',ctx->>'order_number';end if;
  if ctx->>'line_status' in('fulfilled','completed','external_history','cancelled','canceled','skipped') or (_platform='tiktok' and ctx->>'fulfilled_at' is not null) or ctx->>'cancelled_at' is not null then
   raise exception 'An item is already closed or cancelled. Refresh and select the open items.';end if;
  if buyer is not null and buyer is distinct from ctx->>'buyer' then raise exception 'Verify and close one customer’s shipment at a time.';end if;
  buyer:=ctx->>'buyer';
  insert into public.shipping_label_scan_checks(session_id,line_id,context) values(sid,lid,ctx);
 end loop;
 return sid;
end$$;

create function public.read_shipping_label_scan(_session_id uuid,_claim_phone boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.shipping_label_scan_sessions; c public.shipping_label_scan_checks; items jsonb:='[]'; valid boolean:=true; ready boolean:=true;
begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then raise exception 'Inventory staff sign-in required' using errcode='42501';end if;
 select * into s from public.shipping_label_scan_sessions where id=_session_id for update;
 if not found or s.closed_at is not null or s.expires_at<=now() then raise exception 'This label check has ended. Start a new check on the packing screen.';end if;
 if _claim_phone and s.phone_id is null then update public.shipping_label_scan_sessions set phone_id=auth.uid() where id=s.id returning * into s;end if;
 if auth.uid()<>s.owner_id and auth.uid() is distinct from s.phone_id then raise exception 'This check belongs to another worker' using errcode='42501';end if;
 for c in select * from public.shipping_label_scan_checks where session_id=s.id order by line_id loop
  if c.consumed_at is null and c.context is distinct from public.shipping_scan_line_context(s.platform,c.line_id) then valid:=false;end if;
  if c.scanned_at is null then ready:=false;end if;
  items:=items||jsonb_build_array(jsonb_build_object('line_id',c.line_id,'order_number',c.context->>'order_number','customer',c.context->>'customer',
   'title',c.context->>'title','quantity',c.context->'quantity','matched',c.scanned_at is not null,'tracking',c.matched_tracking,'match_kind',c.match_kind,'closed',c.consumed_at is not null));
 end loop;
 return jsonb_build_object('id',s.id,'platform',s.platform,'expires_at',s.expires_at,'phone_connected',s.phone_id is not null,
  'valid',valid,'ready',ready and valid,'items',items,'completed',not exists(select 1 from public.shipping_label_scan_checks where session_id=s.id and consumed_at is null));
end$$;

create function public.shipping_scan_match_rank(_scan text,_tracking text) returns integer language sql immutable as $$
 select case when _scan=_tracking then 3
  when pg_catalog.length(_scan)>pg_catalog.length(_tracking) and pg_catalog.strpos(_scan,_tracking)>0 then 2
  when pg_catalog.length(_scan)>=12 and pg_catalog.length(_scan)<pg_catalog.length(_tracking) and pg_catalog.strpos(_tracking,_scan)>0 then 1 else 0 end;
$$;

create function public.verify_shipping_label_scan(_session_id uuid,_scan text,_source text default 'scanner') returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.shipping_label_scan_sessions; state jsonb; code text:=public.shipping_scan_clean(_scan); best int;
 candidates text[]; buyers text[]; chosen text; reason text; matched integer; kind text;
begin
 state:=public.read_shipping_label_scan(_session_id,false);
 select * into s from public.shipping_label_scan_sessions where id=_session_id;
 if not (state->>'valid')::boolean then raise exception 'The items or saved label changed. Start a new check.';end if;
 if (state->>'completed')::boolean then raise exception 'This shipment is already closed';end if;
 if _source not in('scanner','camera') or length(coalesce(_scan,''))>256 or code !~ '^[A-Z0-9]{10,160}$' or code ~ '^([A-Z0-9])\1+$' then
  reason:='Scan the shipping barcode again. Partial scans need at least 12 tracking characters; short fragments cannot verify a package.';
 else
  -- A full match anywhere wins over a partial match. Ambiguity is checked across
  -- saved labels, including other buyers and history, not just the selected order.
  with matches as materialized (
   select distinct tracking,platform,buyer,public.shipping_scan_match_rank(code,tracking) rank
   from public.shipping_label_scan_index where public.shipping_scan_match_rank(code,tracking)>0
  ) select max(rank),array_agg(distinct tracking),array_agg(distinct platform||':'||buyer) into best,candidates,buyers
    from matches where rank=(select max(rank) from matches);
  if coalesce(cardinality(candidates),0)=0 then reason:='This barcode does not match a saved shipping label. Check the package and scan again.';
  elsif cardinality(candidates)<>1 or cardinality(buyers)<>1 then reason:='This partial barcode could identify more than one label or customer. Scan the full tracking barcode.';
  else
   chosen:=candidates[1];kind:=case best when 3 then 'full' when 2 then 'carrier_barcode' else 'unique_partial' end;
   update public.shipping_label_scan_checks c set scanned_code=code,matched_tracking=chosen,match_kind=kind,scanned_by=auth.uid(),scanned_at=now()
    where c.session_id=s.id and c.consumed_at is null and exists(select 1 from jsonb_array_elements(c.context->'labels') label where label->>'tracking'=chosen);
   get diagnostics matched=row_count;
   if matched=0 then reason:='Wrong shipping label for these items. Put this package aside and scan the label for the customer shown here.';end if;
  end if;
 end if;
 if reason is not null then
  -- A later wrong scan must not leave an earlier green approval behind.
  update public.shipping_label_scan_checks set scanned_code=null,matched_tracking=null,match_kind=null,scanned_by=null,scanned_at=null where session_id=s.id and consumed_at is null;
 end if;
 insert into public.shipping_label_scan_attempts(session_id,actor,scanned_code,outcome) values(s.id,auth.uid(),left(code,160),coalesce(reason,kind));
 return public.read_shipping_label_scan(s.id,false)||jsonb_build_object('ok',reason is null,'message',coalesce(reason,'Label matched. Keep this label with the selected items.'));
end$$;

create function public.cancel_shipping_label_scan(_session_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first';end if;
 update public.shipping_label_scan_sessions set closed_at=now() where id=_session_id and owner_id=auth.uid();
end$$;

create function public.guard_shipping_label_scan() returns trigger language plpgsql security definer set search_path='' as $$
declare v_platform text;closing boolean; proof record;ctx jsonb;
begin
 -- API imports record external facts; every signed-in physical completion is gated.
 if auth.uid() is null then return new;end if;
 if tg_table_name='ebay_order_lines' then
  v_platform:='ebay';closing:=(new.line_status='fulfilled' and old.line_status is distinct from new.line_status) or new.fulfilled_quantity>coalesce(old.fulfilled_quantity,0);
 elsif tg_table_name='tiktok_order_lines' then v_platform:='tiktok';closing:=new.fulfilled_at is not null and old.fulfilled_at is null;
 else v_platform:='whatnot';closing:=new.work_state='completed' and old.work_state is distinct from new.work_state;end if;
 if not coalesce(closing,false) then return new;end if;
 if to_jsonb(new)->'order_id' is distinct from to_jsonb(old)->'order_id'
  or to_jsonb(new)->'quantity' is distinct from to_jsonb(old)->'quantity'
  or to_jsonb(new)->'tracking_number' is distinct from to_jsonb(old)->'tracking_number'
  or to_jsonb(new)->'last_mile_tracking' is distinct from to_jsonb(old)->'last_mile_tracking'
  or to_jsonb(new)->'package_id' is distinct from to_jsonb(old)->'package_id'
  or to_jsonb(new)->'shipment_id' is distinct from to_jsonb(old)->'shipment_id' then
  raise exception 'The shipment changed during completion. Review the items and scan the label again.' using errcode='23514';
 end if;
 perform public.lock_shipping_scan_orders(v_platform,array[new.order_id::text],false);
 ctx:=public.shipping_scan_line_context(v_platform,new.id::text);
 select c.* into proof from public.shipping_label_scan_checks c join public.shipping_label_scan_sessions s on s.id=c.session_id
  where s.platform=v_platform and s.owner_id=auth.uid() and s.closed_at is null and s.expires_at>now()
   and c.line_id=new.id::text and c.consumed_at is null and c.scanned_at is not null and c.context=ctx
   and not exists(select 1 from public.shipping_label_scan_checks outstanding where outstanding.session_id=s.id and outstanding.scanned_at is null)
  order by s.created_at desc limit 1 for update of c,s;
 if not found then raise exception 'Scan and match the physical shipping label before closing these items. Use Scan label on the packing screen; phone scanning is supported.' using errcode='23514';end if;
 update public.shipping_label_scan_checks set consumed_at=now(),completed_quantity=case when v_platform='ebay' then
   (to_jsonb(new)->>'fulfilled_quantity')::integer-coalesce((to_jsonb(old)->>'fulfilled_quantity')::integer,0) else (to_jsonb(new)->>'quantity')::integer end
  where session_id=proof.session_id and line_id=proof.line_id;
 return new;
end$$;
create trigger aaaa_shipping_label_scan before update of line_status,fulfilled_quantity on public.ebay_order_lines for each row execute function public.guard_shipping_label_scan();
create trigger aaaa_shipping_label_scan before update of fulfilled_at on public.tiktok_order_lines for each row execute function public.guard_shipping_label_scan();
create trigger aaaa_shipping_label_scan before update of work_state on public.whatnot_order_lines for each row execute function public.guard_shipping_label_scan();

revoke all on function public.shipping_scan_clean(text),public.shipping_scan_tracking(text),public.shipping_label_metadata_codes(jsonb,text),public.shipping_scan_line_context(text,text),public.shipping_scan_match_rank(text,text),public.guard_shipping_label_scan(),public.lock_shipping_scan_orders(text,text[],boolean),public.shipping_scan_label_write_lock(),public.refresh_shipping_label_scan_index(text,text[]),public.sync_shipping_label_scan_index() from public,anon,authenticated;
revoke all on function public.begin_shipping_label_scan(text,text[]),public.read_shipping_label_scan(uuid,boolean),public.verify_shipping_label_scan(uuid,text,text),public.cancel_shipping_label_scan(uuid) from public,anon;
grant execute on function public.begin_shipping_label_scan(text,text[]),public.read_shipping_label_scan(uuid,boolean),public.verify_shipping_label_scan(uuid,text,text),public.cancel_shipping_label_scan(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
