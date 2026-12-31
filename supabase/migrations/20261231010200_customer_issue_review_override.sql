begin;
set local lock_timeout='3s';
set local statement_timeout='60s';

-- A local administrative archive is independent of the provider lifecycle.
-- Keep the decision outside raw_payload, which the importer replaces/merges.
alter table public.ebay_return_cases add column review_override_at timestamptz;

create function public.protect_customer_issue_review_override() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.review_override_at is not null then
   raise exception 'Review overrides must use the administrator action' using errcode='42501';
  end if;
  return new;
 end if;
 if old.review_override_at is not null then
  new.review_override_at:=old.review_override_at;
  new.status:='closed';
  new.closed_at:=old.closed_at;
  new.history_archived_at:=old.history_archived_at;
  new.history_managed:=true;
  new.history_update_pending:=false;
  new.provider_action_required:=false;
 elsif new.review_override_at is not null then
  if current_user in ('anon','authenticated','service_role') then
   raise exception 'Review overrides must use the administrator action' using errcode='42501';
  end if;
  new.status:='closed';
  new.closed_at:=new.review_override_at;
  new.history_archived_at:=new.review_override_at;
  new.history_managed:=true;
  new.history_update_pending:=false;
  new.provider_action_required:=false;
 end if;
 return new;
end $$;
create trigger protect_customer_issue_review_override before insert or update on public.ebay_return_cases
 for each row execute function public.protect_customer_issue_review_override();

-- Serialize new/changed active follow-ups with the archive transaction. In-flight
-- syncs that read the pre-archive state must not restore cancelled work or add it.
create function public.protect_customer_issue_override_tasks() returns trigger
language plpgsql security definer set search_path='' as $$
declare archived timestamptz;
begin
 if new.status in ('resolved','cancelled','closed','approved_by_admin') then return new;end if;
 select review_override_at into archived from public.ebay_return_cases where id=new.return_case_id for update;
 if archived is not null then
  raise exception 'This return was archived by an administrator; no active follow-up may be added';
 end if;
 return new;
end $$;
create trigger protect_customer_issue_override_tasks before insert or update of status,return_case_id on public.ebay_return_tasks
 for each row execute function public.protect_customer_issue_override_tasks();
revoke all on function public.protect_customer_issue_review_override(),public.protect_customer_issue_override_tasks() from public,anon,authenticated;

-- Reconciliation is also called directly by the worker. Exit before it can
-- create an action cycle or publish a new review notification for an override.
do $$
declare src text;
begin
 src:=pg_get_functiondef('public.reconcile_customer_issue_action(uuid)'::regprocedure);
 if strpos(src,'if not found or c.synced_at is null')=0 then
  raise exception 'Customer issue reconciliation changed; review archive override migration';
 end if;
 execute replace(src,'if not found or c.synced_at is null','if not found or c.review_override_at is not null or c.synced_at is null');
end $$;

-- Preserve every event action added by the production migrations, including
-- final_review. Do not replace the existing constraint with an old enum.
do $$
declare rule text;
begin
 select pg_get_constraintdef(oid) into rule from pg_constraint where conrelid='public.ebay_return_events'::regclass and conname='ebay_return_events_action_check';
 if rule is null or rule not like 'CHECK (%' then raise exception 'Return event action constraint not found';end if;
 alter table public.ebay_return_events drop constraint ebay_return_events_action_check;
 execute 'alter table public.ebay_return_events add constraint ebay_return_events_action_check check (action=''review_override_archive'' or ('||substring(rule from 7)||'))';
end $$;
-- Staff can append ordinary case events, but cannot impersonate this RPC's audit.
create policy customer_issue_override_audit_rpc_only on public.ebay_return_events
 as restrictive for insert to authenticated with check(action<>'review_override_archive');

-- Prevent resubmitting an overridden return for approval, even from a stale
-- tab. The case lock serializes review updates with the override transaction.
create function public.protect_customer_issue_override_reviews() returns trigger
language plpgsql security definer set search_path='' as $$
declare archived timestamptz;
begin
 if new.status not in ('pending','changes_requested') then return new;end if;
 select review_override_at into archived from public.ebay_return_cases where id=new.return_case_id for update;
 if archived is not null then raise exception 'This return was archived by an administrator; final review cannot be reopened';end if;
 return new;
end $$;
create trigger protect_customer_issue_override_reviews before insert or update of status,return_case_id on public.customer_return_reviews
 for each row execute function public.protect_customer_issue_override_reviews();
revoke all on function public.protect_customer_issue_override_reviews() from public,anon,authenticated;

-- The newer production History workflow deliberately reopens normal cases
-- when eBay information or messages change. Only override-marked cases are
-- exempt. Keep normal cases' behavior and avoid false "returned from History"
-- audit events as well as suppressing any attempt to create follow-up work.
do $$
declare src text; needle text;
begin
 src:=pg_get_functiondef('public.reopen_customer_issue_for_update(uuid,text)'::regprocedure);
 needle:='if not found or c.history_archived_at is null';
 if strpos(src,needle)=0 then raise exception 'History reopening definition changed; review archive override migration';end if;
 execute replace(src,needle,'if not found or c.review_override_at is not null or c.history_archived_at is null');
 src:=pg_get_functiondef('public.archive_finalized_customer_issue_internal(uuid,boolean)'::regprocedure);
 needle:='if not found then return jsonb_build_object(''id'',_case_id,''archived'',false,''reason'',''Case not found'');end if;';
 if strpos(src,needle)=0 then raise exception 'Automatic History archive definition changed; review archive override migration';end if;
 execute replace(src,needle,needle||' if c.review_override_at is not null then return jsonb_build_object(''id'',c.id,''archived'',false,''reason'',''Administrator override retained'');end if;');
