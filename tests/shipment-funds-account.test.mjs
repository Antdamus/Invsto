import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildAccountFunds,reconcileShipmentPayments} from '../shipment-funds-account.mjs';
import {sellerFundsSummary} from '../supabase/functions/ebay-order-sync/account-holds.ts';
const now=Date.parse('2026-12-06T18:30Z');
const sale=(id,cents,extra={})=>({kind:'sale',ref:id,oid:id,order_id:id,order_status:'fulfilled',cents,...extra});
const snapshot=entries=>({entries,verified_at:'2026-12-06T18:00Z',ledger_cents:entries.reduce((n,r)=>n+r.cents,0)});
const clear=ids=>new Map(ids.map(id=>['ebay:'+id,{issues_checked_at:'2026-12-06T18:10Z',exclusions:[]}]));
test('all held entries reconcile once across pending, tracked, issue, reserve and unverified groups',()=>{
 const entries=[sale('delivered',9000),sale('transit',10000),sale('pending',12000,{order_status:'pending'}),
  sale('label',14000,{order_status:'pending',label_status:'label_uploaded',saved_tracking:'123'}),sale('issue',3000),
  sale('unmatched',1000,{order_id:null}),{kind:'return',ref:'reserve',cents:2000},sale('stale',4000),
  sale('released',5000,{release_observed:true,finance_checked:'2026-12-06T18:05Z'})];
 const followups=clear(entries.map(r=>r.oid));followups.get('ebay:issue').exclusions=['Open dispute'];
 followups.get('ebay:stale').issues_checked_at='2026-12-04T18:00Z';
 const model=buildAccountFunds(snapshot(entries),[{platform:'ebay',order_number:'delivered',stage:'delivered'},{platform:'ebay',order_number:'transit',stage:'accepted'}],followups,now);
 assert.equal(model.routine.cents,45000);assert.equal(model.routine.count,4);
 assert.equal(model.groups.find(g=>g.stage==='pending_no_label').cents,12000);
 assert.equal(model.groups.find(g=>g.stage==='pending_label').cents,14000);
 assert.equal(model.excluded.cents,3000);assert.equal(model.reserves.cents,2000);assert.equal(model.unverified.cents,10000);
 assert.equal(model.total.cents,model.routine.cents+model.excluded.cents+model.reserves.cents+model.unverified.cents);
 assert.equal(model.groups.reduce((n,g)=>n+g.cents,0),model.routine.cents);
});
test('incomplete and duplicate ledgers are rejected; stale and changing account totals are explicit',()=>{
 const account=snapshot([sale('a',100)]);
 assert.equal(buildAccountFunds({...account,ledger_cents:101},[],clear(['a']),now).available,false);
 assert.equal(buildAccountFunds(snapshot([sale('a',100),sale('a',100)]),[],clear(['a']),now).available,false);
 assert.equal(buildAccountFunds(null,[],new Map(),now).available,false);
 const model=buildAccountFunds({...account,verified_at:'2026-12-05T18:00Z',api_at:'2026-12-06T18:20Z',api_cents:80},[],clear(['a']),now);
 assert.equal(model.stale,true);assert.equal(model.controlDifference,-20);
});
test('a newer complete ledger removes stale holds without inventing paid-out status or mutating source records',()=>{
 const records=new Map(['a','b','c','d'].map(order_number=>['ebay:'+order_number,{order_number,payment:{fund:'held',held:100,checked:'2026-12-06T17:00Z'}}]));
 records.get('ebay:c').payment.checked='2026-12-06T18:20Z';
 records.get('ebay:d').payment.payouts=[{status:'SUCCEEDED',sale:100}];
 const result=reconcileShipmentPayments(records,snapshot([sale('b',6000),sale('d',10000)]),now);
 assert.equal(result.get('ebay:a').payment.fund,'not_on_hold');assert.equal(result.get('ebay:a').payment.held,0);
 assert.equal(result.get('ebay:b').payment.held,60);assert.equal(result.get('ebay:c').payment.held,100);
 assert.deepEqual(result.get('ebay:d'),records.get('ebay:d'));assert.equal(records.get('ebay:a').payment.fund,'held');
 assert.equal(reconcileShipmentPayments(records,{...snapshot([]),verified_at:'2026-12-04T18:00Z'},now),records);
});
test('seller funds preserve available, processing and held balances and reject inconsistent totals',()=>{
 const amount=value=>({currency:'USD',value});
 const payload={fundsOnHold:amount('280381.43'),processingFunds:amount('4512.70'),availableFunds:amount('0.07'),totalFunds:amount('284894.20')};
 assert.deepEqual(sellerFundsSummary(payload),{api_cents:28038143,api_available_cents:7,api_processing_cents:451270,api_total_cents:28489420});
 assert.throws(()=>sellerFundsSummary({...payload,totalFunds:amount('1.00')}),/reconcile/);
 assert.equal(sellerFundsSummary({fundsOnHold:amount('1.00')}).api_processing_cents,null);
 assert.throws(()=>sellerFundsSummary({...payload,availableFunds:{currency:'EUR',value:'0.07'}}));
});

test('the ledger splits delivered credits using the same exclusive groups as the report',()=>{
 const entries=[sale('recent',9000),sale('elapsed',5000),sale('undated',4000)];
 const shipments=entries.map(({oid},i)=>({platform:'ebay',order_number:oid,stage:'delivered',followupGroup:['waiting','overdue','verification'][i]}));
 const model=buildAccountFunds(snapshot(entries),shipments,clear(entries.map(r=>r.oid)),now);
 const groups=model.groups.filter(g=>g.count).map(g=>[g.stage,g.count,g.cents]);
 assert.deepEqual(groups,[['waiting',1,9000],['overdue',1,5000],['verification',1,4000]]);
 assert.equal(model.routine.cents,18000);
});
