begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

-- The next opening uniquely identifies a closed period, even across DST.
create function public.ebay_triage_reopens_at(_at timestamptz) returns timestamptz
language sql stable strict set search_path='' as $$
  with local_time as (select _at at time zone 'America/New_York' t),
  day_to_check as (
    select case when extract(isodow from t) <= 5 and t::time >= time '10:00' and t::time < time '19:00'
                then null else t::date + (t::time >= time '19:00')::int end d from local_time
  )
  select (d + case extract(isodow from d) when 6 then 2 when 7 then 1 else 0 end + time '10:00')
         at time zone 'America/New_York' from day_to_check
$$;

alter table public.ebay_conversation_messages add column is_automated_ack boolean not null default false;

-- One work item per conversation. A new inbound or task change invalidates any
-- in-flight classification. Only a newly imported inbound can authorize a send.
create table public.ebay_triage_state (
  conversation_id uuid primary key references public.ebay_conversations(id) on delete cascade,
  manual_important boolean,
  auto_important boolean not null default false,
  urgent boolean not null default false,
  needs_review boolean not null default false,
  reason text,
  classified_at timestamptz,
  candidate_id uuid references public.ebay_conversation_messages(id) on delete set null,
  next_scan_at timestamptz,
  claim_token uuid unique,
  attempts integer not null default 0
);
create index ebay_triage_due on public.ebay_triage_state(next_scan_at) where next_scan_at is not null;

create table public.ebay_triage_actions (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.ebay_conversations(id) on delete cascade,
  message_id uuid references public.ebay_conversation_messages(id) on delete set null,
  action text not null,
  detail text not null,
  category text,
  action_required boolean,
  important boolean,
  urgent boolean,
  attempt integer,
  actor_id uuid,
  created_at timestamptz not null default clock_timestamp()
);
create index ebay_triage_actions_chat on public.ebay_triage_actions(conversation_id,id desc);

-- Independent from human draft/send attempts, read receipts and task workflow.
create table public.ebay_triage_receipts (
  conversation_id uuid not null references public.ebay_conversations(id) on delete cascade,
  reopens_at timestamptz not null,
  message_id uuid not null references public.ebay_conversation_messages(id) on delete cascade,
  token uuid not null unique,
  status text not null check (status in ('sending','sent','failed','uncertain')),
  started_at timestamptz not null,
  sent_at timestamptz,
  provider_id text,
  attempt integer not null,
  primary key(conversation_id,reopens_at)
);
create index ebay_triage_pending_send on public.ebay_triage_receipts(started_at) where status='sending';
alter table public.ebay_triage_state enable row level security;
alter table public.ebay_triage_actions enable row level security;
alter table public.ebay_triage_receipts enable row level security;
revoke all on public.ebay_triage_state,public.ebay_triage_actions,public.ebay_triage_receipts from public,anon,authenticated;
grant select(conversation_id,manual_important,auto_important,urgent,reason,classified_at,needs_review) on public.ebay_triage_state to authenticated,service_role;
grant select on public.ebay_triage_actions to authenticated;
create policy triage_state_staff on public.ebay_triage_state for select to authenticated using ((select public.can_access_email_triage()));
create policy triage_actions_staff on public.ebay_triage_actions for select to authenticated using ((select public.can_access_email_triage()));

create function public.set_ebay_triage_importance(_conversation_id uuid, _important boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or public.can_access_email_triage() is not true then
    raise exception 'Email triage access required' using errcode='42501';
  end if;
  insert into public.ebay_triage_state(conversation_id,manual_important) values(_conversation_id,_important)
    on conflict(conversation_id) do update set manual_important=excluded.manual_important;
  insert into public.ebay_triage_actions(conversation_id,action,detail,important,actor_id)
    values(_conversation_id,'manual',case when _important then 'Marked important' when not _important then 'Removed importance'
      else 'Restored automatic priority' end,_important,auth.uid());
end $$;
revoke all on function public.set_ebay_triage_importance(uuid,boolean) from public,anon;
grant execute on function public.set_ebay_triage_importance(uuid,boolean) to authenticated;

-- Use the same conversation keys, removed-history rule and completion states
-- as the task workspace. No contact information, photos or internal notes.
create index if not exists ebay_triage_followups on public.customer_followups((source_context->>'conversation_id')) where channel='ebay';

create function public.ebay_triage_tasks(_id uuid) returns jsonb
language sql stable set search_path='' as $$
  with linked as (
    select 'team' kind, to_jsonb(t) task from public.team_tasks t
      where t.metadata->>'source' in ('ebay_conversation_message','buyer_followup')
        and t.metadata->>'conversation_id'=_id::text and t.metadata->>'history_removed_at' is null
    union all
    select 'order',to_jsonb(t) from public.ebay_order_tasks t where t.metadata ? 'conversation_id'
        and t.metadata->>'conversation_id'=_id::text and t.metadata->>'history_removed_at' is null
    union all
    select f.kind,to_jsonb(f) from public.customer_followups f
      where f.channel='ebay' and f.source_context->>'conversation_id'=_id::text
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'title',left(task->>'title',240),
    'status',task->>'status','priority',task->>'priority','due',task->>'due_at',
    'open',coalesce(task->>'status','') not in ('resolved','cancelled','approved_by_admin','approved_for_shipping','shipped_completed','closed'))),'[]')
  from linked
