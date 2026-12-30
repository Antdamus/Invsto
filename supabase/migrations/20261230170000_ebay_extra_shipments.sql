-- Extra packages are internal shipping records, never new sale or fulfillment lines.
create table public.ebay_extra_shipments (
  id uuid primary key default gen_random_uuid(),
  line_ids uuid[] not null check (cardinality(line_ids) between 1 and 50),
  items jsonb not null check (jsonb_array_length(items)=cardinality(line_ids)),
  description text not null check (length(btrim(description)) between 1 and 1500),
  status text not null check (status in ('pending','sent','cancelled')),
  tracking text check (tracking ~ '^[A-Z0-9]{8,50}$' and tracking ~ '[0-9]'),
  carrier text not null default '' check (length(carrier)<=60),
  label_path text,
  photos text[] not null default '{}',
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  created_by_name text not null,
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  sent_by uuid references auth.users(id),
  check ((status='sent')=(sent_at is not null) and (sent_by is null)=(sent_at is null)),
  check (tracking is not null or (status<>'sent' and label_path is null))
);
create index ebay_extra_shipments_lines on public.ebay_extra_shipments using gin(line_ids);
create index ebay_extra_shipments_queue on public.ebay_extra_shipments(status,created_at,id);

create table public.ebay_extra_shipment_events (
  shipment_id uuid not null references public.ebay_extra_shipments,
  revision integer not null,
  action text not null check (action in ('create','save','send','correct','cancel')),
  actor uuid not null references auth.users(id),
  actor_name text not null,
  created_at timestamptz not null default now(),
  request_id uuid not null,
  request jsonb not null,
  description text not null,
  tracking text,
  carrier text not null,
  label_path text,
  added_photos text[] not null,
  note text not null,
  primary key(shipment_id,revision),
  unique(actor,request_id)
);
create index ebay_extra_event_labels on public.ebay_extra_shipment_events(label_path) where label_path is not null;
create index ebay_extra_event_photos on public.ebay_extra_shipment_events using gin(added_photos);

alter table public.ebay_extra_shipments enable row level security;
alter table public.ebay_extra_shipment_events enable row level security;
revoke all on public.ebay_extra_shipments,public.ebay_extra_shipment_events from public,anon,authenticated;
grant select on public.ebay_extra_shipments,public.ebay_extra_shipment_events to authenticated;
create policy extra_shipments_staff on public.ebay_extra_shipments for select to authenticated
using ((select public.can_access_customer_followups()));
create policy extra_shipment_events_staff on public.ebay_extra_shipment_events for select to authenticated
using ((select public.can_access_customer_followups()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ebay-extra-shipments','ebay-extra-shipments',false,20971520,
        array['application/pdf','image/jpeg','image/png','image/webp']);
create policy extra_shipment_upload on storage.objects for insert to authenticated
with check (bucket_id='ebay-extra-shipments' and public.can_access_customer_followups()
  and split_part(name,'/',1)=auth.uid()::text
  and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}\.(pdf|jpg|png|webp)$');
-- Historical attachments remain available after replacing or detaching a label.
create policy extra_shipment_read on storage.objects for select to authenticated
using (bucket_id='ebay-extra-shipments' and public.can_access_customer_followups()
  and exists(select 1 from public.ebay_extra_shipment_events e
             where e.label_path=storage.objects.name or e.added_photos @> array[storage.objects.name]));

-- Use the actual completed line and its buyer, never an address or buyer supplied by a browser.
create function public.find_extra_shipment_items(_query text default '',_line_ids uuid[] default null,
  _buyer text default '') returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  q text:=lower(btrim(coalesce(_query,'')));
  buyer text:=lower(btrim(coalesce(_buyer,'')));
begin
  if not public.can_access_customer_followups() then raise exception 'Active inventory staff access required' using errcode='42501'; end if;
  if length(q)>160 or length(buyer)>200 then raise exception 'Search is too long.'; end if;
  if _line_ids is null and length(q)<2 and buyer='' then return; end if;
  return query
  select jsonb_build_object(
    'line_id',l.id,'order_number',o.order_number,'buyer_username',o.buyer_username,'buyer_name',o.buyer_name,
    'title',l.item_title,'item_number',l.item_number,'completed_at',l.fulfilled_at)
  from public.ebay_order_lines l join public.ebay_orders o on o.id=l.order_id
  where l.line_status='fulfilled' and (_line_ids is null or l.id=any(_line_ids))
    and (buyer='' or lower(btrim(o.buyer_username))=buyer)
    and (q='' or strpos(lower(concat_ws(' ',o.order_number,o.buyer_username,o.buyer_name,l.item_number,l.item_title)),q)>0
      or (length(q)>=6 and strpos(replace(o.order_number,'-',''),q)>0))
  order by l.fulfilled_at desc nulls last,l.id limit 50;
end $$;

-- A separate queue keeps the existing packing totals, filters and financial reports unchanged.
create function public.list_extra_shipments(_history boolean default false,_query text default '',
  _offset integer default 0) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare
  q text:=lower(btrim(coalesce(_query,'')));
  result jsonb;
begin
  if not public.can_access_customer_followups() then raise exception 'Active inventory staff access required' using errcode='42501'; end if;
  if length(q)>160 or _offset<0 then raise exception 'Invalid search.'; end if;
  with matches as materialized (
    select id,created_at,updated_at from public.ebay_extra_shipments s
    where (status<>'pending')=_history and
    (q='' or strpos(lower(concat_ws(' ',description,tracking,carrier)),q)>0 or
     exists (select 1 from jsonb_array_elements(items) item where
       strpos(lower(concat_ws(' ',item->>'order_number',item->>'buyer_username',item->>'buyer_name',
         item->>'title',item->>'item_number')),q)>0 or
       (length(q)>=6 and strpos(replace(item->>'order_number','-',''),q)>0)))
  ), page as (
    select s.id,s.items,s.description,s.status,s.tracking,s.created_at,s.created_by_name,s.updated_at,s.sent_at
    from matches m join public.ebay_extra_shipments s on s.id=m.id
    order by case when _history then s.updated_at end desc,s.created_at,s.id
    limit 8 offset _offset
  )
  select jsonb_build_object('pending',(select count(*) from public.ebay_extra_shipments where status='pending'),
    'total',(select count(*) from matches),'rows',coalesce((select jsonb_agg(p order by
       case when _history then p.updated_at end desc,p.created_at,p.id) from page p),'[]'::jsonb))
  into result;
  return result;
end $$;

-- History can render 5,000 lines. Pass the IDs in a single POST and return only matches.
create function public.extra_shipment_links(_line_ids uuid[]) returns jsonb
language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'line_ids',line_ids,'status',status,
    'tracking',tracking,'description',left(description,70)) order by created_at desc,id),'[]'::jsonb)
  from public.ebay_extra_shipments
  where line_ids && _line_ids and (select public.can_access_customer_followups());
