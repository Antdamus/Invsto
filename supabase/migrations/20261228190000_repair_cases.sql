-- Internal service intake. Never receive into saleable stock or mutate marketplace returns.
begin;
set local lock_timeout = '3s';

create table public.repair_cases (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references public.ebay_order_lines(id),
  order_snapshot jsonb not null,
  kind text not null check (kind in ('repair','exchange')),
  quantity integer not null check (quantity > 0),
  instructions text not null check (length(instructions) between 1 and 2000),
  label_source text not null check (label_source in ('store','customer')),
  shipping_payer text not null check (shipping_payer in ('customer','store','store_later','undecided')),
  label_path text,
  tracking text,
  carrier text not null default '' check (length(carrier) <= 60),
  status text not null default 'awaiting_delivery' check (status in ('awaiting_delivery','in_store','closed','cancelled')),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  received_at timestamptz,
  received_by uuid references auth.users(id),
  scanned_code text,
  received_tracking text,
  match_kind text check (match_kind in ('full','carrier_barcode','unique_partial','different','unlisted')),
  receipt_note text not null default '' check (length(receipt_note) <= 500),
  ended_at timestamptz,
  outcome text not null default '' check (length(outcome) <= 1000),
  revision integer not null default 1,
  check (tracking is not null or label_source = 'customer'),
  check ((status in ('in_store','closed')) = (received_at is not null)),
  check ((status in ('closed','cancelled')) = (ended_at is not null))
);
create unique index repair_cases_one_open on public.repair_cases(line_id) where ended_at is null;
create index repair_cases_created on public.repair_cases(created_at desc, id);
create index repair_cases_tracking on public.repair_cases(tracking);
create index repair_cases_received on public.repair_cases(received_tracking);

create table public.repair_case_events (
  case_id uuid not null references public.repair_cases(id),
  revision integer not null,
  action text not null check (action in ('create','edit','receive','close','cancel')),
  actor uuid not null references auth.users(id),
  actor_name text not null,
  created_at timestamptz not null default now(),
  request_id uuid not null,
  details jsonb not null,
  primary key (case_id,revision),
  unique (actor, request_id)
);
alter table public.repair_cases enable row level security;
alter table public.repair_case_events enable row level security;
revoke all on public.repair_cases, public.repair_case_events from public, anon, authenticated;
grant select on public.repair_cases, public.repair_case_events to authenticated;
create policy repair_staff_read on public.repair_cases for select to authenticated
  using ((select public.can_access_customer_followups()));