$$;

create function public.enqueue_ebay_triage_message() returns trigger
language plpgsql security definer set search_path='' as $$
declare candidate uuid;
begin
  if tg_op='UPDATE' and old.direction='inbound' and old.message_body is not distinct from new.message_body
    and old.subject is not distinct from new.subject and old.created_at_ebay is not distinct from new.created_at_ebay then return new; end if;
  if new.last_sync_run_id is not null and exists(
    select 1 from public.ebay_message_sync_runs where id=new.last_sync_run_id and run_type in ('backfill','replay')
  ) then return new; end if;
  -- A detail page can arrive in either order, and a backfill is not new mail.
  select m.id into candidate from public.ebay_conversation_messages m
    where m.conversation_id=new.conversation_id and m.direction='inbound'
    order by coalesce(m.created_at_ebay,m.created_at) desc,m.created_at desc,m.id desc limit 1;
  insert into public.ebay_triage_state as s(conversation_id,candidate_id,next_scan_at)
    values(new.conversation_id,case when candidate=new.id then candidate end,now())
    on conflict(conversation_id) do update set
      candidate_id=case when candidate=new.id then candidate else s.candidate_id end,
      next_scan_at=now(),claim_token=null,attempts=0;
  return new;
end $$;
create trigger enqueue_ebay_triage after insert or update on public.ebay_conversation_messages
  for each row when (new.direction='inbound' and new.conversation_type='FROM_MEMBERS')
  execute function public.enqueue_ebay_triage_message();

create function public.enqueue_ebay_triage_task() returns trigger
language plpgsql security definer set search_path='' as $$
declare prior text; current_chat text;
begin
  if tg_table_name='customer_followups' then
    if tg_op<>'INSERT' and old.channel='ebay' then prior:=old.source_context->>'conversation_id'; end if;
    if tg_op<>'DELETE' and new.channel='ebay' then current_chat:=new.source_context->>'conversation_id'; end if;
  else
    if tg_op<>'INSERT' then prior:=old.metadata->>'conversation_id'; end if;
    if tg_op<>'DELETE' then current_chat:=new.metadata->>'conversation_id'; end if;
  end if;
  if coalesce(prior,current_chat) is null then return null; end if;
  insert into public.ebay_triage_state(conversation_id,next_scan_at)
    select c.id,now() from public.ebay_conversations c
    where c.id in (select case when key ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then key::uuid end
      from unnest(array[prior,current_chat]) as ids(key)) and c.conversation_type='FROM_MEMBERS'
    on conflict(conversation_id) do update set next_scan_at=now(),claim_token=null,attempts=0;
  return null;
end $$;
create trigger ebay_triage_team_task after insert or update of status,metadata,priority,due_at or delete on public.team_tasks
  for each row execute function public.enqueue_ebay_triage_task();
create trigger ebay_triage_order_task after insert or update of status,metadata,priority,due_at or delete on public.ebay_order_tasks
  for each row execute function public.enqueue_ebay_triage_task();
create trigger ebay_triage_followup after insert or update of status,source_context,priority,due_at or delete on public.customer_followups
  for each row execute function public.enqueue_ebay_triage_task();

