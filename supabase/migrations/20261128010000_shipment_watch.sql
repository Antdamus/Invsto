-- Physical label verification identifies the package; only the carrier can confirm acceptance.
create table public.shipment_watch_settings (
 singleton boolean primary key default true check(singleton), enabled boolean not null default false,
 secret_id uuid, webhook_token text not null default gen_random_uuid()::text||gen_random_uuid()::text,
 webhook_id text, monthly_limit integer not null default 1000 check(monthly_limit between 1 and 10000),
 business_days integer not null default 1 check(business_days between 1 and 5),
 dispatch_token uuid, lease_until timestamptz, claimed boolean not null default false,
 last_run_at timestamptz,last_error text,configured_by uuid references auth.users(id),configured_at timestamptz
);
insert into public.shipment_watch_settings(singleton) values(true);
create table public.shipment_watch_packages (
 id uuid primary key default gen_random_uuid(), tracking_number text not null,carrier text,
 packed_at timestamptz not null, due_at timestamptz not null,created_by uuid references auth.users(id),
 registered_at timestamptz,registration_attempt_at timestamptz,registration_month date,
 next_check_at timestamptz not null default now(),last_checked_at timestamptz,last_error text,
 carrier_status text not null default 'UNKNOWN',status_at timestamptz,status_details text,
 accepted_at timestamptz,delivered_at timestamptz,stopped_at timestamptz,stop_reason text,
 updated_at timestamptz not null default now()
);
create index shipment_watch_tracking on public.shipment_watch_packages(tracking_number,packed_at desc);
create index shipment_watch_queue on public.shipment_watch_packages(next_check_at) where stopped_at is null and delivered_at is null;
create index shipment_watch_budget on public.shipment_watch_packages(registration_month) where registration_attempt_at is not null;
create table public.shipment_watch_items (
 package_id uuid not null references public.shipment_watch_packages(id),session_id uuid not null references public.shipping_label_scan_sessions(id),
 line_id text not null,platform text not null,order_id text,order_number text,buyer text,customer text,title text,
 quantity integer not null,closed_at timestamptz not null,label_refs jsonb not null default '[]',
 primary key(session_id,line_id),check(platform in('ebay','tiktok','whatnot'))
);
create index shipment_watch_items_package on public.shipment_watch_items(package_id);
create table public.shipment_watch_events (
 id bigint generated always as identity primary key,package_id uuid not null references public.shipment_watch_packages(id),
 created_at timestamptz not null default now(),kind text not null,details text not null,actor_id uuid references auth.users(id)
);
create index shipment_watch_events_package on public.shipment_watch_events(package_id,created_at desc);
alter table public.shipment_watch_settings enable row level security;
alter table public.shipment_watch_packages enable row level security;
alter table public.shipment_watch_items enable row level security;
alter table public.shipment_watch_events enable row level security;
revoke all on public.shipment_watch_settings,public.shipment_watch_packages,public.shipment_watch_items,public.shipment_watch_events from public,anon,authenticated;
grant all on public.shipment_watch_settings,public.shipment_watch_packages,public.shipment_watch_items,public.shipment_watch_events to service_role;
grant usage,select on sequence public.shipment_watch_events_id_seq to service_role;

create function public.shipment_watch_due(_packed timestamptz,_days integer) returns timestamptz
language plpgsql immutable set search_path='' as $$
declare d date:=(_packed at time zone 'America/New_York')::date;n integer:=0;
begin
 while n<_days loop d:=d+1;if extract(isodow from d)<6 then n:=n+1;end if;end loop;
 return (d+time '20:00') at time zone 'America/New_York';
end$$;
create function public.shipment_watch_carrier(_tracking text) returns text
language sql immutable set search_path='' as $$
 select case when _tracking ~ '^9[0-9]{21}$' or _tracking ~ '^[A-Z]{2}[0-9]{9}US$' then 'usps'
 when _tracking ~ '^1Z[A-Z0-9]{16}$' then 'ups' else null end
$$;

