import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test,before,after,beforeEach} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
const migration=await readFile(new URL('../supabase/migrations/20261208010000_clear_avisaa_pending_labels.sql',import.meta.url),'utf8');
const ids=['f75e1802-080a-4446-b248-3a5cb5fe61ea','984b74a6-b7e2-442e-bc87-a1f27c54a3d5'];
const events=['be06b1d0-5c28-4e68-8782-65b3a28b8e50','f86afc91-b37c-4821-a3f3-c2451442c0dd','bc2cbc28-ad25-4555-9f0e-bb37545eca5b'];
const other='00000000-0000-4000-8000-000000000009';
let db;
before(async()=>{
 db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$select null::uuid$$;
 create table employees(user_id uuid,active boolean,role text);
 create table ebay_orders(id uuid primary key,order_number text,buyer_username text,status text,label_status text,
 label_storage_bucket text default 'ebay-labels',label_file_path text,label_uploaded_at timestamptz default now(),
 label_uploaded_by uuid,label_metadata jsonb default '{}',tracking_number text,ebay_shipment_id text,updated_at timestamptz default now());
 create table ebay_order_lines(id uuid primary key default gen_random_uuid(),order_id uuid,line_status text default 'pending',fulfilled_quantity int default 0,fulfilled_at timestamptz);
 create table ebay_order_label_events(id uuid primary key,order_ids uuid[],action text,label_file_path text,
 label_storage_bucket text default 'ebay-labels',label_metadata jsonb default '{}',created_at timestamptz default now(),
 constraint ebay_order_label_events_action_check check(action in ('attached','replaced','tracking_backfilled','extra_label')));`);
 // A fresh install must create the audit schema without inventing production records.
 await db.exec(migration);
});
after(()=>db?.close());
beforeEach(async()=>{
 await db.exec('rollback;truncate ebay_order_label_clear_events,ebay_order_label_events,ebay_order_lines,ebay_orders;');
 for(let i=0;i<2;i++){
  await db.query(`insert into ebay_orders(id,order_number,buyer_username,status,label_status,label_file_path,tracking_number,ebay_shipment_id,label_metadata)
   values($1,$2,'avisaa1','pending','label_uploaded',$3,'old-tracking','shipment','{"trackingNumber":"old-tracking"}')`,[ids[i],['20-15474-42673','24-15481-90217'][i],`label-${i}.pdf`]);
  await db.query('insert into ebay_order_lines(order_id) values($1)',[ids[i]]);
 }
 await db.query(`insert into ebay_orders(id,order_number,buyer_username,status,label_status,label_file_path,tracking_number)
  values($1,'08-15521-63970','omar28legend','pending','label_uploaded','correct-label.pdf','386313465640')`,[other]);
 for(let i=0;i<3;i++) await db.query(`insert into ebay_order_label_events(id,order_ids,action,label_file_path,label_metadata)
  values($1,$2,$3,$4,$5)`,[events[i],[ids[Math.min(i,1)]],i===2?'extra_label':'attached',`label-${i}.pdf`,{trackingNumber:i===2?'386313465640':'old-tracking'}]);
});
test('clears only authorized associations, preserves exact evidence and leaves orders pending',async()=>{
 const priorEvents=(await db.query('select to_jsonb(e) value from ebay_order_label_events e order by id')).rows.map(row=>row.value);
 const otherBefore=(await db.query('select * from ebay_orders where id=$1',[other])).rows;
 const linesBefore=(await db.query('select * from ebay_order_lines order by id')).rows;
 await db.exec(migration);
 const orders=(await db.query('select * from ebay_orders where id=any($1)',[ids])).rows;
 assert.equal(orders.length,2);
 for(const o of orders){assert.equal(o.status,'pending');assert.equal(o.label_status,'awaiting_label');assert.equal(o.label_file_path,null);assert.equal(o.tracking_number,'');assert.equal(o.ebay_shipment_id,null);assert.deepEqual(o.label_metadata,{});}
 assert.deepEqual((await db.query('select * from ebay_orders where id=$1',[other])).rows,otherBefore);
 assert.deepEqual((await db.query('select * from ebay_order_lines order by id')).rows,linesBefore);
 const cleared=(await db.query('select * from ebay_order_label_events order by id')).rows;
 assert.ok(cleared.every(e=>e.action==='cleared'&&e.label_file_path&&e.label_metadata.clearAuditId));
 const audit=(await db.query('select * from ebay_order_label_clear_events')).rows;
 assert.equal(audit.length,1);assert.equal(audit[0].previous_order_labels.length,2);
 assert.deepEqual(audit[0].previous_label_events.sort((a,b)=>a.id.localeCompare(b.id)),priorEvents);
 await db.exec(migration);
 assert.equal((await db.query('select * from ebay_order_label_clear_events')).rows.length,1);
});
test('a newly added label aborts the correction without changing saved associations',async()=>{
 await db.query("insert into ebay_order_label_events(id,order_ids,action,label_file_path) values(gen_random_uuid(),$1,'extra_label','new-label.pdf')",[[ids[0]]]);
 await assert.rejects(db.exec(migration),/Saved labels changed/);await db.exec('rollback');
 assert.equal((await db.query("select * from ebay_orders where label_status='label_uploaded'")).rows.length,3);
 assert.equal((await db.query('select * from ebay_order_label_clear_events')).rows.length,0);
});
test('an order already packed cannot be cleared by this pending-order correction',async()=>{
 await db.query("update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1,fulfilled_at=now() where order_id=$1",[ids[0]]);
 await assert.rejects(db.exec(migration),/Packing state changed/);await db.exec('rollback');
 assert.equal((await db.query("select * from ebay_order_label_events where action='cleared'")).rows.length,0);
});
test('a label shared with another customer fails closed',async()=>{
 await db.query('update ebay_order_label_events set order_ids=array_append(order_ids,$1) where id=$2',[other,events[2]]);
 await assert.rejects(db.exec(migration),/Saved labels changed/);await db.exec('rollback');
 assert.equal((await db.query('select * from ebay_order_label_clear_events')).rows.length,0);
});
