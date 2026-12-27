-- A serial may identify several physical certificates in a single pile.
-- Store the chosen position for undo. Older single-copy pulls can use their prior array.
alter table public.cgl_stack_events add column card_position integer check (card_position > 0);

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
      select a.actor,a.operation,a.serial,coalesce(a.card_position,array_position(a.prior_serials,a.serial)) as prior_position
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
        -- Rebuilding a previously overfull pile may restore an original serial
        -- after confirmed copies. A new serial never gets this exception.
        if cardinality(pile)>=h.capacity and not (
          s.draft is not null and value=any(s.serials)
          and cardinality(pile)<cardinality(s.serials)
          and (select count(distinct v) from unnest(pile) as u(v))<h.capacity
        ) then raise exception 'Stack full. Start another stack.'; end if;
        if s.draft is null then s.serials:=array_prepend(value,pile);
        else s.draft:=array_prepend(value,pile); end if;
      when 'insert_repeat' then
        -- Only an exact, existing match can exceed capacity. Insert directly
        -- above its first occurrence, keeping the group together.
        if _position is null or _position<1 or array_position(pile,value) is distinct from _position then
          raise exception 'Match changed. Find the repeated serial again.';
        end if;
        pile:=pile[1:(_position-1)] || array[value] || pile[_position:cardinality(pile)];
        if s.draft is null then s.serials:=pile;
        else s.draft:=pile; end if;
      when 'pull' then
        if s.draft is not null then raise exception 'Finish the rebuild before pulling.'; end if;
        if _position is null or _position<1 or s.serials[_position] is distinct from value then
          raise exception 'Position changed. Find the certificate again.';
        end if;
        -- Pull one physical card, even if the adjacent card is identical.
        s.serials:=pile[1:(_position-1)] || pile[(_position+1):cardinality(pile)];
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
        if not found or previous.operation not in ('add','insert_repeat','pull','finish_rebuild','cancel_rebuild') then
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
  insert into public.cgl_stack_events(request_id,session_id,stack_no,revision,actor,operation,serial,prior_serials,prior_draft,card_position)
    values(_request,_session,_stack,h.revision+1,actor_id,_op,
      case when _op in ('add','insert_repeat','pull') then value end,old_items,old_draft,
      case when _op in ('insert_repeat','pull') then _position when _op='add' then 1 end);
  return public.read_cgl_stacks(_session);
end $$;

revoke all on function public.read_cgl_stacks(uuid),
 public.change_cgl_stack(uuid,uuid,text,integer,integer,text,text,integer,integer) from public, anon;
grant execute on function public.read_cgl_stacks(uuid),
 public.change_cgl_stack(uuid,uuid,text,integer,integer,text,text,integer,integer) to authenticated;
notify pgrst,'reload schema';