create function public.watch_verified_shipment() returns trigger
language plpgsql security definer set search_path='' as $$
declare p public.shipment_watch_packages;s public.shipping_label_scan_sessions;days integer;refs jsonb;
begin
 if new.consumed_at is null or old.consumed_at is not null then return new;end if;
 select * into s from public.shipping_label_scan_sessions where id=new.session_id;
 -- Serialize a package shared by multiple lines, sessions, or simultaneous workers.
 perform pg_advisory_xact_lock(hashtextextended('shipment-watch:'||new.matched_tracking,0));
 select * into p from public.shipment_watch_packages where tracking_number=new.matched_tracking
  and packed_at>=new.consumed_at-interval '90 days' order by packed_at desc limit 1;
 if not found then
  select business_days into days from public.shipment_watch_settings where singleton;
  insert into public.shipment_watch_packages(tracking_number,carrier,packed_at,due_at,created_by)
   values(new.matched_tracking,public.shipment_watch_carrier(new.matched_tracking),new.consumed_at,public.shipment_watch_due(new.consumed_at,days),s.owner_id) returning * into p;
  insert into public.shipment_watch_events(package_id,kind,details,actor_id) values(p.id,'packed','Physical label matched; items closed. Waiting for carrier tracking.',s.owner_id);
 end if;
 select coalesce(jsonb_agg(x->>'ref'),'[]') into refs from jsonb_array_elements(new.context->'labels') x where x->>'tracking'=new.matched_tracking;
 insert into public.shipment_watch_items(package_id,session_id,line_id,platform,order_id,order_number,buyer,customer,title,quantity,closed_at,label_refs)
 values(p.id,s.id,new.line_id,s.platform,new.context->>'order_id',new.context->>'order_number',new.context->>'buyer',new.context->>'customer',new.context->>'title',greatest(coalesce(new.completed_quantity,1),1),new.consumed_at,refs)
 on conflict(session_id,line_id) do nothing;
 return new;
end$$;
create trigger shipment_watch_after_close after update of consumed_at on public.shipping_label_scan_checks for each row execute function public.watch_verified_shipment();

create function public.shipment_watch_state(p public.shipment_watch_packages) returns text
language sql stable set search_path='' as $$
 select case when p.stopped_at is not null then 'stopped' when p.delivered_at is not null then 'delivered'
 when p.carrier_status in('RETURNED','FAILURE') then 'exception'
 when p.accepted_at is not null then 'moving'
 when p.carrier is null then 'needs_carrier'
 when p.last_checked_at is null then 'unverified'
 when p.last_error is not null or p.last_checked_at<now()-interval '12 hours' or p.carrier_status='UNKNOWN' then 'unavailable'
 when p.carrier_status='PRE_TRANSIT' and p.due_at<=now() then 'overdue'
 else 'awaiting' end
$$;

create function public.shipment_watch_list(_filter text default 'active',_search text default '',_offset integer default 0,_platform text default 'all') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;settings public.shipment_watch_settings;admin boolean;
begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then raise exception 'Inventory staff access required' using errcode='42501';end if;
 select * into settings from public.shipment_watch_settings where singleton;
 admin:=exists(select 1 from public.employees where user_id=auth.uid() and role='admin' and active is distinct from false);
 with packages as materialized (
  select p.*,public.shipment_watch_state(p) state,
   (select jsonb_agg(to_jsonb(i) order by i.closed_at,i.order_number) from public.shipment_watch_items i where i.package_id=p.id) items
  from public.shipment_watch_packages p
  where (_platform='all' or exists(select 1 from public.shipment_watch_items i where i.package_id=p.id and i.platform=_platform))
  and (coalesce(_search,'')='' or p.tracking_number ilike '%'||left(_search,120)||'%' or p.id::text=_search
   or exists(select 1 from public.shipment_watch_items i where i.package_id=p.id and concat_ws(' ',i.order_number,i.buyer,i.customer) ilike '%'||left(_search,120)||'%'))
 ), filtered as (select * from packages where _filter='all' or (_filter='active' and state not in('delivered','stopped')) or (_filter='verification' and state in('unavailable','unverified','needs_carrier')) or state=_filter)
 select jsonb_build_object('total',(select count(*) from filtered),
  'counts',(select coalesce(jsonb_object_agg(state,n),'{}') from(select state,count(*) n from packages group by state)c),
  'packages',coalesce((select jsonb_agg(to_jsonb(r) order by r.due_at,r.id) from(select * from filtered order by due_at,id limit 40 offset greatest(coalesce(_offset,0),0))r),'[]'),
  'settings',jsonb_build_object('enabled',settings.enabled,'connected',settings.secret_id is not null,'monthly_limit',settings.monthly_limit,'business_days',settings.business_days,
   'used_this_month',(select count(*) from public.shipment_watch_packages where registration_month=date_trunc('month',now())::date),
   'last_run_at',settings.last_run_at,'last_error',settings.last_error,'can_control',admin)) into result;
 return result;
end$$;