-- Seed open cases plus the past week's unanswered, unread conversations.
-- These classification-only rows have no candidate_id, even during a weekend.
insert into public.ebay_triage_state(conversation_id,next_scan_at)
select distinct c.id, now() from public.ebay_conversations c
join (
  select metadata->>'conversation_id' chat from public.team_tasks where metadata->>'source' in ('ebay_conversation_message','buyer_followup')
    and metadata->>'history_removed_at' is null and status not in ('resolved','cancelled','approved_by_admin','closed')
  union all select metadata->>'conversation_id' from public.ebay_order_tasks where metadata ? 'conversation_id'
    and metadata->>'history_removed_at' is null and status not in ('resolved','cancelled','approved_for_shipping','shipped_completed','closed')
  union all select source_context->>'conversation_id' from public.customer_followups where channel='ebay' and status in ('open','waiting')
  union all select m.conversation_id::text from public.ebay_conversation_messages m
    join public.ebay_conversations current_chat on current_chat.id=m.conversation_id and current_chat.latest_message_id=m.ebay_message_id
    left join public.ebay_message_team_reads r on r.message_id=m.id
    where m.direction='inbound' and m.created_at_ebay>=now()-interval '7 days' and r.is_read is not true
) tasks on tasks.chat=c.id::text where c.conversation_type='FROM_MEMBERS';

-- Explicit resolution is distinct from a reply (waiting_on_buyer).
create function public.ebay_triage_reviewed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.operator_override_payload->>'response_need'='resolved_closed' and not public.ebay_triage_tasks(new.conversation_id) @> '[{"open":true}]' then
    insert into public.ebay_triage_state(conversation_id,reason,classified_at)
      values(new.conversation_id,'Staff marked this issue resolved',now())
    on conflict(conversation_id) do update set auto_important=false,urgent=false,needs_review=false,reason=excluded.reason,
      classified_at=now(),next_scan_at=null,claim_token=null,candidate_id=null;
    insert into public.ebay_triage_actions(conversation_id,action,detail,important,actor_id)
      values(new.conversation_id,'resolved','Staff marked this issue resolved',false,new.reviewed_by);
  end if;
  return new;
end $$;
create trigger ebay_triage_reviewed after update of operator_override_payload on public.ebay_conversation_classifications
  for each row when (new.is_current and new.reviewed_by is not null and
    new.operator_override_payload->>'response_need' is distinct from old.operator_override_payload->>'response_need')
  execute function public.ebay_triage_reviewed();

