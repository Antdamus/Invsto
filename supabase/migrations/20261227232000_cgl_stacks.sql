-- Every active Invsto employee can open the same physical sorting sessions.
-- Only small session headers are published. Fetch the ordered piles in one snapshot.
create table public.cgl_stack_sessions (
  id uuid primary key,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  capacity integer not null check (capacity between 1 and 500),
  revision integer not null default 1,
  closed boolean not null default false,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cgl_stacks (
  session_id uuid not null references public.cgl_stack_sessions(id),
  stack_no integer not null check (stack_no > 0),
  revision integer not null default 1,
  -- Array subscript 1 is the top. Removing one entry never moves other piles.
  serials text[] not null default '{}',
  draft text[],
  primary key(session_id, stack_no)
);

create table public.cgl_stack_events (
  request_id uuid primary key,
  session_id uuid not null references public.cgl_stack_sessions(id),
  stack_no integer,
  revision integer not null,
  actor uuid not null,
  operation text not null,
  serial text,
  prior_serials text[],
  prior_draft text[],
  created_at timestamptz not null default now(),
  unique(session_id,revision)
);
create index cgl_stack_events_last on public.cgl_stack_events(session_id,stack_no,revision desc);
create index cgl_stack_sessions_latest on public.cgl_stack_sessions(updated_at desc);

alter table public.cgl_stack_sessions enable row level security;
alter table public.cgl_stacks enable row level security;
alter table public.cgl_stack_events enable row level security;
revoke all on public.cgl_stack_sessions, public.cgl_stacks, public.cgl_stack_events from public,anon,authenticated;
grant select on public.cgl_stack_sessions to authenticated;
create policy cgl_team_read on public.cgl_stack_sessions for select to authenticated
  using ((select public.current_employee_id()) is not null);

create or replace function public.read_cgl_stacks(_session uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare result jsonb;
begin
  if auth.uid() is null or public.current_employee_id() is null then
    raise exception 'Sign in with an active Invsto account.' using errcode='42501';
  end if;
  select to_jsonb(h) || jsonb_build_object('stacks', (
    select jsonb_agg(jsonb_build_object(
      'number',s.stack_no,'revision',s.revision,'serials',s.serials,'draft',s.draft,
      'last',e.operation,'last_serial',e.serial,'last_position',e.prior_position,
      'by',coalesce(emp.display_name,'Team member')
    ) order by s.stack_no)
    from public.cgl_stacks s
    left join lateral (
      select a.actor,a.operation,a.serial,array_position(a.prior_serials,a.serial) as prior_position
      from public.cgl_stack_events a
      where a.session_id=s.session_id and a.stack_no=s.stack_no order by a.revision desc limit 1
    ) e on true
    left join public.employees emp on emp.id=e.actor
    where s.session_id=h.id
  )) into result from public.cgl_stack_sessions h where h.id=_session;
  if result is null then raise exception 'Session not found.'; end if;
  return result;
end $$;

-- All commands lock the header first so duplicate checks across stacks are atomic.
-- Edits are checked against the specific stack. Two pickers can use different piles.
create or replace function public.change_cgl_stack(
  _session uuid, _request uuid, _op text, _stack integer default null,
  _expected integer default null, _serial text default null, _name text default null,
  _capacity integer default null, _position integer default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor_id uuid := public.current_employee_id();
  h public.cgl_stack_sessions%rowtype;
  s public.cgl_stacks%rowtype;
  previous public.cgl_stack_events%rowtype;
  value text := upper(regexp_replace(coalesce(_serial,''),'[[:space:]./-]+','','g'));
  old_items text[];
  old_draft text[];
  pile text[];
  conflict_no integer;
begin
  if actor_id is null or auth.uid() is null then
    raise exception 'Sign in with an active Invsto account.' using errcode='42501';
  end if;
  if _request is null or _session is null or _op is null then raise exception 'Missing request.'; end if;
  if _op='create' then
    if nullif(btrim(_name),'') is null or char_length(btrim(_name))>80 or
       _capacity is null or _capacity not between 1 and 500 then
      raise exception 'Enter a session name and a stack height from 1 to 500.';
    end if;
    insert into public.cgl_stack_sessions(id,name,capacity,created_by)
      values(_session,btrim(_name),_capacity,actor_id) on conflict(id) do nothing;
    if found then
      insert into public.cgl_stacks(session_id,stack_no) values(_session,1);
      insert into public.cgl_stack_events(request_id,session_id,stack_no,revision,actor,operation)
        values(_request,_session,1,1,actor_id,_op);
      return public.read_cgl_stacks(_session);
    end if;
  end if;

  select * into h from public.cgl_stack_sessions where id=_session for update;
  if not found then raise exception 'Session not found.'; end if;
  if exists(select 1 from public.cgl_stack_events where request_id=_request
         and session_id=_session and actor=actor_id and operation=_op) then
    return public.read_cgl_stacks(_session);
  end if;
  if _op='create' then raise exception 'Session already exists.'; end if;
  if h.closed and _op<>'reopen' then raise exception 'Reopen the session before editing.'; end if;

  if _op in ('new_stack','close','reopen') then
    if _expected is distinct from h.revision then
      raise exception 'Session changed. Review the latest session and retry.';
    end if;
    if _op='new_stack' then
      select max(stack_no)+1 into _stack from public.cgl_stacks where session_id=_session;
      insert into public.cgl_stacks(session_id,stack_no) values(_session,_stack);
    else
      _stack:=null;
      if _op='close' and exists(select 1 from public.cgl_stacks where session_id=_session and draft is not null) then
        raise exception 'Finish or cancel the rebuild before closing.';
      end if;
      h.closed:=(_op='close');
    end if;
  else
    select * into s from public.cgl_stacks where session_id=_session and stack_no=_stack;
    if not found then raise exception 'Stack not found.'; end if;
    if s.revision is distinct from _expected then
      raise exception 'Stack changed. Check the latest positions before continuing.';
    end if;
    old_items:=s.serials;
    old_draft:=s.draft;
    pile:=coalesce(s.draft,s.serials);
    case _op
      when 'add' then
        if value !~ '^[A-Z0-9]{4,32}$' or value !~ '[0-9]' or value ~ '^[0-9]{16}$' then
          raise exception 'Use the watch serial printed after SERIAL. Check that you did not scan the report number.';
        end if;
        if value=any(pile) then raise exception 'Already in stack % at position %.',_stack,array_position(pile,value); end if;
        if cardinality(pile)>=h.capacity then raise exception 'Stack full. Start another stack.'; end if;
        if s.draft is null then s.serials:=array_prepend(value,pile);
        else s.draft:=array_prepend(value,pile); end if;
      when 'pull' then
        if s.draft is not null then raise exception 'Finish the rebuild before pulling.'; end if;
        if _position is null or _position<1 or s.serials[_position] is distinct from value then
          raise exception 'Position changed. Find the certificate again.';
        end if;
        s.serials:=array_remove(s.serials,value);
      when 'rebuild' then
        if s.draft is not null then raise exception 'A rebuild is already underway.'; end if;
        s.draft:='{}';
      when 'cancel_rebuild' then
        if s.draft is null then raise exception 'No rebuild in progress.'; end if;
        s.draft:=null;
      when 'finish_rebuild' then
        if coalesce(cardinality(s.draft),0)=0 then raise exception 'Scan the replacement stack first.'; end if;
        s.serials:=s.draft;
        s.draft:=null;
      when 'undo' then
        select * into previous from public.cgl_stack_events
          where session_id=_session and stack_no=_stack order by revision desc limit 1;
        if not found or previous.operation not in ('add','pull','finish_rebuild','cancel_rebuild') then
          raise exception 'No recent change to undo on this stack.';
        end if;
        s.serials:=previous.prior_serials;
        s.draft:=case when previous.operation='finish_rebuild' then null else previous.prior_draft end;
      else raise exception 'Unknown stack operation.';
    end case;

    -- A rebuild can include the original cards, but cannot take one from another pile.
    select t.stack_no into conflict_no from public.cgl_stacks t
      where t.session_id=_session and t.stack_no<>_stack and
      (t.serials || coalesce(t.draft,'{}')) && (s.serials || coalesce(s.draft,'{}')) limit 1;
    if found then raise exception 'A serial is already in stack %. Check that stack first.',conflict_no; end if;
    update public.cgl_stacks set serials=s.serials,draft=s.draft,revision=s.revision+1
      where session_id=_session and stack_no=_stack;
  end if;
  update public.cgl_stack_sessions set revision=h.revision+1,closed=h.closed,updated_at=clock_timestamp()
    where id=_session;
  insert into public.cgl_stack_events(request_id,session_id,stack_no,revision,actor,operation,serial,prior_serials,prior_draft)
    values(_request,_session,_stack,h.revision+1,actor_id,_op,
      case when _op in ('add','pull') then value end,old_items,old_draft);
  return public.read_cgl_stacks(_session);
end $$;

revoke all on function public.read_cgl_stacks(uuid),
 public.change_cgl_stack(uuid,uuid,text,integer,integer,text,text,integer,integer) from public, anon;
grant execute on function public.read_cgl_stacks(uuid),
 public.change_cgl_stack(uuid,uuid,text,integer,integer,text,text,integer,integer) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.cgl_stack_sessions;
exception when duplicate_object or undefined_object then null;
end $$;
notify pgrst, 'reload schema';
