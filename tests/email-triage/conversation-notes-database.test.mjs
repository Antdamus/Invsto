import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test, before, after, beforeEach} from 'node:test';
import {PGlite} from '@electric-sql/pglite';

let db;
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const add = async (chat, body, request) => (await db.query(
  'select public.add_ebay_conversation_note($1, $2, $3) as note', [id(chat), body, id(request)]
)).rows[0].note;
const read = async chat => (await db.query(
  'select body,author_name from public.ebay_conversation_notes where conversation_id=$1 order by created_at desc, id desc', [id(chat)]
)).rows;

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$
      select nullif(current_setting('test.actor',true),'')::uuid
    $$;
    create function public.can_access_email_triage() returns boolean language sql as $$
      select current_setting('test.access',true)='yes'
    $$;
    create table public.employees(user_id uuid, display_name text, email text);
    insert into public.employees values ('${id(1)}','Jose','j@example.test'),('${id(2)}','Sandra','s@example.test');
    create table public.ebay_conversations(id uuid primary key, other_party_username text);
    insert into public.ebay_conversations values ('${id(11)}','repeatbuyer'),('${id(12)}','repeatbuyer');
  `);
  await db.exec(await readFile(new URL('../../supabase/migrations/20261218233000_ebay_conversation_notes.sql', import.meta.url), 'utf8'));
});
after(() => db?.close());
beforeEach(async () => db.exec(`
  reset role;
  truncate public.ebay_conversation_notes;
  set role authenticated;
  set test.actor='${id(1)}';
  set test.access='yes';
`));

test('multiple staff share an append-only history scoped to the exact chat', async () => {
  const note = await add(11, ' Check sizing ', 21);
  assert.equal(note.author_id, id(1));
  assert.equal(note.conversation_id, id(11));
  assert.ok(Date.parse(note.created_at));
  await db.exec(`set test.actor='${id(2)}'`);
  assert.deepEqual(await read(11), [{body:'Check sizing', author_name:'Jose'}]);
  assert.deepEqual(await read(12), []);
  await add(11, 'Confirmed', 22);
  await db.exec(`set test.actor='${id(1)}'`);
  assert.deepEqual(await read(11), [
    {body:'Confirmed', author_name:'Sandra'}, {body:'Check sizing', author_name:'Jose'}
  ]);
  for (const sql of [
    'insert into ebay_conversation_notes default values',
    "update ebay_conversation_notes set body='changed'",
    'delete from ebay_conversation_notes'
  ]) await assert.rejects(db.exec(sql), {code:'42501'});
});

test('retrying the same save is safe and cannot overwrite or expose another note', async () => {
  const note = await add(11, 'Saved', 21);
  assert.deepEqual(await add(11, 'Saved', 21), note);
  assert.equal((await read(11)).length, 1);
  await assert.rejects(add(11, 'Different', 21), {code:'22023'});
  await assert.rejects(add(12, 'Saved', 21), {code:'22023'});
  await db.exec(`set test.actor='${id(2)}'`);
  await assert.rejects(add(11, 'Saved', 21), {code:'22023'});
});

test('blank, oversized and orphaned notes are rejected', async () => {
  for (const body of ['', ' \t\n ', 'a'.repeat(4001)]) await assert.rejects(add(11, body, 21), {code:'23514'});
  await assert.rejects(add(99, 'Missing chat', 21), {code:'23503'});
  await add(11, 'a'.repeat(4000), 21);
});

test('anonymous users and staff without Email Triage access cannot read or add notes', async () => {
  await add(11, 'Internal', 21);
  await db.exec("set test.access='no'");
  assert.deepEqual(await read(11), []);
  await assert.rejects(add(11, 'Blocked', 22), {code:'42501'});
  await db.exec("set test.access='yes'; set test.actor=''");
  assert.deepEqual(await read(11), []);
  await assert.rejects(add(11, 'Blocked', 22), {code:'42501'});
  await db.exec('set role anon');
  await assert.rejects(read(11), {code:'42501'});
  await assert.rejects(add(11, 'Blocked', 22), {code:'42501'});
});