-- Claim one chat at a time. Busy workers and webhook replays never share a lease.
create function public.claim_ebay_service_triage(_ebay_conversation_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  work public.ebay_triage_state;
  chat public.ebay_conversations;
  seller public.ebay_seller_accounts;
  target public.ebay_conversation_messages;
  history jsonb;
  current_override jsonb;
  opening timestamptz;
begin
  if _ebay_conversation_id is null then
    with stalled as (
      update public.ebay_triage_receipts set status='uncertain'
        where status='sending' and started_at < now()-interval '2 minutes' returning *
    )
    insert into public.ebay_triage_actions(conversation_id,message_id,action,detail,attempt)
      select conversation_id,message_id,'uncertain','Send confirmation missing. Awaiting eBay sync.',attempt from stalled;
  end if;

  select s.* into work from public.ebay_triage_state s join public.ebay_conversations c on c.id=s.conversation_id
    where s.next_scan_at<=now() and (_ebay_conversation_id is null or c.ebay_conversation_id=_ebay_conversation_id)
    order by (s.candidate_id is not null) desc,s.next_scan_at,s.conversation_id
    limit 1 for update of s skip locked;
  if not found then return null; end if;
  if work.attempts>0 then
    insert into public.ebay_triage_actions(conversation_id,message_id,action,detail,attempt)
      values(work.conversation_id,work.candidate_id,'retry',case when work.claim_token is null then 'Retry started' else 'Previous scan timed out' end,work.attempts+1);
  end if;
  update public.ebay_triage_state set next_scan_at=now()+interval '2 minutes',claim_token=gen_random_uuid(),attempts=attempts+1
    where conversation_id=work.conversation_id returning * into work;

  select * into chat from public.ebay_conversations where id=work.conversation_id;
  select * into seller from public.ebay_seller_accounts where id=chat.seller_account_id;
  select * into target from public.ebay_conversation_messages where id=work.candidate_id;
  select operator_override_payload into current_override from public.ebay_conversation_classifications
    where conversation_id=chat.id and is_current limit 1;
  opening:=public.ebay_triage_reopens_at(target.created_at_ebay);
  select jsonb_agg(jsonb_build_object(
    'id',m.id,'direction',m.direction,'at',coalesce(m.created_at_ebay,m.created_at),
    'subject',m.subject,'body',coalesce(m.message_body,m.message_body_preview),'media',m.has_media,
    'sender',m.sender_username,'recipient',m.recipient_username,'confidence',m.direction_confidence,
    'status',m.message_status,'automated',exists(
      select 1 from unnest(array[m.raw_message_metadata->>'autoSubmitted',m.raw_message_metadata->>'autoReplied',
        m.raw_message_metadata->>'isAutomated',m.raw_message_metadata->>'autoReply']) flag
      where lower(trim(flag)) not in ('','false','no','0')
    ),
    'type',m.raw_message_metadata->>'messageType'
  ) order by coalesce(m.created_at_ebay,m.created_at),m.created_at,m.id) into history
    from public.ebay_conversation_messages m where m.conversation_id=chat.id and not m.is_automated_ack;
  return jsonb_build_object(
    'token',work.claim_token,'candidate',work.candidate_id,'chat',chat.ebay_conversation_id,
    'asOf',now(),'nextOpening',public.ebay_triage_reopens_at(now()),
    'buyer',chat.other_party_username,'seller',seller.seller_username,'account',seller.account_key,
    'environment',seller.environment,'title',chat.conversation_title,'tasks',public.ebay_triage_tasks(chat.id),
    'thread',coalesce(history,'[]'),'previousImportant',work.auto_important,'previousUrgent',work.urgent,'classifiedAt',work.classified_at,
    'priority',current_override->>'priority','response',current_override->>'response_need',
    'incomplete',coalesce(chat.message_count,0)>(select count(*) from public.ebay_conversation_messages where conversation_id=chat.id)
      or (chat.latest_message_id is not null and not exists(select 1 from public.ebay_conversation_messages
        where conversation_id=chat.id and ebay_message_id=chat.latest_message_id)),
    'eligible',coalesce(opening=public.ebay_triage_reopens_at(now()) and target.created_at_ebay<=now()
       and seller.status='active' and not exists(select 1 from public.ebay_triage_receipts
         where conversation_id=chat.id and reopens_at=opening and status<>'failed'),false)
  );
end $$;

create function public.ebay_triage_ack_text() returns text
language sql immutable set search_path='' as $$
  select 'Thank you for reaching out to OG Jewelers! Our customer service team is available Monday through Friday, from 10:00 AM to 7:00 PM Eastern Time. We have received your message and will get back to you as soon as possible during our regular business hours. We appreciate your patience and look forward to assisting you.'::text
$$;

create function public.apply_ebay_service_triage(_token uuid,_decision jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
<<decision>>
declare
  work public.ebay_triage_state;
  chat public.ebay_conversations;
  target public.ebay_conversation_messages;
  stamp timestamptz;
  opening timestamptz;
  latest uuid;
  tasks jsonb;
  important boolean;
  urgent boolean;
  resolved boolean;
  reason text;
  failure text:=nullif(left(_decision->>'error',120),'');
  send_now boolean:=false;
  skip_reason text;
begin
  select * into work from public.ebay_triage_state where claim_token=_token for update;
  if not found or work.next_scan_at<=clock_timestamp() then return null; end if;
  select * into chat from public.ebay_conversations where id=work.conversation_id;
  select * into target from public.ebay_conversation_messages where id=work.candidate_id and conversation_id=chat.id;
  select m.id into latest from public.ebay_conversation_messages m where m.conversation_id=chat.id and not m.is_automated_ack
    order by coalesce(m.created_at_ebay,m.created_at) desc,m.created_at desc,m.id desc limit 1;
  stamp:=clock_timestamp();
  tasks:=public.ebay_triage_tasks(chat.id);
  resolved:=_decision->>'resolved'='true' and failure is null and not tasks @> '[{"open":true}]';
  urgent:=coalesce(_decision->>'urgent'='true',false) or tasks @> '[{"open":true,"priority":"urgent"}]'
    or (work.urgent and not coalesce(resolved,false));
  important:=urgent or tasks @> '[{"open":true}]' or coalesce(_decision->>'important'='true',false)
    or (work.auto_important and not coalesce(resolved,false));
  reason:=coalesce(nullif(left(_decision->>'reason',360),''),'Needs staff review');
  if work.auto_important and important and not coalesce(_decision->>'important'='true',false) and failure is null then
    reason:='Previous issue still open. '||reason;
  end if;

  -- Recheck against the current database at the send boundary. A scan that
  -- began before opening, a stale lease, or an older message cannot send.
  opening:=public.ebay_triage_reopens_at(target.created_at_ebay);
  skip_reason:=case
    when failure is not null then failure
    when urgent then 'Urgent. Staff review required.'
    when (_decision->>'acknowledge') is distinct from 'true' then coalesce(_decision->>'skip','No acknowledgment needed')
    when target.id is null or target.id is distinct from latest or target.created_at_ebay<chat.latest_message_created_at
      then 'No new unanswered message'
    when chat.conversation_type<>'FROM_MEMBERS' or target.direction<>'inbound' or target.direction_confidence<>'strong'
      or target.seller_account_id<>chat.seller_account_id or target.ebay_conversation_id<>chat.ebay_conversation_id
      or nullif(btrim(target.sender_username),'') is null or lower(target.sender_username)=lower(target.recipient_username)
      or (chat.other_party_username is not null and lower(chat.other_party_username)<>lower(target.sender_username))
      or upper(coalesce(chat.conversation_status,'')) in ('ARCHIVE','ARCHIVED','DELETE','DELETED','SPAM','BLOCKED')
      or not exists(select 1 from public.ebay_seller_accounts a where a.id=chat.seller_account_id and a.status='active'
        and a.account_key=_decision->>'account' and a.environment=_decision->>'environment'
        and (lower(a.seller_username)=lower(target.recipient_username) or lower(chat.other_party_username)=lower(target.sender_username))
        and lower(coalesce(a.seller_username,''))<>lower(target.sender_username))
      then 'Unverified participant or inactive conversation'
    when opening is null or target.created_at_ebay>stamp or opening is distinct from public.ebay_triage_reopens_at(stamp)
      then 'Outside original after-hours period'
    when exists(select 1 from public.ebay_message_team_reads where message_id=target.id and is_read)
      or exists(select 1 from public.ebay_message_send_attempts where conversation_id=chat.id
        and (target_message_id=target.id or created_at>=target.created_at_ebay)
        and attempt_status in ('created','ready_to_send','sending','succeeded'))
      then 'Already reviewed or staff reply in progress'
    else null end;
  if skip_reason is null then
    insert into public.ebay_triage_receipts as r(conversation_id,reopens_at,message_id,token,status,started_at,attempt)
      values(chat.id,opening,target.id,_token,'sending',stamp,work.attempts)
      on conflict(conversation_id,reopens_at) do update set message_id=excluded.message_id,token=_token,
        status='sending',started_at=stamp,attempt=work.attempts where r.status='failed';
    send_now:=found;
    if not send_now then skip_reason:='Acknowledgment already recorded for this period'; end if;
  end if;

  update public.ebay_triage_state set auto_important=important,urgent=decision.urgent,
    needs_review=failure is not null,reason=decision.reason,classified_at=stamp,claim_token=null,
    next_scan_at=case when failure is not null then stamp+make_interval(mins=>least(360,1<<least(work.attempts,9))) end,
    candidate_id=case when failure is not null or send_now then work.candidate_id end
    where conversation_id=chat.id;
  insert into public.ebay_triage_actions(conversation_id,message_id,action,detail,important,urgent,attempt,category,action_required)
    values(chat.id,coalesce(target.id,latest),'classified',reason,coalesce(work.manual_important,important or failure is not null),urgent,
            work.attempts,_decision->>'category',(_decision->>'actionRequired')::boolean),
          (chat.id,target.id,case when send_now then 'sending' when failure is not null then 'failed' else 'skipped' end,
            coalesce(skip_reason,'Sending acknowledgment'),null,null,work.attempts,null,null);
  if send_now then
    return jsonb_build_object('conversationId',chat.ebay_conversation_id,'messageText',public.ebay_triage_ack_text(),'reopensAt',opening);
  end if;
  return null;
end $$;

-- Reconcile an accepted request even if the HTTP response or local write
-- was lost. Correlate only our recorded sends, never a matching inbound text.
create function public.identify_ebay_triage_ack() returns trigger
language plpgsql security definer set search_path='' as $$
declare receipt public.ebay_triage_receipts;
begin
  if tg_op='UPDATE' and old.is_automated_ack then
    new.is_automated_ack:=true;
    new.direction:='outbound';
    return new;
  end if;
  if new.direction<>'outbound' or new.message_body is distinct from public.ebay_triage_ack_text() then return new; end if;
  select * into receipt from public.ebay_triage_receipts r where r.conversation_id=new.conversation_id
    and (r.provider_id=new.ebay_message_id or (r.provider_id is null and r.status in ('sending','uncertain','sent')
      and new.created_at_ebay between r.started_at-interval '30 seconds' and r.started_at+interval '5 minutes'))
    order by r.started_at desc limit 1 for update;
  if not found then return new; end if;
  new.is_automated_ack:=true;
  if receipt.provider_id is null then
    update public.ebay_triage_receipts set status='sent',sent_at=coalesce(sent_at,new.created_at_ebay),provider_id=new.ebay_message_id
      where token=receipt.token;
    insert into public.ebay_triage_actions(conversation_id,message_id,action,detail,attempt)
      values(receipt.conversation_id,receipt.message_id,'reconciled','Acknowledgment confirmed by eBay sync',receipt.attempt);
  end if;
  return new;
end $$;
create trigger identify_ebay_triage_ack before insert or update on public.ebay_conversation_messages
  for each row execute function public.identify_ebay_triage_ack();

create function public.finish_ebay_triage_ack(_token uuid,_result text,_provider_id text default null,
  _sent_at timestamptz default null,_error text default null)
returns void language plpgsql security definer set search_path='' as $$
declare
  receipt public.ebay_triage_receipts;
  sent timestamptz;
  provider text:=nullif(btrim(_provider_id),'');
  body text:=public.ebay_triage_ack_text();
begin
  if _result not in ('sent','failed','uncertain') then raise exception 'Invalid acknowledgment result'; end if;
  if _result='sent' then sent:=coalesce(_sent_at,clock_timestamp()); end if;
  update public.ebay_triage_receipts set status=_result,sent_at=sent,provider_id=provider
    where token=_token and status in ('sending','uncertain') returning * into receipt;
  if not found then return; end if;
  insert into public.ebay_triage_actions(conversation_id,message_id,action,detail,attempt,created_at)
    values(receipt.conversation_id,receipt.message_id,_result,case when _result='sent' then 'After-hours acknowledgment sent'
      else coalesce(left(_error,160),'Send failed') end,receipt.attempt,coalesce(sent,clock_timestamp()));

  -- Failed means definitely rejected or never submitted. A timeout after
  -- submission stays reserved until the outbound sync confirms it.
  update public.ebay_triage_state set
    next_scan_at=case when _result='failed' and receipt.reopens_at>now() then
      now()+make_interval(mins=>least(360,1<<least(receipt.attempt,9))) else next_scan_at end,
    candidate_id=case when _result='failed' then candidate_id end
    where conversation_id=receipt.conversation_id and candidate_id=receipt.message_id and claim_token is null;
  if _result='sent' and provider is not null then
    insert into public.ebay_conversation_messages as m(
      conversation_id,seller_account_id,ebay_conversation_id,conversation_type,ebay_message_id,
      sender_username,recipient_username,direction,direction_confidence,direction_reason,
      message_body,message_body_preview,created_at_ebay,message_status,is_automated_ack
    )
    select t.conversation_id,t.seller_account_id,t.ebay_conversation_id,t.conversation_type,provider,
      t.recipient_username,t.sender_username,'outbound','strong','after_hours_ack',
      body,left(body,240),sent,'sent',true from public.ebay_conversation_messages t where t.id=receipt.message_id
    on conflict(seller_account_id,conversation_type,ebay_conversation_id,ebay_message_id)
      do update set is_automated_ack=true where m.direction='outbound';
  end if;
end $$;

revoke all on function public.ebay_triage_tasks(uuid),public.enqueue_ebay_triage_message(),public.enqueue_ebay_triage_task(),
  public.ebay_triage_reviewed(),public.identify_ebay_triage_ack(),public.claim_ebay_service_triage(text),
  public.apply_ebay_service_triage(uuid,jsonb),public.finish_ebay_triage_ack(uuid,text,text,timestamptz,text)
  from public,anon,authenticated;
grant execute on function public.claim_ebay_service_triage(text),public.apply_ebay_service_triage(uuid,jsonb),
  public.finish_ebay_triage_ack(uuid,text,text,timestamptz,text) to service_role;

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.ebay_triage_actions;
  end if;
end $$;

notify pgrst,'reload schema';
commit;
