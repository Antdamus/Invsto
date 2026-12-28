begin;
set local lock_timeout='3s';
-- A short-lived handoff carries a draft only. Existing certificate RPCs still
-- validate and save attachments, and shipping confirmation remains separate.
create table public.cgl_phone_scans (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 phone_id uuid references auth.users(id) on delete cascade,
 platform text not null check (platform in ('ebay','tiktok')),
 line_id uuid not null,
 expires_at timestamptz not null default now()+interval '15 minutes',
 kind text check (kind in ('qr','report')),
 value text
);
create index cgl_phone_scans_expiry on public.cgl_phone_scans(expires_at);
alter table public.cgl_phone_scans enable row level security;
revoke all on public.cgl_phone_scans from public,anon,authenticated;

create function public.cgl_phone_scan(_action text, _id uuid default null, _platform text default null,
 _line_id uuid default null, _kind text default null, _value text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 s public.cgl_phone_scans;
 item_title text;
 num text;
 code text:=btrim(_value);
begin
 if actor is null then raise exception 'Sign in to Invsto to scan.' using errcode='42501';end if;
 if _action='start' then
  s.platform:=_platform;s.line_id:=_line_id;
 else
  select * into s from public.cgl_phone_scans where id=_id and expires_at>now() for update;
  if not found then raise exception 'This scan has ended. Open a new QR code on the computer.' using errcode='P0002';end if;
 end if;
 if not coalesce(public.can_manage_inventory() or (s.platform='ebay' and public.can_access_post_order_issues()),false)
 then raise exception 'Certificate access required.' using errcode='42501';end if;
 if _action='close' and s.owner_id=actor then
  delete from public.cgl_phone_scans where id=s.id;
  return jsonb_build_object('closed',true);
 end if;
 if s.platform='ebay' then
  select o.order_number,l.item_title into num,item_title from public.ebay_order_lines l join public.ebay_orders o on o.id=l.order_id where l.id=s.line_id;
 elsif s.platform='tiktok' then
  select o.order_number,l.title into num,item_title from public.tiktok_order_lines l join public.tiktok_orders o on o.id=l.order_id where l.id=s.line_id;
 end if;
 if num is null then raise exception 'Select a saved order item to scan.' using errcode='22023';end if;
 if _action='start' then
  delete from public.cgl_phone_scans where expires_at<=now();
  insert into public.cgl_phone_scans(owner_id,platform,line_id) values(actor,_platform,_line_id) returning * into s;
 elsif _action='claim' and (s.phone_id is null or s.phone_id=actor) then
  if s.phone_id is null then
   update public.cgl_phone_scans set phone_id=actor where id=s.id returning * into s;
  end if;
 elsif _action='send' and s.phone_id=actor then
  if coalesce(_kind,'') not in ('qr','report') or coalesce(code,'')='' or code ~ '[[:cntrl:]]'
    or length(code)>(case when _kind='report' then 120 else 2048 end)
  then raise exception 'Check the code and scan again.' using errcode='22023';end if;
  if s.value is not null and (s.value<>code or s.kind<>_kind) then
   raise exception 'Already sent. Start a new scan on the computer for another code.';
  end if;
  update public.cgl_phone_scans set value=code,kind=_kind where id=s.id returning * into s;
 elsif _action='read' and s.owner_id=actor then
  null;
 else
  raise exception 'This scan belongs to another session.' using errcode='42501';
 end if;
 return jsonb_build_object('id',s.id,'line_id',s.line_id,'platform',s.platform,
  'order',num,'title',item_title,'expires_at',s.expires_at,'connected',s.phone_id is not null,
  'kind',s.kind,'value',s.value);
end;
$$;
revoke all on function public.cgl_phone_scan(text,uuid,text,uuid,text,text) from public,anon;
grant execute on function public.cgl_phone_scan(text,uuid,text,uuid,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