create function public.shipment_watch_action(_id uuid,_action text,_text text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare p public.shipment_watch_packages;
begin
 if auth.uid() is null or not coalesce(public.can_manage_inventory(),false) then raise exception 'Inventory staff access required' using errcode='42501';end if;
 select * into p from public.shipment_watch_packages where id=_id for update;
 if not found then raise exception 'Package not found';end if;
 if _action='note' then
  if length(trim(_text)) not between 1 and 2000 then raise exception 'Enter a note (up to 2000 characters)';end if;
  insert into public.shipment_watch_events(package_id,kind,details,actor_id) values(_id,'note',trim(_text),auth.uid());
 elsif _action in('stop','carrier') then
  if not exists(select 1 from public.employees where user_id=auth.uid() and role='admin' and active is distinct from false) then raise exception 'Administrator access required';end if;
  if _action='stop' then
   if length(trim(_text)) not between 5 and 500 then raise exception 'Explain why monitoring should stop';end if;
   update public.shipment_watch_packages set stopped_at=now(),stop_reason=trim(_text) where id=_id;
   insert into public.shipment_watch_events(package_id,kind,details,actor_id) values(_id,'stopped',trim(_text),auth.uid());
  else
   if _text not in('usps','ups','fedex','dhl_express') or _text is null then raise exception 'Choose a supported carrier';end if;
   if p.registration_attempt_at is not null then raise exception 'Tracking has already been registered; carrier cannot be changed';end if;
   update public.shipment_watch_packages set carrier=_text,next_check_at=now() where id=_id;
   insert into public.shipment_watch_events(package_id,kind,details,actor_id) values(_id,'carrier','Carrier confirmed: '||_text,auth.uid());
  end if;
 elsif _action<>'read' then raise exception 'Unknown action';end if;
 return coalesce((select jsonb_agg(to_jsonb(e) order by created_at desc,id desc) from(select * from public.shipment_watch_events where package_id=_id order by created_at desc,id desc limit 100)e),'[]');
end$$;

-- Preserve every existing notification kind, including types added by other modules.
do $$declare c record;begin
 for c in select conname,pg_get_constraintdef(oid) def from pg_constraint where conrelid='public.task_notifications'::regclass and contype='c' and pg_get_constraintdef(oid) like '%notification_type%' loop
  execute format('alter table public.task_notifications drop constraint %I',c.conname);
  execute format('alter table public.task_notifications add constraint %I check ((%s) or notification_type=''shipment_watch_alert'')',c.conname,substring(c.def from 8 for length(c.def)-8));
 end loop;
end$$;
create unique index shipment_watch_notice_once on public.task_notifications(recipient_user_id,task_id,notification_type) where notification_type='shipment_watch_alert';
create function public.shipment_watch_alerts() returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into public.task_notifications(recipient_user_id,source,task_id,notification_type,title,body,priority,metadata)
 select distinct e.user_id,'order',p.id,'shipment_watch_alert',
  case when public.shipment_watch_state(p)='overdue' then 'Closed package has no carrier scan' when public.shipment_watch_state(p)='exception' then 'Carrier reported a shipment problem' else 'Closed package needs a tracking check' end,
  'Tracking '||p.tracking_number||'. '||case when public.shipment_watch_state(p)='overdue' then 'The carrier still reports pre-transit after the handoff deadline.' else 'Open Shipment Watch to review the package and tracking status.' end,
  'high',jsonb_build_object('shipment_id',p.id,'state',public.shipment_watch_state(p))
 from public.shipment_watch_packages p join public.employees e on e.active is distinct from false and (e.role='admin' or e.user_id=p.created_by)
 where e.user_id is not null and p.stopped_at is null and p.delivered_at is null
 and (public.shipment_watch_state(p) in('overdue','exception') or (p.accepted_at is null and p.due_at<=now() and public.shipment_watch_state(p) in('unavailable','unverified','needs_carrier')))
 on conflict(recipient_user_id,task_id,notification_type) where notification_type='shipment_watch_alert'
 do update set title=excluded.title,body=excluded.body,metadata=excluded.metadata,read_at=null,created_at=now()
 where task_notifications.metadata->>'state' is distinct from excluded.metadata->>'state';
 update public.task_notifications n set read_at=coalesce(n.read_at,now()),metadata=n.metadata||'{"resolved":true}'::jsonb
 from public.shipment_watch_packages p where n.notification_type='shipment_watch_alert' and n.task_id=p.id
 and (p.stopped_at is not null or p.delivered_at is not null or (p.accepted_at is not null and p.carrier_status not in('RETURNED','FAILURE')));
end$$;
do $$declare definition text;begin
 definition:=pg_get_functiondef('public.notification_inbox(text,text,integer)'::regprocedure);
 definition:=replace(definition,'n.notification_type=''customer_issue_sync'' then ''system''','n.notification_type in(''customer_issue_sync'',''shipment_watch_alert'') then ''system''');
 execute definition;
end$$;

create function public.shipment_watch_apply(_id uuid,_event jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare p public.shipment_watch_packages;ts timestamptz;accept_ts timestamptz;delivery_ts timestamptz;st text;
begin
 select * into p from public.shipment_watch_packages where id=_id for update;
 if not found or p.stopped_at is not null then return;end if;
 if _event->>'tracking_number' is distinct from p.tracking_number or _event->>'carrier' is distinct from p.carrier then raise exception 'Tracking identity mismatch';end if;
 ts:=(_event->>'status_at')::timestamptz;st:=_event->>'status';
 if st is null or st not in('PRE_TRANSIT','TRANSIT','DELIVERED','RETURNED','FAILURE','UNKNOWN') then raise exception 'Invalid carrier status';end if;
 if ts>now()+interval '1 day' or ts<p.packed_at-interval '30 days' then
  update public.shipment_watch_packages set last_checked_at=now(),last_error='Carrier dates do not match this shipment. Review the tracking number.',next_check_at=now()+interval '6 hours' where id=_id;return;
 end if;
 accept_ts:=(_event->>'accepted_at')::timestamptz;delivery_ts:=(_event->>'delivered_at')::timestamptz;
 if accept_ts<p.packed_at-interval '30 days' or accept_ts>now()+interval '1 day' then accept_ts:=null;end if;
 if delivery_ts<p.packed_at-interval '30 days' or delivery_ts>now()+interval '1 day' then delivery_ts:=null;end if;
 if p.status_at is null or ts>=p.status_at or (ts is null and p.status_at is null) then
  if st is distinct from p.carrier_status or ts is distinct from p.status_at then
   insert into public.shipment_watch_events(package_id,kind,details) values(_id,'carrier',st||': '||left(coalesce(_event->>'details',''),500));
  end if;
  update public.shipment_watch_packages set carrier_status=st,status_at=ts,status_details=left(_event->>'details',500),
   accepted_at=coalesce(p.accepted_at,accept_ts),delivered_at=coalesce(p.delivered_at,delivery_ts),updated_at=now() where id=_id;
 end if;
 update public.shipment_watch_packages set last_checked_at=now(),last_error=null,next_check_at=now()+interval '6 hours' where id=_id;
end$$;

create function public.shipment_watch_claim(_token uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update public.shipment_watch_settings set claimed=true where singleton and dispatch_token=_token and lease_until>now() and not claimed;
 return found;
end$$;
create function public.shipment_watch_jobs() returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.shipment_watch_settings;p public.shipment_watch_packages;used integer;rows jsonb:='[]';mode text;
begin
 select * into s from public.shipment_watch_settings where singleton for update;
 if not s.enabled or s.secret_id is null then return rows;end if;
 select count(*) into used from public.shipment_watch_packages where registration_month=date_trunc('month',now())::date;
 for p in select * from public.shipment_watch_packages where stopped_at is null and delivered_at is null and carrier is not null and next_check_at<=now()
  and packed_at>now()-interval '90 days' order by next_check_at limit 15 for update skip locked loop
  mode:='poll';
  if p.registration_attempt_at is null then
   if used>=s.monthly_limit then
    update public.shipment_watch_packages set last_error='Monthly tracking limit reached. An administrator can review the limit.',next_check_at=now()+interval '6 hours' where id=p.id;continue;
   end if;
   mode:='register';used:=used+1;
   update public.shipment_watch_packages set registration_attempt_at=now(),registration_month=date_trunc('month',now())::date where id=p.id;
  end if;
  update public.shipment_watch_packages set next_check_at=now()+interval '10 minutes' where id=p.id;
  rows:=rows||jsonb_build_array(jsonb_build_object('id',p.id,'tracking_number',p.tracking_number,'carrier',p.carrier,'mode',mode,'packed_at',p.packed_at));
 end loop;
 return rows;
end$$;

-- All internal functions are inaccessible to browser sessions.
revoke all on function public.shipment_watch_due(timestamptz,integer),public.shipment_watch_carrier(text),public.watch_verified_shipment(),public.shipment_watch_state(public.shipment_watch_packages),public.shipment_watch_alerts(),public.shipment_watch_apply(uuid,jsonb),public.shipment_watch_claim(uuid),public.shipment_watch_jobs() from public,anon,authenticated;
grant execute on function public.shipment_watch_alerts(),public.shipment_watch_apply(uuid,jsonb),public.shipment_watch_claim(uuid),public.shipment_watch_jobs() to service_role;
revoke all on function public.shipment_watch_list(text,text,integer,text),public.shipment_watch_action(uuid,text,text) from public,anon;
grant execute on function public.shipment_watch_list(text,text,integer,text),public.shipment_watch_action(uuid,text,text) to authenticated;
