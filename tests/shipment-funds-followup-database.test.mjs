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
 await assert.rejects(fetch(Array(51).fill('clear')),/Maximum 50/);
 await db.exec("reset role;update ebay_issue_sync_lanes set last_success_at=null where lane='case';set role authenticated");
 assert.equal((await fetch(['clear']))[0].issues_checked_at,null);
 await db.exec("reset role;delete from ebay_issue_sync_lanes where lane='case';set role authenticated");
 assert.equal((await fetch(['clear']))[0].issues_checked_at,null);
 await db.exec("reset role;update employees set role='worker';set role authenticated");
 await assert.rejects(fetch(['clear']),/admin access/);
 await db.exec('reset role;set role anon');await assert.rejects(fetch(['clear']),/permission denied/);
 }finally{await db.close();}
});
