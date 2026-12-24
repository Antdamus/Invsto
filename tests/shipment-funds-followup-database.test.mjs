import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('follow-up evidence respects current issue status, scope, hold reasons, freshness and admin permissions',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
 create table employees(user_id uuid,active boolean,role text);insert into employees values(auth.uid(),true,'admin');
 create table ebay_orders(id text,order_number text,buyer_username text,status text,raw_payload jsonb);
 create table ebay_return_cases(order_id text,order_number text,source_lane text,issue_kind text,ebay_return_id text,ebay_status text,status text);
 create table ebay_report_watch(order_number text,delivery jsonb,browser_checked timestamptz);
 create table ebay_issue_sync_lanes(lane text,last_success_at timestamptz);
 insert into ebay_issue_sync_lanes select lane,now() from unnest(array['return','inquiry','case','payment_dispute']) lane;
 insert into ebay_orders select id,id,'buyer','fulfilled','{}' from unnest(array['clear','return','dispute','closed','cancel','refund','memo','hold-code','escalated','other']) id;
 insert into ebay_return_cases values ('return','return','return','return','r1','ITEM_SHIPPED','open'),
 ('dispute','dispute','payment_dispute','payment_dispute','d1','OPEN','closed'),
 ('closed','closed','return','return','r2','CLOSED','open'),
 ('escalated','escalated','return','return','r3','CLOSED_ESCALATED','open'),
 ('other','other','inquiry','inquiry','i1','OPEN','open');
 update ebay_orders set raw_payload='{"order":{"cancelStatus":{"cancelState":"CANCEL_REQUESTED"}}}' where id='cancel';
 update ebay_orders set raw_payload='{"order":{"paymentSummary":{"refunds":[{"amount":1}]}}}' where id='refund';
 update ebay_orders set raw_payload='{"ebayFinance":{"transactions":[{"transactionType":"SALE","bookingEntry":"CREDIT","transactionStatus":"FUNDS_ON_HOLD","memo":"Funds on hold: open return"}]}}' where id='memo';
 update ebay_orders set raw_payload='{"order":{"paymentSummary":{"payments":[{"paymentHolds":[{"holdState":"HELD","holdReason":"PAYMENT_DISPUTE"}]}]}}}' where id='hold-code';
 insert into ebay_report_watch(order_number,delivery) values ('clear','{"at":"2026-11-20T15:00Z","source":"eBay package delivery record"}');`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261204020000_shipment_funds_followup.sql',import.meta.url),'utf8'));
 const shippingSQL=await readFile(new URL('../supabase/migrations/20261215031500_shipment_ebay_visibility.sql',import.meta.url),'utf8');
 await db.exec(shippingSQL);
 await db.exec(shippingSQL);
 await db.exec(`
   alter table ebay_return_cases add id text, add provider_action_required boolean, add ebay_due_at timestamptz;
   update ebay_return_cases set id='case-'||order_id where order_id is not null;
   create table ebay_order_lines(order_id text,line_status text);
   create table weekly_ebay_sale_updates(order_number text, changes jsonb);
   create table ebay_account_holds(singleton boolean, entries jsonb);
   create table tiktok_orders(id text, order_number text, cancel_return text, marketplace_status text);
   create table tiktok_order_cancellations(order_id text, pending boolean);
   create table whatnot_orders(id text, cancelled_at timestamptz);
   create table weekly_sales_feed(market text,state text,through_at timestamptz);
   create table weekly_sales_refunds(market text,order_number text,state text);
   create function can_manage_inventory() returns boolean language sql as $$select true$$;
   create table shipment_watch_packages(id text,carrier text,tracking_number text,last_checked_at timestamptz,carrier_status text,
    status_details text,last_error text,due_at timestamptz,accepted_at timestamptz,delivered_at timestamptz,marketplace_delivered boolean default false,stopped_at timestamptz);
   create table shipment_watch_items(package_id text,platform text,order_id text,order_number text,buyer text,customer text);
   create function shipment_watch_state(p shipment_watch_packages) returns text language sql as $$
    select case when p.delivered_at is not null then 'delivered' when p.accepted_at is not null then 'moving' else 'awaiting' end$$;
   create function shipment_watch_list(text,text,int,text) returns jsonb language sql as $$select '{"settings":{}}'::jsonb$$;
   insert into shipment_watch_packages(id,accepted_at,delivered_at) values('shared',null,null),('open',now()-interval '9 days',null),
     ('split',null,null),('history',now(),now()),('old',now(),null),('missing',null,null);
   insert into shipment_watch_items(package_id,platform,order_id,order_number)
    select label,'ebay',o,o from (values ('shared','clear'),('shared','clear'),('shared','dispute'),('open','return'),
     ('split','dispute'),('history','return'),('old','closed'),('missing','not-linked')) s(label,o);
   insert into weekly_sales_feed values ('whatnot','ready',now()),('tiktok','ready',now());
   insert into weekly_sales_refunds values ('whatnot','w','pending'),('tiktok','t','inactive');
   insert into tiktok_orders values ('t','t','','New'),('c','c','','New');
   insert into tiktok_order_cancellations values ('c',true);
   insert into whatnot_orders values('w',null),('cancelled',now());
 `);
 await db.exec(await readFile(new URL('../supabase/migrations/20261224015000_shipment_order_issues.sql',import.meta.url),'utf8'));
 await db.exec("insert into ebay_report_watch(order_number,seller_shipping_status,seller_tracking_number,seller_shipping_checked_at) values('closed','label_created','123456789012',now())");
 const fetch=async ids=>(await db.query('select shipment_funds_followup($1) result',[ids.map(order_id=>({platform:'ebay',order_id}))])).rows[0].result;
 await db.exec('set role authenticated');
 const rows=await fetch(['clear','return','dispute','closed','cancel','refund','memo','hold-code','escalated']);
 assert.equal(rows.length,9);assert.ok(!rows.some(r=>r.key==='ebay:other'));
 assert.deepEqual(rows.find(r=>r.key==='ebay:clear').exclusions,[]);assert.ok(rows[0].issues_checked_at);
 assert.equal(rows.find(r=>r.key==='ebay:clear').delivery.at,'2026-11-20T15:00Z');
 assert.deepEqual(rows.find(r=>r.key==='ebay:closed').exclusions,[]);
 const captured=rows.find(r=>r.key==='ebay:closed');
 assert.equal(captured.ebay_shipping.status,'label_created');
 assert.equal(captured.ebay_shipping.tracking,'123456789012');
 assert.equal(captured.delivery,null);
 assert.equal(rows.find(r=>r.key==='ebay:clear').ebay_shipping.status,null);
 for(const id of ['return','dispute','cancel','refund','memo','hold-code','escalated']) assert.ok(rows.find(r=>r.key==='ebay:'+id).exclusions.length,id);
 const index=async filter=>(await db.query('select shipment_watch_index($1) as result',[filter])).rows[0].result;
 const watch=await index('active');
 assert.deepEqual(watch.packages.map(p=>p.id),['old','shared']);
 assert.deepEqual(watch.review_keys,['ebay:dispute']);
 assert.deepEqual([watch.counts.awaiting,watch.counts.moving,watch.counts.order_review,watch.counts.long_transit],[1,1,3,0]);
 assert.equal((await index('all')).packages.length,6);
 assert.equal((await index('long_transit')).packages.length,0);
 assert.deepEqual((await index('order_review')).packages.map(p=>p.id),['missing','open','shared','split']);
 assert.equal(rows.find(r=>r.key==='ebay:dispute').issues[0].case_id,'case-dispute');
 await assert.rejects(db.query("select * from shipment_order_checks('[]')"),/permission denied/);
 const multi=(await db.query('select shipment_funds_followup($1) result',[
  ['tiktok:t','tiktok:c','whatnot:w','whatnot:cancelled'].map(k=>({platform:k.split(':')[0],order_id:k.split(':')[1]}))
 ])).rows[0].result;
 assert.equal(multi.length,4);
 for (const r of multi){assert.ok(r.issues_checked_at);assert.equal(r.exclusions.length,r.key==='tiktok:t'?0:1);}
 await db.exec(`reset role;update ebay_return_cases set ebay_status='RESOLVED' where order_id='dispute';
   insert into weekly_ebay_sale_updates values('clear','{"orderCancelStatus":"CANCEL_REQUESTED"}'),('closed','{"refunds":[{"refundStatus":"PENDING"}]}');
   insert into ebay_account_holds values(true,'[{"kind":"dispute","oid":"other","cents":20}]');set role authenticated`);
 const changed=await fetch(['dispute','clear','closed','other']);
 assert.deepEqual(changed.filter(r=>!r.exclusions.length).map(r=>r.key),['ebay:dispute']);
 assert.equal((await index('active')).counts.awaiting,2);
 await assert.rejects(fetch(Array(51).fill('clear')),/Maximum 50/);
 await db.exec("reset role;update ebay_issue_sync_lanes set last_success_at=null where lane='case';set role authenticated");
 assert.equal((await fetch(['clear']))[0].issues_checked_at,null);
 assert.equal((await index('active')).packages.length,0);
 await db.exec("reset role;delete from ebay_issue_sync_lanes where lane='case';set role authenticated");
 assert.equal((await fetch(['clear']))[0].issues_checked_at,null);
 await db.exec("reset role;update employees set role='worker';set role authenticated");
 const worker=await index('order_review');
 assert.equal(worker.settings.can_finance,false);
 assert.doesNotMatch(JSON.stringify(worker),/case-dispute|OPEN|refund|payment_dispute|hold_memos|due_at":"/);
 await assert.rejects(fetch(['clear']),/admin access/);
 await db.exec('reset role;set role anon');await assert.rejects(fetch(['clear']),/permission denied/);
 }finally{await db.close();}
});