create policy repair_activity_read on public.repair_case_events for select to authenticated
  using ((select public.can_access_customer_followups()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('repair-return-labels','repair-return-labels',false,10485760,array['application/pdf']);
create policy repair_label_upload on storage.objects for insert to authenticated
  with check (bucket_id='repair-return-labels' and public.can_access_customer_followups()
    and split_part(name,'/',1)=auth.uid()::text and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}\.pdf$');
create policy repair_label_read on storage.objects for select to authenticated
  using (bucket_id='repair-return-labels' and public.can_access_customer_followups()
    and exists(select 1 from public.repair_cases c where c.label_path=name));

-- Reuse the follow-up order snapshot, scoped to the purchased line. Keep only
-- storage references to its receipt screenshots. Signed URLs expire separately.
create function public.repair_order_item(_line_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  l public.ebay_order_lines;
  photos jsonb;
begin
  if not public.can_access_customer_followups() then raise exception 'Active inventory staff access required' using errcode='42501'; end if;
  select * into l from public.ebay_order_lines where id=_line_id and line_status='fulfilled';
  if not found then raise exception 'Choose a shipped item in eBay Order History.'; end if;
  with sources as (
    select e.created_at, e.photo_attachments as attachments
    from public.ebay_order_tasks t join public.ebay_order_task_events e on t.id=e.task_id
    where (t.order_line_ids && array[_line_id] or
      (t.order_id=l.order_id and coalesce(cardinality(t.order_line_ids),0)=0))
    union all
    select e.created_at, e.label_metadata->'evidence_photos'
    from public.ebay_order_label_events e where e.order_line_ids && array[_line_id]
  ), matched as (
    select s.created_at, coalesce(p->>'bucket',p->>'storage_bucket',p->>'source_bucket','order-evidence-photos') bucket,
      coalesce(p->>'path',p->>'storage_path',p->>'source_path') path
    from sources s cross join lateral jsonb_array_elements(
      case when jsonb_typeof(attachments)='array' then attachments else '[]'::jsonb end) p
    where concat_ws(' ',p->>'label',p->>'path',p->>'source_path',p#>>'{metadata,source}',
      p#>>'{metadata,videoReceiptUrl}',p#>>'{metadata,pageUrl}') ~* '(video[-_[:space:]]?receipt|ebaylive/events)'
      and coalesce(p->>'media_type','') not in ('video','document')
      and coalesce(nullif(p#>>'{metadata,orderLineId}',''),_line_id::text)=_line_id::text
      and (coalesce(p->'order_line_ids','[]')='[]' or (p->'order_line_ids') ? _line_id::text)
      and (coalesce(p#>'{metadata,order_line_ids}','[]')='[]' or (p#>'{metadata,order_line_ids}') ? _line_id::text)
      and l.item_number::text=coalesce(nullif(p#>>'{metadata,itemNumber}',''),nullif(p#>>'{metadata,item_number}',''),
        nullif(p#>>'{metadata,selectedItemId}',''),p->>'itemNumber',p->>'item_number',p->>'selectedItemId',
        substring(p->>'label' from '(?i)video[-_[:space:]]?receipt[[:space:]]*[-:]?[[:space:]]*([0-9]{6,})'),
        substring(p->>'path' from '(?:^|[-_/])([0-9]{6,})(?:\.png|[-_/]|$)'))
  )
  select coalesce(jsonb_agg(jsonb_build_object('bucket',bucket,'path',path) order by last_seen desc),'[]')
  into photos from (select bucket,path,max(created_at) last_seen from matched where path<>'' group by bucket,path) refs;
  return public.customer_followup_order('ebay',_line_id) || jsonb_build_object(
    'screenshots',photos,'shipped_at',l.fulfilled_at,'shipped_quantity',coalesce(nullif(l.fulfilled_quantity,0),l.quantity),
    'sku',l.custom_label);
end $$;

-- Search the entire inbound ledger, including history, even if the current
-- screen is filtered. Never promote an ambiguous partial to an override.
create function public.match_repair_scan(_scan text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  code text:=public.shipping_scan_clean(_scan);
  best int;
  codes text[];
  ids uuid[];
  buyers int;
  actual text;
  method text;
begin
  if not public.can_access_customer_followups() then raise exception 'Active inventory staff access required' using errcode='42501'; end if;
  if code ~ '^\(96\)[0-9]{32}$' then code:=replace(replace(code,'(',''),')',''); end if;
  if length(_scan)>256 or code !~ '^[A-Z0-9]{10,160}$' or code !~ '[0-9]' or code ~ '^([A-Z0-9])\1+$' then
    raise exception 'Scan a tracking barcode. Partial scans need at least 12 characters.';
  end if;
  with matches as materialized (
    select c.id, n.tracking, coalesce(nullif(lower(c.order_snapshot->>'buyer_username'),''),c.order_snapshot->>'order_id') buyer,
           public.shipping_scan_match_rank(code,n.tracking) score
    from public.repair_cases c
    cross join lateral (values (c.tracking),(c.received_tracking)) n(tracking)
    where n.tracking is not null and c.status<>'cancelled'
  )
  select max(score),array_agg(distinct tracking),array_agg(distinct id),count(distinct buyer)
  into best,codes,ids,buyers from matches where score>0 and score=(select max(score) from matches);
  if cardinality(codes)>1 or buyers>1 then
    raise exception 'Ambiguous barcode. Scan the full tracking number to identify one label and buyer.';
  end if;
  if best is null then
    if length(code)<12 then raise exception 'No exact match. Partial scans need at least 12 characters.'; end if;
    -- Apply the return desk's FedEx and postal decoding to unlisted labels too.
    actual:=public.shipping_scan_tracking(public.customer_return_tracking_number(code));
    if actual is null then raise exception 'Scan or enter the full tracking number printed on this label.'; end if;
    method:='unlisted';
  else
    actual:=codes[1];
    method:=case best when 3 then 'full' when 2 then 'carrier_barcode' else 'unique_partial' end;
  end if;
  return jsonb_build_object('code',code,'tracking',actual,'match_kind',method,'case_ids',coalesce(ids,'{}'::uuid[]));
end $$;

-- The same scan is checked again at confirmation. Serialize the small number
-- of service writes so an added label cannot race a partial match or override.
create function public.save_repair_case(_request_id uuid, _action text, _details jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  staff uuid:=auth.uid();
  staff_name text;
  c public.repair_cases;
  prev public.repair_case_events;
  snap jsonb;
  scan jsonb;
  method text;
  note text:=btrim(coalesce(_details->>'note',''));
  line uuid;
  qty integer;
  source text;
  payer text;
  tracking_no text;
  file_path text;
begin
  if not public.can_access_customer_followups() then raise exception 'Active inventory staff access required' using errcode='42501'; end if;
  if _request_id is null or _action is null or _action not in ('create','edit','receive','close','cancel')
    or jsonb_typeof(_details) is distinct from 'object' or length(_details::text)>12000 then
    raise exception 'Invalid service request.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('public.repair_cases',0));
  select * into prev from public.repair_case_events where actor=staff and request_id=_request_id;
  if found then
    if prev.action<>_action or prev.details<>_details then raise exception 'This request was already saved. Refresh before editing.'; end if;
    return (select to_jsonb(r) from public.repair_cases r where r.id=prev.case_id);
  end if;
  select coalesce(nullif(display_name,''),email,'Staff') into staff_name from public.employees where user_id=staff and active limit 1;
  if _action='create' then
    line:=(_details->>'line_id')::uuid;
    perform 1 from public.ebay_order_lines where id=line for share;
    snap:=public.repair_order_item(line);
    if exists(select 1 from public.repair_cases where line_id=line and ended_at is null) then
      raise exception 'This item already has an open case. Refresh to view it.';
    end if;
  else
    select * into c from public.repair_cases where id=(_details->>'id')::uuid for update;
    if not found or c.revision is distinct from (_details->>'revision')::int or c.ended_at is not null then
      raise exception 'This case has changed. Refresh and check its current status.';
    end if;
    snap:=c.order_snapshot;
  end if;

  if _action in ('create','edit') then
    qty:=(_details->>'quantity')::int;
    source:=_details->>'label_source';
    payer:=_details->>'shipping_payer';
    tracking_no:=public.shipping_scan_tracking(public.customer_return_tracking_number(public.shipping_scan_clean(_details->>'tracking')));
    file_path:=nullif(_details->>'label_path','');
    if qty is null or qty<1 or qty>(snap->>'shipped_quantity')::int then raise exception 'Check the shipped quantity.'; end if;
    if coalesce(_details->>'kind','') not in ('repair','exchange') or coalesce(source,'') not in ('store','customer')
      or coalesce(payer,'') not in ('customer','store','store_later','undecided')
      or length(btrim(coalesce(_details->>'instructions',''))) not between 1 and 2000 then
      raise exception 'Choose the service, label supplier and payer, and describe the work.';
    end if;
    if (tracking_no is null and (source='store' or file_path is not null or coalesce(btrim(_details->>'tracking'),'')<>''))
      or tracking_no !~ '[0-9]' or tracking_no ~ '^([A-Z0-9])\1+$' then raise exception 'Enter a valid return tracking number.'; end if;
    if file_path is not null and file_path is distinct from c.label_path and (
      split_part(file_path,'/',1)<>staff::text or split_part(file_path,'/',2)<>_request_id::text
      or not exists (select 1 from storage.objects where bucket_id='repair-return-labels' and name=file_path)
    ) then raise exception 'The uploaded return label is missing. Choose the file again.'; end if;
    if _action='edit' and (
      (c.tracking is not null and c.tracking is distinct from tracking_no)
      or (c.label_path is not null and c.label_path is distinct from file_path)
      or (c.received_at is not null and (c.tracking,c.label_path,c.label_source,c.quantity) is distinct from (tracking_no,file_path,source,qty))
    ) then raise exception 'Keep the original label. Scan a different label at check-in if needed.'; end if;
    if tracking_no=public.shipping_scan_tracking(snap->>'outbound_tracking') or
      exists (select 1 from public.shipping_label_scan_index where tracking=tracking_no) then
      raise exception 'This is an outbound shipping label. Use the return label on the incoming package.';
    end if;
    if exists (select 1 from public.repair_cases r where r.status<>'cancelled' and r.id is distinct from c.id
      and tracking_no in (r.tracking,r.received_tracking)
      and (r.ended_at is not null or
        coalesce(nullif(lower(r.order_snapshot->>'buyer_username'),''),r.order_snapshot->>'order_id') is distinct from
        coalesce(nullif(lower(snap->>'buyer_username'),''),snap->>'order_id'))) then
      raise exception 'This return tracking belongs to a different buyer or a finished case.';
    end if;
    if _action='create' then
      insert into public.repair_cases(line_id,order_snapshot,kind,quantity,instructions,label_source,shipping_payer,label_path,tracking,carrier,created_by)
        values (line,snap,_details->>'kind',qty,btrim(_details->>'instructions'),source,payer,file_path,tracking_no,
          btrim(coalesce(_details->>'carrier','')),staff) returning * into c;
    else
      update public.repair_cases set kind=_details->>'kind', quantity=qty, instructions=btrim(_details->>'instructions'),
        label_source=source,shipping_payer=payer,label_path=file_path,tracking=tracking_no,carrier=btrim(coalesce(_details->>'carrier','')),
        revision=revision+1 where id=c.id returning * into c;
    end if;
  elsif _action='receive' then
    if c.status<>'awaiting_delivery' then raise exception 'This case is already checked in.'; end if;
    scan:=public.match_repair_scan(_details->>'scan');
    method:=scan->>'match_kind';
    if method='unlisted' then
      if not (_details @> '{"confirm_different":true}') or length(note) not between 1 and 500 then
        raise exception 'Verify the buyer and item, then explain the new tracking number.';
      end if;
      if scan->>'tracking'=public.shipping_scan_tracking(snap->>'outbound_tracking') or
        exists (select 1 from public.shipping_label_scan_index where tracking=scan->>'tracking') then
        raise exception 'This is an outbound shipping label. Check the incoming package.';
      end if;
      if c.tracking is not null then method:='different'; end if;
    elsif not ((scan->'case_ids') ? c.id::text) then
      raise exception 'This label belongs to another case. Check the buyer and item.';
    end if;
    if (scan->>'tracking') is distinct from (_details->>'verified_tracking')
      or (scan->>'match_kind') is distinct from (_details->>'verified_method') then
      raise exception 'The tracking match has changed. Scan the package again.';
    end if;
    update public.repair_cases set status='in_store',received_at=clock_timestamp(),received_by=staff,
      scanned_code=scan->>'code',received_tracking=scan->>'tracking',match_kind=method,receipt_note=note,
      revision=revision+1 where id=c.id returning * into c;
  else
    if (_action='cancel' and c.status<>'awaiting_delivery') or (_action='close' and c.status<>'in_store') then
      raise exception 'Check the case status before finishing.';
    end if;
    if length(note) not between 1 and 1000 then raise exception 'Enter a reason or outcome.'; end if;
    update public.repair_cases set status=case when _action='cancel' then 'cancelled' else 'closed' end,
      outcome=note,ended_at=clock_timestamp(),revision=revision+1 where id=c.id returning * into c;
  end if;
  insert into public.repair_case_events(case_id,revision,action,actor,actor_name,request_id,details)
    values(c.id,c.revision,_action,staff,staff_name,_request_id,_details);
  return to_jsonb(c);
end $$;

revoke all on function public.repair_order_item(uuid), public.match_repair_scan(text),
  public.save_repair_case(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.repair_order_item(uuid), public.match_repair_scan(text),
  public.save_repair_case(uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
