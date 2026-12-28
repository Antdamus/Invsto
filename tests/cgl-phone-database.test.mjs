import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test, before, after} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const actor=n=>db.exec("set test.actor='"+id(n)+"'");
const scan=async(action,sid=null,kind=null,value=null,platform='ebay')=>(await db.query(
  'select public.cgl_phone_scan($1,$2,$3,$4,$5,$6) as result',[action,sid,platform,id(5),kind,value])).rows[0].result;
before(async()=>{
  await db.exec(`create role anon;create role authenticated;create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql as $$select current_setting('test.actor')::uuid$$;
  create function can_manage_inventory() returns boolean language sql as $$select auth.uid() in ('${id(1)}','${id(2)}','${id(3)}')$$;
  create function can_access_post_order_issues() returns boolean language sql as $$select auth.uid()='${id(4)}'$$;
  insert into auth.users values ('${id(1)}'),('${id(2)}'),('${id(3)}'),('${id(4)}');
  create table ebay_orders(id int,order_number text);
  create table ebay_order_lines(id uuid,order_id int,item_title text);
  create table tiktok_orders(id int,order_number text);
  create table tiktok_order_lines(id uuid,order_id int,title text);
  insert into ebay_orders values(1,'11-11111-22222');
  insert into ebay_order_lines values('${id(5)}',1,'Gold watch');
  insert into tiktok_orders values(2,'222222222222');
  insert into tiktok_order_lines values('${id(5)}',2,'Steel watch');`);
  await db.exec(await readFile(new URL('../supabase/migrations/20261228032000_cgl_phone_scans.sql',import.meta.url),'utf8'));
  await db.exec('set role authenticated');
});
after(()=>db.close());
test('one claimed phone can send one draft, read only by its workstation',async()=>{
  await actor(1);const s=await scan('start');
  assert.equal(s.title,'Gold watch');assert.equal(s.line_id,id(5));assert.equal(s.connected,false);
  await assert.rejects(db.query('select * from cgl_phone_scans'),/permission denied/);
  await actor(2);await assert.rejects(scan('send',s.id,'qr','ABC'),/another session/);
  await scan('claim',s.id);
  await actor(3);
  for(const verb of ['claim','send','read','close'])await assert.rejects(scan(verb,s.id),/another session/);
  await actor(2);
  for(const [kind,text] of [['bad','a'],['qr','a\nb'],['qr','a'.repeat(2049)],['report','x'.repeat(121)],['qr',' ']])
    await assert.rejects(scan('send',s.id,kind,text),/Check the code/);
  await scan('send',s.id,'report','001247');await scan('send',s.id,'report','001247');
  await assert.rejects(scan('send',s.id,'report','1234'),/Already sent/);
  await actor(1);const read=await scan('read',s.id);
  assert.equal(read.value,'001247');assert.equal(read.kind,'report');
  await scan('close',s.id);await assert.rejects(scan('read',s.id),/ended/);
});
test('staff permissions, real items and expired pairings are enforced',async()=>{
  await actor(6);await assert.rejects(scan('start'),/access required/);
  await actor(4);await assert.rejects(scan('start',null,null,null,'tiktok'),/access required/);
  const s=await scan('start');await scan('claim',s.id);
  await db.exec("reset role;update cgl_phone_scans set expires_at=now()-interval '1 minute';set role authenticated");
  await assert.rejects(scan('send',s.id,'qr','https://cgl-labs.com/abc'),/ended/);
  await actor(1);const other=await scan('start',null,null,null,'tiktok');
  assert.equal(other.title,'Steel watch');assert.equal(other.order,'222222222222');
  await assert.rejects(db.query("select cgl_phone_scan('start',null,'ebay',$1)",[id(9)]),/saved order item/);
  await db.exec('set role anon');await assert.rejects(scan('claim',other.id),/permission denied/);
});
