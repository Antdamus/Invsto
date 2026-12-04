import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShipmentFundsReport, reportCsv } from '../shipment-funds-report.mjs';
const now = Date.parse('2026-12-04T02:00:00Z');
const rec = (sales, held, extra = {}) => ({currency:'USD',net_sales:sales,sales_complete:true,payment:{fund:'held',held,credit:held,checked:'2026-12-04T01:00:00Z',source:'Finances API'},...extra});
const pkg = (id, orders, extra = {}) => ({id,orders,state:'moving',accepted_at:'2026-12-01T12:00:00Z',...extra});
test('in-transit counts include stalls and exceptions, but exclude unscanned, delivered and stopped packages', () => {
  const packages = [pkg('a',['a']),pkg('b',['b'],{state:'stalled'}),pkg('c',['c'],{state:'exception'}),pkg('d',['d'],{accepted_at:null}),pkg('e',['e'],{marketplace_delivered:true}),pkg('f',['f'],{stopped_at:'2026-12-03'})];
  const r = buildShipmentFundsReport(packages, [], new Map(['a','b','c','d','e','f'].map(key => [key,rec(100,95)])), now);
  assert.equal(r.inTransit.orders,3); assert.equal(r.inTransit.itemValue,300);
  assert.equal(r.undelivered.orders,4); assert.equal(r.undelivered.itemValue,400);
  assert.equal(r.deliveredHeld.orders,1); assert.equal(r.deliveredHeld.heldAmount,95);
  assert.equal(r.stoppedPackages,1);
});
test('shared and split orders are counted once and partially delivered orders stay undelivered', () => {
  const r=buildShipmentFundsReport([pkg('one',['a','a']),pkg('two',['a'],{delivered_at:'2026-12-03'}),pkg('three',['b'],{delivered_at:'2026-12-03'}),pkg('four',['b'],{marketplace_delivered:true})],[],new Map([['a',rec(100,90)],['b',rec(50,40)]]),now);
  assert.equal(r.total.orders,2);assert.equal(r.undelivered.itemValue,100);assert.equal(r.splitDeliveryOrders,1);
  assert.equal(r.deliveredHeld.orders,1);assert.equal(r.deliveredHeld.heldAmount,40);assert.equal(r.deliveredHeld.packages,2);
});
test('missing and non-USD amounts stay unverified; zero refunded values remain verified', () => {
  const r=buildShipmentFundsReport([pkg('p',['a','b','c','d'],{marketplace_delivered:true})],[],new Map([['a',rec(0,0)],['b',rec(100,null)],['c',rec(80,70,{currency:'EUR'})]]),now);
  assert.equal(r.total.itemValueKnown,2);assert.equal(r.total.itemValue,100);
  assert.equal(r.deliveredHeld.heldAmountKnown,1);assert.equal(r.deliveredHeld.heldAmount,0);
  assert.equal(r.allDelivered.unknownFunds,1);
});
test('paid-out sale credits override stale hold labels, and partial holds use the actual held amount', () => {
  const r=buildShipmentFundsReport([pkg('p',['a','b'],{marketplace_delivered:true})],[],new Map([
    ['a',rec(100,90,{payment:{fund:'held',credit:90,held:90,payouts:[{status:'SUCCEEDED',sale:90}]}})],
    ['b',rec(100,30,{payment:{fund:'held',credit:90,held:30}})],
  ]),now);
  assert.equal(r.deliveredHeld.orders,1);assert.equal(r.deliveredHeld.heldAmount,30);assert.equal(r.rows.find(r=>r.key==='b').fundStatus,'mixed');
});
test('old, missing and future payment timestamps are flagged separately from reported amounts', () => {
  const r=buildShipmentFundsReport([pkg('p',['a','b','c','d'])],[],new Map([
    ['a',rec(100,90)],['b',rec(100,90,{payment:{fund:'held',held:90,checked:'2026-12-01'}})],
    ['c',rec(100,90,{payment:{fund:'held',held:90}})],['d',rec(100,90,{payment:{fund:'held',held:90,checked:'2027-01-01'}})],
  ]),now);
  assert.equal(r.total.stalePayments,3);assert.equal(r.total.heldAmount,360);
});
test('CSV keeps unknown values blank and escapes spreadsheet formulas', () => {
  const csv=reportCsv([{order_number:'=HYPERLINK("bad")',sales:null,heldCents:null,source:'@unsafe'}]);
  assert.match(csv,/"'=HYPERLINK\(""bad""\)"/);assert.match(csv,/"'@unsafe"/);assert.doesNotMatch(csv,/NaN/);
});

test('delivery-pending categories reconcile without treating missing tracking as pre-transit', () => {
  const packages=[pkg('a',['a'],{carrier:'usps'}),pkg('b',['b'],{accepted_at:null,state:'overdue',carrier:'usps'}),
    pkg('c',['c'],{accepted_at:null,state:'unavailable',carrier:'fedex'}),pkg('d',['d'],{accepted_at:null,state:'needs_carrier'})];
  const r=buildShipmentFundsReport(packages,[],new Map(['a','b','c','d'].map((key,i)=>[key,rec((i+1)*100,90)])),now);
  assert.deepEqual(r.breakdown.map(g=>[g.stage,g.orders,g.itemValue]),[['accepted',1,100],['awaiting',1,200],['unknown',2,700]]);
  assert.equal(r.breakdown.reduce((n,g)=>n+g.itemValue,0),r.undelivered.itemValue);
  assert.equal(r.acceptanceUnconfirmed.orders,3);assert.equal(r.acceptanceUnconfirmed.itemValue,900);
  assert.equal(r.rows.find(r=>r.key==='c').delivery,'not_confirmed');
  assert.equal(r.carrierBreakdown.find(g=>g.carrier==='fedex').itemValue,300);
  assert.match(reportCsv(r.rows),/Tracking status unconfirmed/);assert.doesNotMatch(reportCsv(r.rows),/undelivered/);
});

test('mixed package evidence keeps unique-order values additive across the categories', () => {
  const r=buildShipmentFundsReport([pkg('accepted',['a']),pkg('unknown',['a','b'],{accepted_at:null,state:'unavailable'}),pkg('waiting',['b'],{accepted_at:null,state:'awaiting'})],[],new Map([['a',rec(100,90)],['b',rec(200,180)]]),now);
  assert.deepEqual(r.breakdown.map(g=>g.orders),[1,0,1]);
  assert.equal(r.breakdown.reduce((n,g)=>n+g.itemValue,0),300);
  assert.equal(r.breakdown.reduce((n,g)=>n+g.packages,0),3);
});
