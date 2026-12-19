-- Internal notes belong to the canonical conversation, independent of orders,
-- buyer aliases, sync updates and outbound eBay messages.
create table public.ebay_conversation_notes (
  id uuid primary key,
  conversation_id uuid not null references public.ebay_conversations(id) on delete cascade,
  author_id uuid not null,
  author_name text not null,
  body text not null check (char_length(body) <= 4000 and body ~ '[^[:space:]]'),
  created_at timestamptz not null default clock_timestamp()
);

create index ebay_conversation_notes_history_idx
  on public.ebay_conversation_notes (conversation_id, created_at desc, id desc);

alter table public.ebay_conversation_notes enable row level security;
revoke all on public.ebay_conversation_notes from public, anon, authenticated;
grant select on public.ebay_conversation_notes to authenticated;
create policy triage_staff_read_notes on public.ebay_conversation_notes
  for select to authenticated using (
    (select auth.uid()) is not null and (select public.can_access_email_triage())
  );

create function public.add_ebay_conversation_note(_conversation_id uuid, _body text, _request_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  author text;
  result public.ebay_conversation_notes;
begin
  if actor is null or public.can_access_email_triage() is not true then
    raise exception 'Email Triage access required' using errcode = '42501';
  end if;

  select coalesce(nullif(btrim(e.display_name), ''), nullif(btrim(e.email), ''))
  into author from public.employees e where e.user_id = actor;

  insert into public.ebay_conversation_notes (id, conversation_id, author_id, author_name, body)
  values (_request_id, _conversation_id, actor, coalesce(author, 'Staff member'), btrim(_body))
  on conflict (id) do nothing returning * into result;

  -- A retry after a lost response can only retrieve the original, identical note.
  if not found then
    select * into result from public.ebay_conversation_notes
      where id = _request_id and conversation_id = _conversation_id
        and author_id = actor and body = btrim(_body);
    if not found then
      raise exception 'Note request already used' using errcode = '22023';
    end if;
  end if;
  return to_jsonb(result);
end;
$$;

revoke all on function public.add_ebay_conversation_note(uuid,text,uuid) from public, anon;
grant execute on function public.add_ebay_conversation_note(uuid,text,uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.ebay_conversation_notes;
  end if;
end;
$$;
