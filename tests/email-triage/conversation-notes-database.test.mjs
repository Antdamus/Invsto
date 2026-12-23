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
  await db.exec(`
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text, metadata jsonb, primary key(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated, anon;
    grant select,insert,update,delete on storage.objects to authenticated, anon;
    insert into public.ebay_conversation_notes(id,conversation_id,author_id,author_name,body)
      values ('${id(21)}','${id(11)}','${id(1)}','Jose','Existing note');
  `);
  await db.exec(await readFile(new URL('../../supabase/migrations/20261223010000_ebay_conversation_note_files.sql', import.meta.url), 'utf8'));
  assert.deepEqual((await db.query('select body,attachments from ebay_conversation_notes')).rows, [{body:'Existing note',attachments:[]}]);
  const {rows:[bucket]} = await db.query("select * from storage.buckets where id='triage-note-files'");
  assert.equal(bucket.public,false);
  assert.equal(Number(bucket.file_size_limit),15*1024*1024);
  assert.ok(bucket.allowed_mime_types.includes('application/pdf'));
  assert.ok(!bucket.allowed_mime_types.includes('image/svg+xml'));
});
after(() => db?.close());
beforeEach(async () => db.exec(`
  reset role;
  truncate public.ebay_conversation_notes,storage.objects;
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

const path = (file=31, chat=11, note=21, user=1) => [user,chat,note,file].map(id).join('/');
const upload = (name=path(), type='image/png', size=500) => db.query(
  "insert into storage.objects values ('triage-note-files',$1,$2)", [name,JSON.stringify({mimetype:type,size})]
);
const photo = {id:id(31),name:'Photo.PNG',size:500};
const pdf = {id:id(32),name:'Receipt.pdf',size:800};
const attach = async (files,body='',chat=11,note=21) => (await db.query(
  'select public.add_ebay_conversation_note($1,$2,$3,$4) as note',[id(chat),body,id(note),JSON.stringify(files)]
)).rows[0].note;
const objects = async () => (await db.query('select name from storage.objects order by name')).rows.map(o=>o.name);

test('private photo and document attachments persist together, including on a file-only note',async()=>{
  await upload();
  await upload(path(32),'application/pdf',800);
  await upload(path(33));
  await db.exec(`set test.actor='${id(2)}'`);
  assert.deepEqual(await objects(),[]);
  await assert.rejects(attach([photo]),{code:'22023'});
  await db.exec(`set test.actor='${id(1)}'`);
  const note=await attach([photo,pdf]);
  assert.equal(note.body,'');
  assert.deepEqual(note.attachments,[
    {name:photo.name,type:'image/png',path:path(),size:500},
    {name:pdf.name,type:'application/pdf',path:path(32),size:800},
  ]);
  assert.deepEqual(await attach([photo,pdf]),note);
  assert.equal((await read(11)).length,1);
  await assert.rejects(attach([photo]),{code:'22023'});
  await assert.rejects(add(11,'Other',21),{code:'22023'});
  await db.exec(`set test.actor='${id(2)}'`);
  assert.deepEqual(await objects(),[path(),path(32)]);
  assert.deepEqual((await db.query('select attachments from ebay_conversation_notes')).rows[0].attachments,note.attachments);
  assert.deepEqual(await read(12),[]);
  await db.exec('delete from storage.objects');
  await db.exec(`set test.actor='${id(1)}'`);
  assert.equal((await objects()).length,3);
  await db.exec("delete from storage.objects; update storage.objects set name='altered'");
  assert.deepEqual(await objects(),[path(),path(32)]);
});

test('only triage staff may upload, publish or open private note files',async()=>{
  await upload();
  await attach([photo],'Internal');
  for(const name of [path(32,11,21,2),'outside',path()+'/nested'])await assert.rejects(upload(name),{code:'42501'});
  for(const sql of ["set test.access='no'","set test.access='yes'; set test.actor=''","set role anon"]){
    await db.exec(sql);
    assert.deepEqual(await objects(),[]);
    await assert.rejects(upload(path(32)),{code:'42501'});
    await assert.rejects(attach([photo],'Internal'),{code:'42501'});
  }
});

test('note files cannot cross chats, save requests, or pass invalid or incomplete metadata',async()=>{
  await upload();
  await upload(path(33),'application/pdf',15728641);
  await upload(path(34),'text/html');
  await upload(path(35),'image/png',0);
  for(const files of [[photo,pdf],[photo,photo],Array(11).fill(photo),{},null,
    [{...photo,name:'image.svg'}],[{...photo,name:'../photo.png'}],[{...photo,name:'bad\\name.png'}],
    [{...photo,name:'disguised.pdf'}],[{...photo,name:'a\u202efile.png'}],[{...photo,size:499}],
    [{...pdf,id:id(33),size:15728641}],[{...photo,id:id(34)}],[{...photo,id:id(35),size:0}]]){
    await assert.rejects(attach(files),{code:'22023'});
  }
  await assert.rejects(attach([photo],'',12),{code:'22023'});
  await assert.rejects(attach([photo],'',11,22),{code:'22023'});
  await assert.rejects(attach([photo],'x'.repeat(4001)),{code:'23514'});
  assert.deepEqual(await read(11),[]);
  assert.equal((await attach([{...photo,path:'another/file',type:'text/html'}],' Caption ')).body,'Caption');
});
