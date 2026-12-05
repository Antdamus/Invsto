begin;
-- An explicit report-page check refreshes today's sources even when their
-- normal timer is not due. Repeated clicks cannot steal a running check.
create function public.request_live_ebay_performance_check() returns void
language plpgsql security definer set search_path='' as $$
begin
 perform public.require_ebay_health_admin();
 if not exists(select from public.ebay_health_config where coverage_start is not null)
 then raise exception 'Performance report is not set up.';end if;
 insert into public.ebay_health_jobs as j(kind,id,manual_requested)
 select k.kind,k.id,now() from (values
  ('cases','register'),('orders',date_trunc('week',now() at time zone 'America/Los_Angeles')::date::text)) k(kind,id)
 on conflict(kind,id) do update set due=least(j.due,now()),manual_requested=now()
 where coalesce(j.lease_until,'-infinity')<now() and coalesce(j.manual_requested,'-infinity')<now()-interval '3 minutes';
end$$;
revoke all on function public.request_live_ebay_performance_check() from public,anon;
grant execute on function public.request_live_ebay_performance_check() to authenticated;
commit;
notify pgrst,'reload schema';
