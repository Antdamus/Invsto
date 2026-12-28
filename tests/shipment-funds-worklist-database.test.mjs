import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {shipmentOrders} from '../shipment-funds-scan-queue.mjs';

test('live report only skips delivered releases and reacts to a changing hold, case, payment or refund',async t=>{
 const db=new PGlite(); t.after(()=>db.close());
 const migration=async file=>readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8');
 await db.exec(`
 create role anon; create role authenticated; create schema auth;
 create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
 create function can_manage_inventory() returns boolean language sql as $$select true$$;
 create table employees(user_id uuid, active boolean, role text);
 insert into employees values(auth.uid(),true,'admin');
 create table shipment_watch_packages(id text primary key,carrier text,tracking_number text,last_checked_at timestamptz,last_error text,
   due_at timestamptz, accepted_at timestamptz,delivered_at timestamptz,marketplace_delivered boolean default false,stopped_at timestamptz,
   last_movement_at timestamptz,movement_checked_at timestamptz,estimated_delivery_date date,eta_checked_at timestamptz);
 create table shipment_watch_items(package_id text,platform text,order_id text,order_number text);
 create function shipment_watch_state(shipment_watch_packages) returns text language sql as $$
   select case when ($1).delivered_at is not null or ($1).marketplace_delivered then 'delivered' else 'awaiting' end $$;
 create table queue_result(data jsonb); insert into queue_result values('[]');
 create function shipment_funds_scan_queue(text) returns jsonb language sql as $$select data from public.queue_result$$;
 create table ebay_orders(id text primary key,order_number text,updated_at timestamptz,raw_payload jsonb default '{}');
 create table ebay_report_watch(order_number text,active boolean,state_at timestamptz);
 create table ebay_account_holds(singleton boolean default true,entries jsonb);
 insert into ebay_account_holds(entries) values('[]');
 create table ebay_return_cases(order_id text,order_number text,status text,ebay_status text,updated_at timestamptz default now());
 create table weekly_ebay_payment_observations(order_number text,checked_at timestamptz,funds text);
 create table weekly_ebay_sale_updates(order_number text,modified_at timestamptz,changes jsonb);
 create table ebay_finance_jobs(job_key text,last_checked_at timestamptz,state text,updated_at timestamptz);
 create table tiktok_orders(order_number text,updated_at timestamptz,cancel_return text,reopened_at timestamptz);
 create table whatnot_orders(id text,source_updated_at timestamptz,cancelled_at timestamptz);
 create table weekly_sales_refunds(market text,order_number text,state text,item_amount numeric,currency text,source_updated_at timestamptz);
 create table weekly_sales_settlements(market text,order_number text,currency text,checked_at timestamptz);
 create table weekly_sales_feed(market text,state text,through_at timestamptz);
 insert into weekly_sales_feed values('whatnot','ready',now()),('tiktok','ready',now());
 insert into ebay_orders(id,order_number,updated_at)
 select v,'n-'||v,now()-interval '60 days' from unnest(array['released','shipped','held','unclear','split','combined','stopped']) v;
 insert into ebay_report_watch(order_number,active,state_at)
 select order_number,id='held',now()-interval '40 days' from ebay_orders where id<>'unclear';
 insert into shipment_watch_packages(id,delivered_at,stopped_at,accepted_at)
 select id,case when id<>'shipped' then now()-interval '30 days' end,case when id='stopped' then now() end, now()-interval '31 days' from ebay_orders;
 insert into shipment_watch_items select id,'ebay',id,order_number from ebay_orders;
 insert into shipment_watch_items values ('held','ebay','released','n-released'),('shipped','ebay','split','n-split');
 insert into shipment_watch_packages(id,marketplace_delivered) values('tt',true),('wn',true);
 insert into shipment_watch_items values('tt','tiktok','tt','tt'),('wn','whatnot','wn','wn');
 insert into tiktok_orders values('tt',now()-interval '1 month',null,null);
 insert into whatnot_orders values('wn',now()-interval '1 month',null);
 insert into weekly_sales_settlements values ('tiktok','tt','USD',now()-interval '2 days');
 `);
 const background=await migration('20261101150000_ebay_background_report_refresh.sql');
 await db.exec(background.slice(background.indexOf('create function public.ebay_sale_watch_state'),background.indexOf('create function public.ebay_observe_report_funds')));
 await db.exec(await migration('20261224003000_shipment_funds_worklist.sql'));
 await db.exec(`
   alter table ebay_orders add buyer_username text, add tracking_number text, add label_metadata jsonb, add ship_by_date timestamptz, add shipped_on_date timestamptz;
   alter table ebay_report_watch add seller_shipping_status text;
   create table ebay_order_lines(id text,order_id text,line_status text,raw_payload jsonb);
   create table shipping_label_scan_index(platform text,line_id text,order_number text,tracking text);
   alter table tiktok_orders add id text, add buyer_username text, add stage text, add marketplace_status text, add ship_by_date date;
   create table tiktok_order_lines(id text,order_id text,tracking_number text,fulfilled_at timestamptz,cancelled_at timestamptz);
   create table tiktok_order_cancellations(order_id text,pending boolean);
   create table tiktok_inventory_attachments(line_id text,quantity int,consumed_quantity int);
   alter table whatnot_orders add username text, add status text;
   create table whatnot_order_lines(id text,order_id text,tracking_number text,work_state text,shipment_status text,ship_by_date date);
   create function whatnot_line_scope(whatnot_order_lines,whatnot_orders) returns text language sql as $$select ($1).work_state $$;
   insert into ebay_orders(id,order_number,tracking_number) values ('new','n-new',null),('label','n-label','  '),('other','other','other'),('cancel','n-cancel',null);
   insert into ebay_order_lines(id,order_id,line_status) values ('l1','new','pending'),('l2','new','partially_fulfilled'),
     ('l3','label','pending'),('l4','other','pending'),('l5','cancel','cancelled'),('l6','shipped','pending');
   insert into shipping_label_scan_index values ('ebay','l3','n-label','t1'),('ebay','l3','n-label','t2');
   insert into tiktok_orders(id,order_number,stage,marketplace_status) values('tk','tk','pending','To ship'),('done','done','completed','Completed');
   insert into tiktok_order_lines values('tk','tk',null,null,null),('done','done','t',null,null);
   insert into whatnot_orders(id,status) values('w2','pending_fulfillment');
   insert into whatnot_order_lines values('wl','w2','wtr','pending',null,null);
 `);
 await db.exec(await migration('20261224010500_shipment_funds_check_result.sql'));
 await db.exec(await migration('20261226212000_shipment_funds_movement.sql'));
 await db.exec(await migration('20261228185000_shipment_delivery_estimates.sql'));
 await db.exec(`update ebay_orders set raw_payload='{"order":{
   "fulfillmentStartInstructions":[{"minEstimatedDeliveryDate":"2026-12-30T08:00:00Z","maxEstimatedDeliveryDate":"2027-01-02T08:00:00Z","shippingStep":{"shipTo":"private"}},
     {"maxEstimatedDeliveryDate":"2027-01-03T08:00:00Z"}],
   "paymentSummary":{"payments":[{"paymentHolds":[{"holdState":"HELD","expectedReleaseDate":"2027-01-07T20:00:00Z","releaseDate":"2026-12-02"},
     {"holdState":"RELEASED","expectedReleaseDate":"2027-01-08T20:00:00Z"}]}]}
 }}' where id='shipped'`);
 await db.exec("update shipment_watch_packages set last_error='carrier check error',estimated_delivery_date='2026-12-29',eta_checked_at='2026-12-25T04:00Z',last_movement_at='2026-12-24T01:00Z',movement_checked_at='2026-12-25T03:00Z' where id='shipped'");
 const work=async(market='all')=>(await db.query('select shipment_funds_worklist($1) as result',[market])).rows[0].result;
 const ids=async(market)=>(await work(market)).orders.map(o=>o.order_id).sort();
 const scoped=await work();
 const estimate=scoped.orders.find(o=>o.order_id==='shipped');
 assert.deepEqual(estimate.delivery_windows,[['2026-12-30T08:00:00Z','2027-01-02T08:00:00Z'],[null,'2027-01-03T08:00:00Z']]);
 assert.deepEqual(estimate.release_estimates,['2027-01-07T20:00:00Z']);
 assert.ok(scoped.orders.filter(o=>o.order_id!=='shipped').every(o=>o.delivery_windows===null&&o.release_estimates===null));
 assert.ok(!JSON.stringify(scoped).includes('private'));
 const shipped=scoped.packages.find(p=>p.id==='shipped');
 assert.equal(shipped.estimated_delivery_date,'2026-12-29');
 assert.equal(Date.parse(shipped.eta_checked_at),Date.parse('2026-12-25T04:00Z'));
 assert.equal(Date.parse(shipped.last_movement_at),Date.parse('2026-12-24T01:00Z'));
 assert.equal(Date.parse(shipped.movement_checked_at),Date.parse('2026-12-25T03:00Z'));
 assert.equal(scoped.packages.find(p=>p.id==='shipped').check_failed,true);
 assert.equal(scoped.packages.find(p=>p.id==='held').check_failed,false);
 assert.ok(scoped.packages.every(p=>!('last_error' in p)));
 assert.equal(scoped.packing.length,5);
 assert.deepEqual((await work('ebay')).packing.map(o=>[o.order_id,o.tracking]),[['label','t1 / t2'],['new',null],['other','other']]);
 assert.deepEqual((await work('tiktok')).packing.map(o=>o.order_id),['tk']);
 assert.deepEqual((await work('whatnot')).packing.map(o=>o.order_id),['w2']);
 assert.equal(scoped.history_orders,3);
 assert.deepEqual(await ids(),['held','shipped','split','unclear','wn']);
 assert.deepEqual(await ids('ebay'),['held','shipped','split','unclear']);
 assert.deepEqual(scoped.packages.find(p=>p.id==='held').orders,['ebay:held']);
 assert.deepEqual(scoped.packages.filter(p=>p.orders.includes('ebay:split')).map(p=>p.id).sort(),['shipped','split']);
 assert.ok(!scoped.packages.some(p=>p.id==='stopped'));
 await db.exec("update ebay_account_holds set entries='[{\"kind\":\"sale\",\"oid\":\"n-released\"},{\"kind\":\"reserve\",\"oid\":\"n-combined\"}]'");
 assert.ok((await ids()).includes('released') && (await ids()).includes('combined'));
 await db.exec("update ebay_account_holds set entries='[]'; insert into ebay_return_cases values(null,'n-released','open','OPEN',now())");
 assert.ok((await ids()).includes('released'));
 await db.exec("update ebay_return_cases set status='closed',ebay_status='CLOSED'");
 assert.ok(!(await ids()).includes('released'));
 await db.exec("update ebay_return_cases set order_number=null,order_id='released',status='open',ebay_status='CLOSED_ESCALATED'");
 assert.ok((await ids()).includes('released'));
 await db.exec("delete from ebay_return_cases;insert into weekly_ebay_sale_updates values('n-released',now(),'{\"refunds\":[{\"refundStatus\":\"PENDING\"}]}')");
 assert.ok((await ids()).includes('released'));
 await db.exec("delete from weekly_ebay_sale_updates;update ebay_report_watch set active=true where order_number='n-released'");
 assert.ok((await ids()).includes('released'));
 await db.exec("update ebay_report_watch set active=false where order_number='n-released';insert into weekly_ebay_payment_observations values('n-released',now(),'mixed')");
 assert.ok((await ids()).includes('released'));
 await db.exec("delete from weekly_ebay_payment_observations;insert into ebay_finance_jobs values('n-released',null,'failed',now()-interval '50 days')");
 assert.ok(!(await ids()).includes('released'));
 await db.exec("update ebay_finance_jobs set updated_at=now()");
 assert.ok((await ids()).includes('released'));
 await db.exec(`delete from ebay_finance_jobs;
   update ebay_orders set raw_payload='{"ebayFinance":{"transactions":[{"transactionType":"REFUND","transactionStatus":"PENDING"}]}}' where id='released'`);
 assert.ok((await ids()).includes('released'));
 await db.exec("insert into weekly_sales_refunds values('tiktok','tt','pending',null,'USD',now())");
 assert.deepEqual(await ids('tiktok'),['tt']);
 await db.exec("update queue_result set data='[{\"platform\":\"ebay\",\"order_id\":\"other\",\"order_number\":\"other\",\"shared_label\":true,\"is_open\":true,\"package_id\":\"combined\"}]'");
 const open=await work();
 assert.ok(!open.packing.some(o=>o.order_id==='other'));
 assert.ok(open.orders.some(o=>o.order_id==='combined'));
 assert.equal(shipmentOrders(open,'all',open.queue).orders.find(o=>o.order_id==='other').queueState,'open');
 const old=open.orders.find(o=>o.order_id==='held').revision;
 await db.exec("update ebay_orders set updated_at=now() where id='held'");
 assert.notDeepEqual((await work()).orders.find(o=>o.order_id==='held').revision,old);
 await assert.rejects(work('invalid'),/Unknown marketplace/);
 await db.exec("set role anon");await assert.rejects(work(),/permission denied/);
 await db.exec("reset role; update employees set active=false; set role authenticated");
 await assert.rejects(db.query("select shipment_funds_packing('all','[]')"),/permission denied/);
 await assert.rejects(work(),/Active admin/);
});
