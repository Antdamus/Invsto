create function public.shipment_watch_credentials() returns jsonb
language sql security definer set search_path='' as $$
 select jsonb_build_object('key',v.decrypted_secret,'webhook_token',s.webhook_token,'webhook_id',s.webhook_id,'enabled',s.enabled)
 from public.shipment_watch_settings s left join vault.decrypted_secrets v on v.id=s.secret_id where s.singleton
$$;
create function public.shipment_watch_connect(_key text,_actor uuid) returns void
language plpgsql security definer set search_path='' as $$
declare s public.shipment_watch_settings;sid uuid;
begin
 if not exists(select 1 from public.employees where user_id=_actor and role='admin' and active is distinct from false) then raise exception 'Administrator access required';end if;
 select * into s from public.shipment_watch_settings where singleton for update;
 if s.secret_id is null then
  select vault.create_secret(_key,'invsto_shippo_tracking','Shippo live tracking API key; service access only') into sid;
 else
  perform vault.update_secret(s.secret_id,_key);sid:=s.secret_id;
 end if;
 update public.shipment_watch_settings set secret_id=sid,configured_by=_actor,configured_at=now(),last_error=null where singleton;
end$$;
create function public.dispatch_shipment_watch() returns void
language plpgsql security definer set search_path='' as $$
declare s public.shipment_watch_settings;token uuid;
begin
 perform public.shipment_watch_alerts();
 select * into s from public.shipment_watch_settings where singleton for update skip locked;
 if not found or not s.enabled or s.secret_id is null or s.lease_until>now() then return;end if;
 token:=gen_random_uuid();
 update public.shipment_watch_settings set dispatch_token=token,claimed=false,lease_until=now()+interval '4 minutes' where singleton;
 perform net.http_post(url:='https://byhytmarmigalvawkedi.supabase.co/functions/v1/shipment-watch',
  headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('worker_token',token),timeout_milliseconds:=120000);
end$$;
create function public.shipment_watch_control(_enabled boolean,_limit integer,_days integer) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.employees where user_id=auth.uid() and role='admin' and active is distinct from false) then raise exception 'Administrator access required' using errcode='42501';end if;
 if _enabled is null or _limit is null or _days is null then raise exception 'Complete all settings';end if;
 if _enabled and not exists(select 1 from public.shipment_watch_settings where singleton and secret_id is not null) then raise exception 'Connect Shippo first';end if;
 update public.shipment_watch_settings set enabled=_enabled,monthly_limit=_limit,business_days=_days where singleton;
 -- Policy changes apply only to future packing; preserve the deadline workers saw.
 if _enabled then perform public.dispatch_shipment_watch();end if;
end$$;
revoke all on function public.shipment_watch_credentials(),public.shipment_watch_connect(text,uuid),public.dispatch_shipment_watch() from public,anon,authenticated;
grant execute on function public.shipment_watch_credentials(),public.shipment_watch_connect(text,uuid),public.dispatch_shipment_watch() to service_role;
revoke all on function public.shipment_watch_control(boolean,integer,integer) from public,anon;
grant execute on function public.shipment_watch_control(boolean,integer,integer) to authenticated;
select cron.schedule('invsto-shipment-watch','* * * * *','select public.dispatch_shipment_watch();');
