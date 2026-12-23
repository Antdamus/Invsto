-- Private attachments are part of the append-only note. Keep paths, never signed URLs.
begin;
set local lock_timeout = '5s';

alter table public.ebay_conversation_notes
  add column attachments jsonb not null default '[]',
  drop constraint ebay_conversation_notes_body_check,
  add constraint ebay_conversation_notes_content_check check (
    jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 10
    and char_length(body) <= 4000
    and (body ~ '[^[:space:]]' or jsonb_array_length(attachments) > 0)
  );

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('triage-note-files', 'triage-note-files', false, 15728640, array[
  'image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','image/avif',
  'application/pdf','text/plain','text/csv','application/msword','application/vnd.ms-excel',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'
]);

-- Paths are uploader/conversation/note/file UUIDs. Staff can only stage their own
-- uploads. Peers get access when the exact path is published on a saved note.
-- Extract a valid note ID for indexed lookups without casting paths in other buckets.
create policy triage_note_file_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'triage-note-files' and (select public.can_access_email_triage())
    and name ~ ('^' || (select auth.uid())::text || '(/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}){3}$'));

create policy triage_note_file_read on storage.objects for select to authenticated
  using (bucket_id = 'triage-note-files' and (select auth.uid()) is not null
    and (select public.can_access_email_triage()) and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or exists (select 1 from public.ebay_conversation_notes n
        where n.id = substring(name from '^[^/]+/[^/]+/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})/')::uuid
          and n.attachments @> jsonb_build_array(jsonb_build_object('path', name)))
    ));

-- The client can clean up abandoned uploads, including after a lost response.
-- A committed attachment cannot be removed or overwritten by the uploader.
create policy triage_note_file_discard on storage.objects for delete to authenticated
  using (bucket_id = 'triage-note-files' and (select public.can_access_email_triage())
    and split_part(name, '/', 1) = (select auth.uid())::text
    and not exists (select 1 from public.ebay_conversation_notes n
      where n.id = substring(name from '^[^/]+/[^/]+/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})/')::uuid
        and n.attachments @> jsonb_build_array(jsonb_build_object('path', name))));

-- The default preserves old clients and three-argument text-only saves.
drop function public.add_ebay_conversation_note(uuid,text,uuid);
create function public.add_ebay_conversation_note(
  _conversation_id uuid, _body text, _request_id uuid, _files jsonb default '[]'
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  author text;
  result public.ebay_conversation_notes;
  files jsonb := '[]';
  item jsonb;
  filename text;
  object_path text;
  mime text;
  bytes bigint;
begin
  if actor is null or public.can_access_email_triage() is not true then
    raise exception 'Email Triage access required' using errcode = '42501';
  end if;
  if jsonb_typeof(_files) is distinct from 'array' or jsonb_array_length(_files) > 10 then
    raise exception 'Choose up to 10 files' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(_files) loop
    filename := btrim(item->>'name');
    if jsonb_typeof(item->'name') is distinct from 'string' or char_length(filename) not between 1 and 240
       or filename ~ '[[:cntrl:]/\\]' or filename ~ U&'[\202A-\202E\2066-\2069]' then
      raise exception 'Invalid attachment name' using errcode = '22023';
    end if;
    object_path := actor::text || '/' || _conversation_id::text || '/' || _request_id::text
                   || '/' || (item->>'id')::uuid::text;
    if files @> jsonb_build_array(jsonb_build_object('path', object_path)) then
      raise exception 'Duplicate attachment' using errcode = '22023';
    end if;
    -- Never accept a caller-supplied storage path, size or content type as authoritative.
    select o.metadata->>'mimetype', (o.metadata->>'size')::bigint into mime, bytes
      from storage.objects o where o.bucket_id = 'triage-note-files' and o.name = object_path
      for share;
    if not found or bytes is null or bytes not between 1 and 15728640
       or bytes::text is distinct from (item->>'size') or mime is null
       or mime is distinct from (case lower(substring(filename from '\.([^.]+)$'))
         when 'jpg' then 'image/jpeg' when 'jpeg' then 'image/jpeg' when 'png' then 'image/png'
         when 'gif' then 'image/gif' when 'webp' then 'image/webp' when 'avif' then 'image/avif'
         when 'heic' then 'image/heic' when 'heif' then 'image/heif'
         when 'pdf' then 'application/pdf' when 'txt' then 'text/plain' when 'csv' then 'text/csv'
         when 'doc' then 'application/msword' when 'xls' then 'application/vnd.ms-excel'
         when 'ppt' then 'application/vnd.ms-powerpoint'
         when 'docx' then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
         when 'xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
         when 'pptx' then 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
       end) then
      raise exception 'Upload a supported file before saving the note' using errcode = '22023';
    end if;
    files := files || jsonb_build_object('path', object_path, 'name', filename, 'type', mime, 'size', bytes);
  end loop;

  select coalesce(nullif(btrim(e.display_name), ''), nullif(btrim(e.email), ''))
    into author from public.employees e where e.user_id = actor;
  insert into public.ebay_conversation_notes (id, conversation_id, author_id, author_name, body, attachments)
    values (_request_id, _conversation_id, actor, coalesce(author, 'Staff member'), btrim(_body), files)
    on conflict (id) do nothing returning * into result;
  if not found then
    select * into result from public.ebay_conversation_notes
      where id = _request_id and conversation_id = _conversation_id and author_id = actor
        and body = btrim(_body) and attachments = files;
    if not found then
      raise exception 'Note request already used' using errcode = '22023';
    end if;
  end if;
  return to_jsonb(result);
end;
$$;
revoke all on function public.add_ebay_conversation_note(uuid,text,uuid,jsonb) from public, anon;
grant execute on function public.add_ebay_conversation_note(uuid,text,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
