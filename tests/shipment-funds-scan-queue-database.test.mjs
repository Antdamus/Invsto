import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('only admins can read live queue membership and matching scanned labels across marketplaces',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(`
  create role anon; create role authenticated; create schema auth;
  create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
  create table employees(user_id uuid, active boolean, role text);
  insert into employees values(auth.uid(),true,'admin');
  create table shipment_watch_packages(id text,tracking_number text,accepted_at timestamptz,delivered_at timestamptz,marketplace_delivered boolean default false,stopped_at timestamptz,review_reason text);
  create table shipment_watch_items(package_id text,platform text,order_id text,order_number text,buyer text,label_refs jsonb);
  create table shipping_label_scan_index(platform text,line_id text,order_number text,buyer text,tracking text,label_ref text);
  create table ebay_orders(id text,order_number text,buyer_username text);
  create table ebay_order_lines(id text,order_id text,line_status text);
  create table tiktok_orders(id text,order_number text,buyer_username text,stage text default 'pending',marketplace_status text default 'To ship',reopened_at timestamptz,cancel_return text);
  create table tiktok_order_lines(id text,order_id text,fulfilled_at timestamptz,cancelled_at timestamptz);
  create table tiktok_order_cancellations(order_id text,pending boolean);
  create table tiktok_inventory_attachments(line_id text,quantity int,consumed_quantity int);
  create table whatnot_orders(id text,username text,status text);
  create table whatnot_order_lines(id text,order_id text,work_state text);
  create function whatnot_line_scope(whatnot_order_lines,whatnot_orders) returns text language sql as $$select case when ($2).status='completed' then 'history' else ($1).work_state end$$;
  insert into shipment_watch_packages(id,tracking_number,accepted_at,delivered_at,stopped_at) values
   ('scan','track1',now(),null,null),('del','track2',now(),now(),null),('void','void',now(),null,now()),
   ('packing','pack',null,null,null),('future','future',now()+interval '1 day',null,null),
   ('tk','tk',now(),null,null),('wn','wn',now(),null,null);
  insert into ebay_orders select id,id,'buyer' from unnest(array['a','b','c','d','e','f','g','h','i','j','k','l']) id;
  insert into ebay_order_lines select id,id,case when id in ('a','d') then 'fulfilled' when id='b' then 'partially_fulfilled'
   when id='e' then 'cancelled' else 'pending' end from ebay_orders;
  insert into ebay_order_lines values ('b2','b','fulfilled');
  insert into shipment_watch_items values
   ('scan','ebay','a','a','buyer','["pdf1"]'),('scan','ebay','b','b','buyer','["pdf1"]'),
   ('scan','ebay','e','e','buyer','["pdf1"]'),('del','ebay','d','d','buyer','["pdf2"]'),
   ('void','ebay','f','f','buyer','["pdf1"]'),('packing','ebay','g','g','buyer','["pdf1"]'),
   ('future','ebay','h','h','buyer','["pdf1"]'),('scan','ebay','missing','missing','buyer','[]');
  insert into shipping_label_scan_index values
   ('ebay','c','c','buyer','track1','pdf1'),('ebay','k','k','buyer','track2','pdf2'),
   ('ebay','i','i','another','track1','pdf1'),('ebay','j','j','buyer','track1','wrong-pdf'),
   ('ebay','l','l','buyer','other','pdf1'),('ebay','b','b','buyer','track1','pdf1');
  insert into tiktok_orders(id,order_number,buyer_username,marketplace_status) values ('a','a','buyer','Shipped'),('b','b','buyer','To ship'),('c','c','buyer','Completed');
  insert into tiktok_order_lines select id,id,null,null from tiktok_orders;
  insert into tiktok_order_cancellations values ('b',true);
  insert into tiktok_inventory_attachments values ('c',2,1);
  insert into shipment_watch_items select 'tk','tiktok',id,id,'buyer','[]' from tiktok_orders;
  insert into whatnot_orders values ('a','buyer','completed'),('b','buyer','completed');
  insert into whatnot_order_lines values ('w1','a','pending'),('w2','b','completed');
  insert into shipment_watch_items select 'wn','whatnot',id,id,'buyer','[]' from whatnot_orders;
 `);
 const sql=await readFile(new URL('../supabase/migrations/20261223230000_shipment_funds_scan_queue.sql',import.meta.url),'utf8');
 await db.exec(sql);
 const lookup=async market=>(await db.query('select public.shipment_funds_scan_queue($1) as data',[market])).rows[0].data;
 const e=await lookup('ebay');
 assert.deepEqual(e.map(r=>[r.order_id,r.is_open,r.shared_label]).sort(),[
   ['a',false,false],['b',true,false],['c',true,true],['e',false,false],['k',true,true]]);
 assert.equal((await lookup('all')).length,10);
 assert.deepEqual((await lookup('whatnot')).map(r=>[r.order_id,r.is_open]).sort(),[['a',true],['b',false]]);
 assert.deepEqual((await lookup('tiktok')).map(r=>[r.order_id,r.is_open]).sort(),[['a',false],['b',false],['c',true]]);
 await db.exec("update tiktok_orders set reopened_at=now() where id='a'; update ebay_order_lines set line_status='fulfilled' where order_id='b';");
 assert.equal((await lookup('tiktok')).find(r=>r.order_id==='a').is_open,true);
 assert.equal((await lookup('ebay')).find(r=>r.order_id==='b').is_open,false);
 await db.exec("insert into shipment_watch_packages(id,tracking_number,accepted_at) values ('dup','track1',now());");
 assert.equal((await lookup('all')).some(r=>r.platform==='ebay'&&r.order_id==='c'),false);
 await assert.rejects(lookup('invalid'),/Unknown marketplace/);
 await db.exec('set role anon');
 await assert.rejects(lookup('ebay'),/permission denied/);
 await db.exec("reset role;update employees set active=false;set role authenticated");
 await assert.rejects(lookup('all'),/Active admin/);
 await db.exec("reset role;update employees set active=true,role='worker';set role authenticated");
 await assert.rejects(lookup('all'),/Active admin/);
});
