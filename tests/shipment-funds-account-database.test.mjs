import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('account evidence includes pending labels, preserves unmatched reserves, detects releases and requires admin access',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
 create table employees(user_id uuid,active boolean,role text);insert into employees values(auth.uid(),true,'admin');
 create table ebay_account_holds(singleton boolean,verified_at timestamptz,ledger_cents bigint,entries jsonb,api_at timestamptz,api_cents bigint,api_error text);
 create table ebay_orders(id text,order_number text,status text,label_status text,tracking_number text,label_metadata jsonb,raw_payload jsonb);
 insert into ebay_orders values('a','01-10000-10000','pending','label_uploaded',null,'{"trackingNumber":"123456789012"}',
 '{"secret_address":"must not leak","ebayFinance":{"source":"ebay_finances_api","orderNumber":"01-10000-10000","syncedAt":"2026-12-06T18:00Z","transactions":[{"transactionType":"SALE","bookingEntry":"CREDIT","transactionStatus":"PAYOUT","orderNumber":"01-10000-10000"}]}}');
 insert into ebay_account_holds values(true,now(),1200,'[{"kind":"sale","ref":"01-10000-10000","oid":"01-10000-10000","cents":1000},{"kind":"other","ref":"unknown","cents":200}]',now(),1200,null);`);
 const sql=await readFile(new URL('../supabase/migrations/20261206183000_shipment_funds_account.sql',import.meta.url),'utf8');
 await db.exec(sql);await db.exec(sql);await db.exec('set role authenticated');
 const model=(await db.query('select shipment_funds_account() result')).rows[0].result;
 assert.equal(model.entries.length,2);assert.equal(model.entries[0].order_status,'pending');
 assert.equal(model.entries[0].saved_tracking,'123456789012');assert.equal(model.entries[0].release_observed,true);
 assert.equal(model.entries[1].order_id,null);assert.equal(model.ledger_cents,1200);
 assert.doesNotMatch(JSON.stringify(model),/secret_address/);
 await db.exec("reset role;update employees set role='worker';set role authenticated");await assert.rejects(db.query('select shipment_funds_account()'),/admin access/);
 await db.exec('reset role;set role anon');await assert.rejects(db.query('select shipment_funds_account()'),/permission denied/);
 }finally{await db.close();}
});
