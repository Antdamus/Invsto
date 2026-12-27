-- The limit controls future scans. Physical piles, drafts and pull history never move.
create function public.set_cgl_stack_limit(
  _session uuid, _request uuid, _previous_capacity integer, _capacity integer
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor_id uuid := public.current_employee_id();
  h public.cgl_stack_sessions%rowtype;
begin
  if actor_id is null or auth.uid() is null then
    raise exception 'Sign in with an active Invsto account.' using errcode='42501';
  end if;
  if _request is null or _session is null then raise exception 'Missing request.'; end if;
  if _capacity is null or _capacity not between 1 and 500 then
    raise exception 'Choose a stack limit from 1 to 500.';
  end if;

  -- Serialize with scans. A teammate adding a card is fine, a competing limit edit is not.
  select * into h from public.cgl_stack_sessions where id=_session for update;
  if not found then raise exception 'Session not found.'; end if;
  if exists(select 1 from public.cgl_stack_events where request_id=_request
      and session_id=_session and actor=actor_id and operation='resize') then
    return public.read_cgl_stacks(_session);
  end if;
  if h.closed then raise exception 'Reopen the session before editing.'; end if;
  if h.capacity is distinct from _previous_capacity then
    raise exception 'Someone changed the stack limit to %. Check the new limit and try again.',h.capacity;
  end if;
  if _capacity=h.capacity then return public.read_cgl_stacks(_session); end if;

  update public.cgl_stack_sessions
    set capacity=_capacity,revision=h.revision+1,updated_at=clock_timestamp()
    where id=_session;
  insert into public.cgl_stack_events(request_id,session_id,revision,actor,operation)
    values(_request,_session,h.revision+1,actor_id,'resize');
  return public.read_cgl_stacks(_session);
end $$;

revoke all on function public.set_cgl_stack_limit(uuid,uuid,integer,integer) from public,anon;
grant execute on function public.set_cgl_stack_limit(uuid,uuid,integer,integer) to authenticated;
notify pgrst,'reload schema';
