begin;
set local lock_timeout='4s';
set local statement_timeout='45s';

-- Stored against the staff watch marker, independent of the missing-watch and CGL holds.
alter table public.order_line_watch_flags
  add column watch_model text,
  add column watch_serial text,
  add column watch_photo_paths text[],
  add constraint watch_photo_instead_of_number check
    (watch_photo_paths is null or (cardinality(watch_photo_paths) between 1 and 2 and watch_model is null and watch_serial is null));

-- An empty first call either reuses a known identifier or asks the client to collect one.
-- On submission, save the identity and the requested action in the same transaction.
create function public.record_pending_watch(
  _order_line_id uuid, _action text, _model text default null, _serial text default null,
  _photo_paths text[] default null, _brand text default null, _revision bigint default null,
  _work_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  w public.order_line_watch_flags;
  existing text;
  m text:=nullif(btrim(_model),'');
  s text:=nullif(btrim(_serial),'');
  p text[]:=_photo_paths;
  folder text;
  result jsonb;
  reason text;
  marker uuid;
begin
  if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then
    raise exception 'Inventory staff access required' using errcode='42501';
  end if;
  if _action is null or _action not in ('brand','found','watch_found','cgl','bag')
    or (_action in ('watch_found','cgl') and _work_id is null)
    or (_action='brand' and (_brand is null or _revision is null)) then
    raise exception 'Invalid watch action' using errcode='22023';
  end if;
  perform 1 from public.ebay_order_lines where id=_order_line_id
    and line_status in ('pending','partially_fulfilled') for update;
  if not found then raise exception 'This item is no longer pending. Refresh the order.' using errcode='40001';end if;
  select * into w from public.order_line_watch_flags where order_line_id=_order_line_id for update;
  if _action='brand' then
    if not exists(select 1 from public.pending_order_item_search where order_line_id=_order_line_id and not is_missing) then
      raise exception 'The item status changed. Refresh before selecting the brand.' using errcode='40001';
    end if;
  elsif w.is_watch is not true then
    raise exception 'This item must be marked Watch first.' using errcode='40001';
  end if;
  if _action='watch_found' and not exists(
    select 1 from public.pending_order_work_blockers b join public.pending_order_work_blocker_lines bl on bl.blocker_id=b.id
    where b.id=_work_id and b.kind='watch_missing' and bl.order_line_id=_order_line_id
      and b.released_at is null and b.revision=_revision
  ) then raise exception 'This missing-watch entry changed. Reopen it to check.' using errcode='40001';end if;

  if (m is not null and (length(m)>100 or m !~ '[A-Za-z0-9]' or m ~ '[[:cntrl:]·]'))
    or (s is not null and (length(s)>100 or s !~ '[A-Za-z0-9]' or s ~ '[[:cntrl:]·]'))
    or (p is not null and (m is not null or s is not null or cardinality(p) not between 1 and 2)) then
    raise exception 'Enter a model or serial number, or choose a watch photo.' using errcode='22023';
  end if;
  if w.watch_model is not null or w.watch_serial is not null or w.watch_photo_paths is not null then
    if (m is not null or s is not null or p is not null) and (m,s,p) is distinct from (w.watch_model,w.watch_serial,w.watch_photo_paths) then
      raise exception 'Another teammate saved watch details. Reopen the item to use them.' using errcode='40001';
    end if;
  else
    if m is null and s is null and p is null then
      -- Reuse earlier Pending CGL entries or a single unambiguous serial from this item's valid copies.
      select b.reason into existing from public.pending_order_work_blockers b
        join public.pending_order_work_blocker_lines bl on bl.blocker_id=b.id
        where bl.order_line_id=_order_line_id and b.kind='cgl' and b.released_at is null
        and b.reason like 'Pending CGL · %' limit 1;
      m:=substring(existing from ' · Model number ([^·]+)');
      s:=substring(existing from ' · Serial number ([^·]+)');
      m:=nullif(btrim(m),'');s:=nullif(nullif(btrim(s),''),'not visible');
      if m is null and s is null then
        select min(btrim(c.watch_serial)) into s from public.ebay_order_line_certificates c
          where c.order_line_id=_order_line_id and c.voided_at is null and c.watch_serial ~ '[a-zA-Z0-9]'
          having count(distinct btrim(c.watch_serial))=1;
      end if;
      if m is null and s is null then return jsonb_build_object('needs_details',true);end if;
    elsif p is not null then
      folder:=split_part(p[1],'/',3);
      if folder is null or folder !~ '^[0-9a-f-]{36}$' or array_ndims(p)<>1 or exists(
        select 1 from unnest(p) with ordinality as shot(path,n)
        where shot.path is distinct from 'watch-identification/'||_order_line_id::text||'/'||folder||'/'||shot.n||'-of-'||cardinality(p)||'.jpg'
          or not exists(select 1 from storage.objects o where o.bucket_id='order-evidence-photos' and o.name=shot.path
            and coalesce(to_jsonb(o)->>'owner_id',to_jsonb(o)->>'owner')=auth.uid()::text
            and o.metadata->>'mimetype'='image/jpeg' and (o.metadata->>'size')::bigint between 1 and 5242880)
      ) then raise exception 'Upload photos of this watch using your account.' using errcode='22023';end if;
    end if;
  end if;

  if _action='brand' then
    select * into w from public.set_order_line_watch_brand(_order_line_id,true,_revision,_brand);
  end if;
  if w.watch_model is null and w.watch_serial is null and w.watch_photo_paths is null then
    update public.order_line_watch_flags set watch_model=m,watch_serial=s,watch_photo_paths=p,
      updated_by=auth.uid(),updated_by_email=coalesce((select email from auth.users where id=auth.uid()),'Staff'),
      revision=revision+1,updated_at=clock_timestamp() where order_line_id=_order_line_id returning * into w;
    begin
      perform realtime.send(jsonb_build_object('kind','watch_flag','line_id',_order_line_id),'changed','pending-orders:updates',true);
    exception when others then raise warning 'Watch update unavailable: %',sqlstate;
    end;
  end if;
  result:=jsonb_build_object('watch',to_jsonb(w));
  if _action='found' then
    result:=result||jsonb_build_object('item_search',to_jsonb(public.set_pending_order_item_missing(_order_line_id,false)));
  elsif _action='watch_found' then
    perform public.release_pending_order_work(_work_id,_revision,'Watch found and checked');
  elsif _action='cgl' then
    reason:=concat_ws(' · ','Pending CGL','Model number '||w.watch_model,'Serial number '||w.watch_serial,
      case when w.watch_photo_paths is not null then 'Serial number not visible' end);
    marker:=public.create_pending_order_work(_work_id,array[_order_line_id],'cgl',reason);
    result:=result||jsonb_build_object('work_id',marker);
  end if;
  return result;
end $$;
revoke all on function public.record_pending_watch(uuid,text,text,text,text[],text,bigint,uuid) from public,anon;
grant execute on function public.record_pending_watch(uuid,text,text,text,text[],text,bigint,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