end $$;

create function public.override_customer_issue_review(_case_id uuid,_expected_updated_at timestamptz,_expected_tasks jsonb,_expected_review_version uuid,_confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 c public.ebay_return_cases;
 t public.ebay_return_tasks;
 r public.customer_return_reviews;
 actor uuid:=auth.uid();
 actor_email text;
 stamp timestamptz:=now();
 snapshot jsonb;
 expected jsonb;
 total int:=0;
 outcome constant text:='Administrator overrode the outstanding review for an already refunded return and archived the case. No refund or inventory change was made.';
begin
 -- Use the authenticated account's email, not user-editable profile metadata
 -- or an email supplied in the request. Require an active administrator too.
 select lower(u.email) into actor_email from auth.users u where u.id=actor;
 if actor is null or coalesce(actor_email,'') not in ('jmunozbme@gmail.com','yairensoto@gmail.com')
  or lower(coalesce(auth.jwt()->>'email',''))<>actor_email
  or not exists(select 1 from public.employees e where e.user_id=actor and e.active and e.role='admin')
  or not coalesce(public.can_access_post_order_issues(),false)
 then raise exception 'Only an authorized administrator may override return review' using errcode='42501';end if;
 if _confirmed is distinct from true then raise exception 'Confirm the review override before archiving';end if;
 select * into c from public.ebay_return_cases where id=_case_id for update;
 if not found then raise exception 'Case not found';end if;
 if c.review_override_at is not null then
  return jsonb_build_object('case_id',c.id,'status','closed','already_archived',true);
 end if;
 if c.updated_at is distinct from _expected_updated_at then raise exception 'This case changed. Refresh it before overriding review';end if;
 if c.source_lane is distinct from 'return' or c.issue_kind is distinct from 'return' or c.status is distinct from 'needs_review'
  or c.ebay_return_id is null or public.customer_issue_return_refund(c.source_lane,c.ebay_return_id,c.ebay_status,c.raw_payload) is distinct from 'refunded'
 then raise exception 'Only fully refunded returns that still need review may be overridden';end if;
 select * into r from public.customer_return_reviews where return_case_id=c.id for update;
 if not found or r.status not in ('pending','changes_requested') then raise exception 'This return is not awaiting final review';end if;
 if r.version is distinct from _expected_review_version then raise exception 'The final review changed. Refresh the case before overriding review';end if;
 perform 1 from public.ebay_return_tasks where return_case_id=c.id order by id for update;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at) order by id),'[]'::jsonb) into snapshot
 from public.ebay_return_tasks where return_case_id=c.id and status not in ('resolved','cancelled','closed','approved_by_admin');
 if jsonb_typeof(_expected_tasks) is distinct from 'array' then raise exception 'Refresh the case to review its follow-ups';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'updated_at',s.updated_at) order by s.id),'[]'::jsonb) into expected
 from jsonb_to_recordset(_expected_tasks) as s(id uuid,updated_at timestamptz);
 if expected is distinct from snapshot then raise exception 'The follow-ups changed. Refresh the case before overriding review';end if;
 for t in select * from public.ebay_return_tasks where return_case_id=c.id and status not in ('resolved','cancelled','closed','approved_by_admin') order by id loop
  update public.ebay_return_tasks set status='cancelled',resolved_at=stamp,resolved_by=actor,resolved_by_email=actor_email,
   resolution_notes=outcome,updated_at=stamp,metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('review_override_archive',jsonb_build_object('at',stamp,'by',actor,'previous_status',t.status)) where id=t.id;
  insert into public.ebay_return_task_events(task_id,return_case_id,action,old_status,new_status,notes,signed_by,signed_by_email,payload)
  values(t.id,c.id,'cancelled',t.status,'cancelled',outcome,actor,actor_email,jsonb_build_object('source','customer_issue_review_override','previous_task',to_jsonb(t)));
  total:=total+1;
 end loop;
 -- Retain the original handoff and reviewer assignment. Record approval as
 -- an explicit administrator bypass, rather than a physical inspection.
 update public.customer_return_reviews set status='approved',reviewed_by=actor,reviewed_by_email=actor_email,
  reviewed_at=stamp,review_note=concat_ws(chr(10)||chr(10),nullif(review_note,''),outcome),version=gen_random_uuid(),updated_at=stamp
 where return_case_id=c.id;
 update public.ebay_return_cases set status='closed',review_override_at=stamp,closed_at=stamp,provider_action_required=false,
  history_managed=true,history_archived_at=stamp,history_update_pending=false,history_snapshot=public.customer_issue_history_snapshot(c),updated_at=stamp where id=c.id;
 insert into public.ebay_return_events(return_case_id,order_id,action,notes,signed_by,signed_by_email,created_at,payload)
 values(c.id,c.order_id,'review_override_archive',outcome,actor,actor_email,stamp,jsonb_build_object('source','customer_issue_review_override','previous_status',c.status,'new_status','closed','ebay_status',c.ebay_status,'confirmed_refunded',true,'previous_review',to_jsonb(r),'new_review_status','approved','closed_tasks',total,'refund_changed',false,'inventory_changed',false));
 return jsonb_build_object('case_id',c.id,'status','closed','closed_tasks',total,'already_archived',false);
end $$;
revoke all on function public.override_customer_issue_review(uuid,timestamptz,jsonb,uuid,boolean) from public,anon,service_role;
grant execute on function public.override_customer_issue_review(uuid,timestamptz,jsonb,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