$$;

create function public.save_extra_shipment(_request_id uuid,_action text,_details jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  staff uuid:=auth.uid();
  staff_name text;
  old_event public.ebay_extra_shipment_events;
  s public.ebay_extra_shipments;
  new_case boolean:=_details->>'id' is null;
  ids uuid[];
  selected jsonb;
  new_photos text[]:='{}';
  file_path text;
  prior_label text;
  prior_code text;
  prefix text:=staff::text||'/'||_request_id::text||'/';
  note text:=btrim(coalesce(_details->>'note',''));
  action_name text:=_action;
begin
  if not public.can_access_customer_followups() then raise exception 'Active inventory staff access required' using errcode='42501'; end if;
  if _request_id is null or _action is null or _action not in ('save','send','cancel','correct')
     or jsonb_typeof(_details) is distinct from 'object' or length(_details::text)>20000 or length(note)>700 then
    raise exception 'Invalid shipment request.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('extra-shipment:'||staff::text||_request_id::text,0));
  select * into old_event from public.ebay_extra_shipment_events where actor=staff and request_id=_request_id;
  if found then
    if old_event.request<>_details or old_event.action<>(case when new_case and _action='save' then 'create' else _action end) then
      raise exception 'That request was saved with different details. Refresh the shipment.';
    end if;
    return (select to_jsonb(r) from public.ebay_extra_shipments r where r.id=old_event.shipment_id);
  end if;
  select coalesce(nullif(display_name,''),email,'Staff') into staff_name from public.employees where user_id=staff and active limit 1;

  if new_case then
    if _action not in ('save','send') then raise exception 'Choose an existing shipment.'; end if;
    select array_agg(distinct a::uuid order by a::uuid) into ids from jsonb_array_elements_text(_details->'line_ids') a;
    if coalesce(cardinality(ids),0) not between 1 and 50 or array_position(ids,null) is not null then
      raise exception 'Select 1 to 50 completed items.';
    end if;
    perform 1 from public.ebay_order_lines l join public.ebay_orders o on o.id=l.order_id where l.id=any(ids) order by l.id for share of l,o;
    select jsonb_agg(i) into selected from public.find_extra_shipment_items('',ids,'') i;
    if coalesce(jsonb_array_length(selected),0)<>cardinality(ids) then raise exception 'Only completed eBay items can be linked.'; end if;
    if (select count(distinct i->>'order_number')>1 and
        (count(distinct lower(btrim(i->>'buyer_username')))<>1 or bool_or(coalesce(btrim(i->>'buyer_username'),'')=''))
        from jsonb_array_elements(selected) i) then
      raise exception 'Only orders for the same eBay buyer can share an extra shipment.';
    end if;
    s.id:=gen_random_uuid();
    s.line_ids:=ids;
    s.items:=selected;
    s.status:='pending';
    s.photos:='{}';
    s.revision:=1;
    s.created_at:=now();
    s.created_by:=staff;
    s.created_by_name:=staff_name;
    if _action='save' then action_name:='create'; end if;
  else
    select * into s from public.ebay_extra_shipments where id=(_details->>'id')::uuid for update;
    if not found or s.revision is distinct from (_details->>'revision')::integer then
      raise exception 'Another worker updated this shipment. Reopen it to see the latest changes.' using errcode='40001';
    end if;
    if s.status='cancelled' or (_action='correct')<>(s.status='sent') then
      raise exception 'This shipment is already closed or the action is unavailable.';
    end if;
    if _details ? 'line_ids' then raise exception 'The original item links cannot be changed.'; end if;
    s.revision:=s.revision+1;
    prior_label:=s.label_path;
    prior_code:=s.tracking;
  end if;
  s.updated_at:=now();
  if _action='cancel' then
    if note!~'[^[:space:]]' then raise exception 'Explain why the shipment is being cancelled.'; end if;
    s.status:='cancelled';
  else
    s.description:=btrim(coalesce(_details->>'description',''));
    if jsonb_typeof(_details->'description') is distinct from 'string'
      or s.description!~'[^[:space:]]' or length(s.description)>1500 then
      raise exception 'Describe the additional items to send (up to 1,500 characters).';
    end if;
    s.tracking:=nullif(upper(regexp_replace(coalesce(_details->>'tracking',''),'[[:space:]-]','','g')),'');
    s.carrier:=btrim(coalesce(_details->>'carrier',''));
    s.label_path:=nullif(_details->>'label_path','');
    if s.tracking is not null and (s.tracking!~'^[A-Z0-9]{8,50}$' or s.tracking!~'[0-9]') then
      raise exception 'Check the tracking number. Use 8 to 50 letters or digits.';
    end if;
    if s.tracking is null and (s.label_path is not null or _action in ('send','correct')) then
      raise exception 'Enter the tracking number for this package.';
    end if;
    if s.label_path is not null and s.label_path=prior_label and s.tracking is distinct from prior_code then
      raise exception 'Replace or remove the previous label before changing its tracking.';
    end if;
    if s.label_path is not null and s.label_path is distinct from prior_label and
       (s.label_path!~('^'||prefix||'[a-f0-9-]{36}\.pdf$') or not exists(
         select 1 from storage.objects f where f.bucket_id='ebay-extra-shipments' and f.name=s.label_path
           and f.metadata->>'mimetype'='application/pdf' and (f.metadata->>'size')::bigint between 1 and 10485760)) then
      raise exception 'Upload a PDF label for this package (up to 10 MB).';
    end if;
    if jsonb_array_length(coalesce(_details->'photos','[]'))>10 then raise exception 'Add up to 10 photos per update.'; end if;
    for file_path in select jsonb_array_elements_text(coalesce(_details->'photos','[]')) loop
      if file_path is null or file_path!~('^'||prefix||'[a-f0-9-]{36}\.(jpg|png|webp)$') or file_path=any(new_photos)
         or not exists(select 1 from storage.objects f where f.bucket_id='ebay-extra-shipments' and f.name=file_path
           and f.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp') and (f.metadata->>'size')::bigint between 1 and 20971520)
      then raise exception 'Use a new JPG, PNG or WebP photo for this shipment (up to 20 MB).'; end if;
      new_photos:=array_append(new_photos,file_path);
    end loop;
    s.photos:=s.photos||new_photos;
    if _action='send' then
      if _details->'confirmed' is distinct from 'true'::jsonb then raise exception 'Confirm that this package was sent.'; end if;
      if not new_case then
        perform 1 from public.ebay_order_lines l where l.id=any(s.line_ids) and line_status='fulfilled' order by l.id for share;
        if (select count(*) from public.ebay_order_lines l where l.id=any(s.line_ids) and line_status='fulfilled')<>cardinality(s.line_ids)
        then raise exception 'An original item is no longer completed. Review it in Order History.'; end if;
      end if;
      s.status:='sent';
      s.sent_at:=now();
      s.sent_by:=staff;
    end if;
  end if;

  if new_case then
    insert into public.ebay_extra_shipments select (s).*;
  else
    update public.ebay_extra_shipments set description=s.description,status=s.status,tracking=s.tracking,
      carrier=s.carrier,label_path=s.label_path,photos=s.photos,revision=s.revision,updated_at=s.updated_at,
      sent_at=s.sent_at,sent_by=s.sent_by where id=s.id;
  end if;
  insert into public.ebay_extra_shipment_events(shipment_id,revision,action,actor,actor_name,request_id,
    request,description,tracking,carrier,label_path,added_photos,note)
  values(s.id,s.revision,action_name,staff,staff_name,_request_id,_details,s.description,s.tracking,s.carrier,s.label_path,new_photos,note);
  return to_jsonb(s);
end $$;
revoke all on function public.find_extra_shipment_items(text,uuid[],text),public.extra_shipment_links(uuid[]),
  public.list_extra_shipments(boolean,text,integer),public.save_extra_shipment(uuid,text,jsonb) from public,anon;
grant execute on function public.find_extra_shipment_items(text,uuid[],text),public.extra_shipment_links(uuid[]),
  public.list_extra_shipments(boolean,text,integer),public.save_extra_shipment(uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';
