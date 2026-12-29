import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test,before,after,beforeEach} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
let db;
const worker='00000000-0000-4000-8000-000000000001',phone='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003';
const oid='10000000-0000-4000-8000-000000000001',oid2='10000000-0000-4000-8000-000000000002';
const lid='20000000-0000-4000-8000-000000000001',lid2='20000000-0000-4000-8000-000000000002';
const track='9400100000001234567890',wrong='9400100000009876543210';
before(async()=>{
 db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key);insert into auth.users values('${worker}'),('${phone}'),('${other}');
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
 create function can_manage_inventory() returns boolean language sql as $$select current_setting('test.staff',true)='yes'$$;
 create table ebay_orders(id uuid primary key,order_number text,buyer_username text,buyer_name text,label_file_path text,label_metadata jsonb,raw_payload jsonb);
 create table ebay_order_lines(id uuid primary key,order_id uuid references ebay_orders,item_title text,quantity int default 1,fulfilled_quantity int default 0,line_status text default 'pending',fulfilled_at timestamptz);
 create table ebay_order_label_events(id uuid primary key default gen_random_uuid(),order_ids uuid[],action text,label_file_path text,label_metadata jsonb,created_at timestamptz default now());
 create table tiktok_orders(id uuid primary key,order_number text,buyer_username text,recipient_name text);
 create table tiktok_order_lines(id uuid primary key,order_id uuid references tiktok_orders,title text,quantity int default 1,tracking_number text,fulfilled_at timestamptz,cancelled_at timestamptz);
 create table tiktok_order_documents(id uuid primary key default gen_random_uuid(),order_id uuid references tiktok_orders,kind text,path text,tracking_number text);
 create table whatnot_orders(id text primary key,buyer_id text,username text,customer_name text);
 create table whatnot_order_lines(id text primary key,order_id text references whatnot_orders,title text,quantity int default 1,tracking_number text,last_mile_tracking text,shipment_id text,shipment_status text,replacement_shipment_id text,work_state text default 'pending');
 create table whatnot_order_files(id uuid primary key default gen_random_uuid(),path text,kind text,line_ids text[],snapshot jsonb);
 grant usage on schema public,auth to authenticated;`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261127160000_shipping_label_scan_gate.sql',import.meta.url),'utf8'));
});
after(()=>db?.close());
beforeEach(async()=>{
 await db.exec(`reset role;set test.staff='yes';set test.actor='${worker}';truncate shipping_label_scan_attempts,shipping_label_scan_checks,shipping_label_scan_sessions,shipping_label_scan_index,ebay_order_label_events,ebay_order_lines,ebay_orders,tiktok_order_documents,tiktok_order_lines,tiktok_orders,whatnot_order_files,whatnot_order_lines,whatnot_orders cascade;
 insert into ebay_orders values('${oid}','11-11111-11111','buyer-a','Sample Customer','a.pdf','{"trackingNumbers":["${track}"]}','{}'),('${oid2}','22-22222-22222','buyer-b','Different Customer','b.pdf','{"trackingNumber":"${wrong}"}','{}');
 insert into ebay_order_lines(id,order_id,item_title) values('${lid}','${oid}','Gold ring'),('${lid2}','${oid2}','Silver ring');`);
});
const scalar=async(sql,params=[])=>(await db.query(sql,params)).rows[0].value;
const begin=(platform='ebay',ids=[lid])=>scalar('select begin_shipping_label_scan($1,$2) value',[platform,ids]);
const scan=(sid,code)=>scalar('select verify_shipping_label_scan($1,$2) value',[sid,code]);
const read=sid=>scalar('select read_shipping_label_scan($1) value',[sid]);
const close=(id=lid)=>db.query("update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=quantity where id=$1",[id]);
test('removal invalidates old scans and promotes the remaining barcode only on the selected order',async()=>{
 const fresh='9400100000000123999',path='shared.pdf';
 await db.exec('begin');
 try {
  await db.exec(`alter table ebay_orders add status text default 'pending', add label_status text default 'label_uploaded',
    add label_storage_bucket text default 'ebay-labels',add label_uploaded_at timestamptz,add label_uploaded_by uuid,
    add ebay_shipment_id text,add updated_at timestamptz;
   alter table ebay_order_label_events add label_storage_bucket text default 'ebay-labels',
    add order_line_ids uuid[], add order_numbers text[],add shipment_id text,add signed_by uuid;
   create table ebay_order_label_clear_events(id uuid,order_ids uuid[],reason text,requested_via text,
    previous_order_labels jsonb, previous_label_events jsonb);
   create table ebay_label_tracking_jobs(event_id uuid,order_id uuid,state text check(state in ('queued','review')),
    ticket uuid,run_id uuid,lease_until timestamptz,updated_at timestamptz,detail text);
   update ebay_orders set label_file_path='${path}',buyer_username='buyer-a',label_metadata='{"trackingNumber":"${track}"}';
   insert into ebay_order_label_events(id,order_ids,order_line_ids,order_numbers,action,label_file_path,label_metadata)
    values('${worker}',array['${oid}','${oid2}']::uuid[],array['${lid}','${lid2}']::uuid[],
      array['11-11111-11111','22-22222-22222'],'attached','${path}','{"trackingNumber":"${track}"}'),
    ('${other}',array['${oid}']::uuid[],array['${lid}']::uuid[],array['11-11111-11111'],
      'extra_label','new.pdf','{"trackingNumber":"${fresh}"}');`);
  const migration=await readFile(new URL('../supabase/migrations/20261229063500_remove_pending_shipping_label.sql',import.meta.url),'utf8');
  await db.exec(migration.replace(/^begin;/i,'').replace(/commit;\s*$/i,''));
  assert.equal((await scan(await begin(),track)).ready,true);
  const result=await scalar('select remove_pending_shipping_label($1,$2) value',
    [path,JSON.stringify([{order_id:oid,event_ids:[worker],is_primary:true,uploaded_at:null}])]);
  assert.equal(result.promoted,1);
  assert.deepEqual((await db.query("select line_id,tracking from shipping_label_scan_index where platform='ebay' order by line_id")).rows,
    [{line_id:lid,tracking:fresh},{line_id:lid2,tracking:track}]);
  assert.deepEqual((await db.query('select order_ids,order_line_ids from ebay_order_label_events where id=$1',[worker])).rows,
    [{order_ids:[oid2],order_line_ids:[lid2]}]);
  await db.exec('savepoint before_stale_close');
  await assert.rejects(close(),/Scan and match/);
  await db.exec('rollback to savepoint before_stale_close');
  const sid=await begin();
  assert.equal((await scan(sid,track)).ready,false);
  assert.equal((await scan(sid,fresh)).ready,true);
  await close();
 } finally {await db.exec('rollback');}
});
test('old clients and direct normal completions are blocked until an actual match',async()=>{
 await assert.rejects(close(),/Scan and match/);
 const sid=await begin();await assert.rejects(close(),/Scan and match/);
 const result=await scan(sid,track);assert.equal(result.ready,true);assert.equal(result.items[0].match_kind,'full');
 await close();assert.equal((await read(sid)).completed,true);
 assert.equal(await scalar('select count(*)::int value from shipping_label_scan_checks where consumed_at is not null'),1);
});
test('wrong customer is rejected and clears any earlier green result',async()=>{
 const sid=await begin();await scan(sid,track);const result=await scan(sid,wrong);
 assert.equal(result.ok,false);assert.match(result.message,/Wrong shipping label/);assert.equal(result.ready,false);
 await assert.rejects(close(),/Scan and match/);
 assert.equal(await scalar('select count(*)::int value from shipping_label_scan_attempts'),2);
});
test('carrier prefixes, whitespace, leading zeroes, and unique 12-character fragments work',async()=>{
 for(const code of [']C142020001'+track,track.slice(-12),'00'+track+'9988',track.replace(/(.{4})/g,'$1 ')]){
  const sid=await begin();const result=await scan(sid,code);assert.equal(result.ok,true,code);assert.equal(result.ready,true,code);
 }
 assert.equal((await scan(await begin(),track.slice(-6))).ok,false);
});
test('ambiguous fragments across another customer or historical label never pass',async()=>{
 await db.query('update ebay_orders set label_metadata=$1 where id=$2',[{trackingNumber:'9500100000'+track.slice(-12)},oid2]);
 await db.exec(`set test.actor='';update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1 where id='${lid2}';set test.actor='${worker}';`);
 const sid=await begin();const result=await scan(sid,track.slice(-12));assert.equal(result.ok,false);assert.match(result.message,/more than one/);
 assert.equal((await scan(sid,track)).ready,true,'full code disambiguates');
});
test('short carrier tracking is accepted in full but never as a short partial',async()=>{
 await db.query('update ebay_orders set label_metadata=$1 where id=$2',[{trackingNumber:'1234567890'},oid]);
 const sid=await begin();assert.equal((await scan(sid,'1234567890')).ready,true);
 assert.equal((await scan(sid,'34567890')).ok,false);
});
test('full wrong-customer match wins over a fragment inside the selected label',async()=>{
 const partial=track.slice(-12);
 await db.query('update ebay_orders set label_metadata=$1 where id=$2',[{trackingNumber:partial},oid2]);
 const result=await scan(await begin(),partial);assert.equal(result.ok,false);assert.match(result.message,/Wrong shipping label/);
});
test('saved label shared with another customer fails even on a full scan',async()=>{
 await db.query('update ebay_orders set label_metadata=$1 where id=$2',[{trackingNumber:track},oid2]);
 assert.equal((await scan(await begin(),track)).ok,false);
});
test('selection, quantities, customer and label changes invalidate proof',async()=>{
 const sid=await begin();await scan(sid,track);
 await db.query('update ebay_order_lines set quantity=2 where id=$1',[lid]);
 assert.equal((await read(sid)).valid,false);await assert.rejects(close(),/Scan and match/);
 const next=await begin();await scan(next,track);await db.query("update ebay_orders set label_file_path='replacement.pdf' where id=$1",[oid]);
 await assert.rejects(close(),/Scan and match/);
 const last=await begin();await scan(last,track);await db.query("update ebay_orders set buyer_username='changed-buyer' where id=$1",[oid]);await assert.rejects(close(),/Scan and match/);
 await assert.rejects(close(lid2),/Scan and match/);
});
test('phone checks are staff-only, bound to a phone, and usable by the desktop owner',async()=>{
 const sid=await begin();await db.exec(`set test.actor='${phone}';set role authenticated;`);
 await assert.rejects(read(sid),/another worker/);
 assert.equal((await scalar('select read_shipping_label_scan($1,true) value',[sid])).phone_connected,true);
 await scan(sid,track);
 await db.exec(`reset role;set test.actor='${other}';`);await assert.rejects(scalar('select read_shipping_label_scan($1,true) value',[sid]),/another worker/);
 await db.exec(`set test.actor='${worker}';`);await close();
 assert.equal(await scalar('select scanned_by::text value from shipping_label_scan_checks'),phone);
});
test('anonymous, nonstaff, expired, cancelled and replaced sessions fail closed',async()=>{
 await db.exec("set test.actor=''");await assert.rejects(begin(),/staff sign-in/);
 await db.exec(`set test.actor='${worker}';set test.staff='no'`);await assert.rejects(begin(),/staff sign-in/);
 await db.exec("set test.staff='yes'");const sid=await begin();await scan(sid,track);
 await db.query("update shipping_label_scan_sessions set expires_at=now()-interval '1 second' where id=$1",[sid]);await assert.rejects(close(),/Scan and match/);
 const next=await begin();await scan(next,track);await scalar('select cancel_shipping_label_scan($1) value',[next]);await assert.rejects(close(),/Scan and match/);
 const last=await begin();await scan(last,track);await begin();await assert.rejects(close(),/Scan and match/);
});
test('partial quantity shipments require a fresh scan for the remainder and cannot replay',async()=>{
 await db.query('update ebay_order_lines set quantity=2 where id=$1',[lid]);
 const sid=await begin();await scan(sid,track);
 await db.query("update ebay_order_lines set line_status='partially_fulfilled',fulfilled_quantity=1,fulfilled_at=now() where id=$1",[lid]);
 await assert.rejects(close(),/Scan and match/);const next=await begin();await scan(next,track);await close();
 assert.equal(await scalar('select sum(completed_quantity)::int value from shipping_label_scan_checks'),2);
});
test('one scan covers same-package items; other packages must also be scanned',async()=>{
 await db.query("update ebay_orders set buyer_username='buyer-a' where id=$1",[oid2]);
 let sid=await begin('ebay',[lid,lid2]);await scan(sid,track);await assert.rejects(close(),/Scan and match/);
 assert.equal((await scan(sid,wrong)).ready,true);await db.query("update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1");
 assert.equal((await read(sid)).completed,true);
});
test('mixed buyers cannot share a packing check and bulk PDF rows are scoped to order',async()=>{
 await assert.rejects(begin('ebay',[lid,lid2]),/one customer/);
 const meta={trackingNumbers:[track,wrong],labelRows:[{orderIds:['11-11111-11111'],trackingNumbers:[track]},{orderIds:['22-22222-22222'],trackingNumbers:[wrong]}]};
 await db.query('update ebay_orders set label_metadata=$1',[meta]);
 assert.equal((await scan(await begin(),wrong)).ok,false);assert.equal((await scan(await begin(),track)).ready,true);
});
test('missing tracking blocks; old replaced extra labels cannot verify',async()=>{
 await db.query("insert into ebay_order_label_events(order_ids,action,label_file_path,label_metadata,created_at) values($1,'extra_label','old.pdf',$2,now()-interval '1 day'),($1,'replaced','a.pdf',$3,now())",[[oid],{trackingNumber:wrong},{trackingNumber:track}]);
 assert.equal((await scan(await begin(),wrong)).ok,false);
 await db.query("update ebay_orders set label_metadata='{}' where id=$1",[oid]);await assert.rejects(begin(),/full tracking/);
});
test('TikTok and Whatnot enforce the same scan and saved-label scope',async()=>{
 await db.exec(`insert into tiktok_orders values('${oid}','500000000001','tk-buyer','TikTok Customer');insert into tiktok_order_lines(id,order_id,title,tracking_number) values('${lid}','${oid}','Ring','123456789012');
 insert into tiktok_order_documents(order_id,kind,path,tracking_number) values('${oid}','label','tk.pdf','123456789012');
 insert into whatnot_orders values('600000000001','wn-buyer','wn-user','Whatnot Customer');insert into whatnot_order_lines(id,order_id,title,tracking_number,shipment_id,shipment_status) values('700000000001','600000000001','Watch','123456789099','shipment','label_generated');`);
 await assert.rejects(db.exec('update tiktok_order_lines set fulfilled_at=now()'),/Scan and match/);
 await assert.rejects(db.exec("update whatnot_order_lines set work_state='completed'"),/Scan and match/);
 await scan(await begin('tiktok',[lid]),'123456789012');await db.exec('update tiktok_order_lines set fulfilled_at=now()');
 await scan(await begin('whatnot',['700000000001']),'123456789099');await db.exec("update whatnot_order_lines set work_state='completed'");
});
test('failed completion rolls proof consumption back and cancellations need no scan',async()=>{
 const sid=await begin();await scan(sid,track);
 await db.exec('begin');await close();await db.exec('rollback');assert.equal((await read(sid)).completed,false);await close();
 await db.query("update ebay_order_lines set line_status='cancelled' where id=$1",[lid2]);
});
test('quantity or customer cannot be changed in the same write that closes a scanned item',async()=>{
 const sid=await begin();await scan(sid,track);
 await assert.rejects(db.query("update ebay_order_lines set order_id=$1,line_status='fulfilled',fulfilled_quantity=1 where id=$2",[oid2,lid]),/shipment changed/);
 await assert.rejects(db.query("update ebay_order_lines set quantity=2,line_status='fulfilled',fulfilled_quantity=2 where id=$1",[lid]),/shipment changed/);
 await close();
});
test('clients cannot forge or edit verification rows',async()=>{
 await begin();await db.exec('set role authenticated');
 await assert.rejects(db.exec("update shipping_label_scan_checks set scanned_at=now()"),/permission denied/);
 await assert.rejects(db.exec('select * from shipping_label_scan_sources'),/permission denied/);
 await assert.rejects(db.exec('select * from shipping_label_scan_index'),/permission denied/);
 await assert.rejects(db.exec("select refresh_shipping_label_scan_index('ebay',array[]::text[])"),/permission denied/);
 await assert.rejects(db.exec("select shipping_scan_line_context('ebay','x')"),/permission denied/);
 await db.exec('reset role');
});
test('label index follows extra labels, replacements, moves and deletes atomically',async()=>{
 const extra='9500100000000012345678';
 const event=await scalar("insert into ebay_order_label_events(order_ids,action,label_file_path,label_metadata) values($1,'extra_label','extra.pdf',$2) returning id value",[[oid],{trackingNumber:extra}]);
 assert.equal((await scan(await begin(),extra)).ready,true);
 await db.query('delete from ebay_order_label_events where id=$1',[event]);
 assert.equal((await scan(await begin(),extra)).ok,false);
 await db.exec('begin');await db.query('update ebay_orders set label_metadata=$1 where id=$2',[{trackingNumber:extra},oid]);
 assert.equal((await scan(await begin(),extra)).ready,true);await db.exec('rollback');
 assert.equal((await scan(await begin(),track)).ready,true);
 await db.query('update ebay_order_lines set order_id=$1 where id=$2',[oid2,lid]);
 assert.equal((await scan(await begin(),track)).ok,false);assert.equal((await scan(await begin(),wrong)).ready,true);
 await db.query('delete from ebay_order_lines where id=$1',[lid]);
 assert.equal(await scalar('select count(*)::int value from shipping_label_scan_index where line_id=$1',[lid]),0);
});
test('TikTok document deletion and Whatnot PDF snapshots refresh the indexed label coverage',async()=>{
 await db.exec(`insert into tiktok_orders values('${oid}','500000000001','tk-buyer','TikTok Customer');insert into tiktok_order_lines(id,order_id,title,tracking_number) values('${lid}','${oid}','Ring','123456789012');
 insert into tiktok_order_documents(order_id,kind,path,tracking_number) values('${oid}','label','tk.pdf','123456789012');
 insert into whatnot_orders values('600000000001','wn-buyer','wn-user','Whatnot Customer');insert into whatnot_order_lines(id,order_id,title,tracking_number) values('700000000001','600000000001','Watch','123456789099');
 insert into whatnot_order_files(path,kind,line_ids,snapshot) values('wn.pdf','label',array['700000000001'],'[{"id":"700000000001","quantity":1,"tracking_number":"123456789099"}]');`);
 assert.equal((await scan(await begin('tiktok',[lid]),'123456789012')).ready,true);
 await db.exec('delete from tiktok_order_documents');await assert.rejects(begin('tiktok',[lid]),/saved shipping label/);
 assert.equal((await scan(await begin('whatnot',['700000000001']),'123456789099')).ready,true);
 await db.exec('update whatnot_order_lines set quantity=2');await assert.rejects(begin('whatnot',['700000000001']),/saved shipping label/);
 await db.exec('update whatnot_order_lines set quantity=1');assert.equal((await scan(await begin('whatnot',['700000000001']),'123456789099')).ready,true);
 await db.exec('delete from whatnot_order_files');await assert.rejects(begin('whatnot',['700000000001']),/saved shipping label/);
});
test('the existing eBay completion RPC is blocked without a scan and retains its photos after a match',async()=>{
 await db.exec(`alter table ebay_orders add column status text default 'pending',add column updated_at timestamptz;
 alter table ebay_order_lines add column item_number text,add column custom_label text,add column fulfilled_by uuid,add column fulfilled_by_email text,
 add column internal_item_id uuid,add column stock_location_row_id uuid,add column location_id uuid,add column sale_id uuid,add column sale_item_id uuid,
 add column stock_transaction_id uuid,add column notes text,add column updated_at timestamptz;
 create table store_locations(id uuid primary key,name text);
 create table ebay_order_admin_events(action text,order_ids uuid[],order_line_ids uuid[],notes text,signed_by uuid,signed_by_email text,
 checkout_store_id uuid,gps_latitude numeric,gps_longitude numeric,gps_accuracy_meters numeric,gps_captured_at timestamptz,gps_status text,payload jsonb);`);
 const sql=await readFile(new URL('../supabase/migrations/20260517134000_no_inventory_order_evidence_repository.sql',import.meta.url),'utf8');
 await db.exec(sql.slice(sql.indexOf('create or replace function public.complete_ebay_order_lines_without_inventory_evidence(')));
 const complete=()=>db.query("select * from complete_ebay_order_lines_without_inventory_evidence($1,_evidence_photos=>'[{\"path\":\"fixture-packing-photo.jpg\"}]'::jsonb)",[[lid]]);
 await assert.rejects(complete(),/Scan and match/);
 await scan(await begin(),track);assert.deepEqual((await complete()).rows,[{updated_lines:1,updated_orders:1}]);
 assert.equal(await scalar("select payload#>>'{evidence_photos,0,path}' value from ebay_order_admin_events"),'fixture-packing-photo.jpg');
 assert.equal(await scalar('select completed_quantity value from shipping_label_scan_checks'),1);
});
