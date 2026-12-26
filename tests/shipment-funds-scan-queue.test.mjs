import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shipmentOrders,orderWorkspaceLink} from '../shipment-funds-scan-queue.mjs';
import {buildShipmentFundsReport,reportCsv} from '../shipment-funds-report.mjs';
import {buildAccountFunds} from '../shipment-funds-account.mjs';

const now = Date.parse('2026-12-23T20:00Z');
const order = (id,platform='ebay') => ({platform,order_id:id,order_number:'order-'+id});
const check = (id,pkg,is_open,shared_label=false) => ({...order(id),package_id:pkg,is_open,shared_label,buyer:'buyer-'+id});
const pkg = (id,orders,fields={}) => ({id,orders,accepted_at:'2026-12-22T18:20Z',tracking_number:'USPS-'+id,...fields});
const records = new Map(['a','b','c','d','e'].map((id,i)=>['ebay:'+id,{
  currency:'USD',sales_complete:true,net_sales:[14.55,1.01,51.03,33,0][i],payment:{fund:'held',held:1,checked:'2026-12-23T19:55Z'},
  followup:{issues_checked_at:'2026-12-23T19:55Z'}
}]));
const build = (index,checks,finance=records,market='all') => {
  const {orders,packages} = shipmentOrders(index,market,checks,now);
  return buildShipmentFundsReport(packages,orders,finance,now);
};
test('24h inactivity splits unique order values by queue, with pickup-only first across split labels',()=>{
  const scan = {last_movement_at:'2026-12-22T18:20Z',movement_checked_at:'2026-12-23T19:45Z'};
  const later = {...scan,last_movement_at:'2026-12-22T19:45Z'};
  const index = {orders:['a','b','c','d','e'].map(id=>order(id)),packages:[
    pkg('p',['ebay:a','ebay:a','ebay:b','ebay:e'],scan),
    pkg('l',['ebay:a','ebay:c'],later),
    pkg('new',['ebay:d'],{...scan,last_movement_at:'2026-12-23T18:00Z'}),
    pkg('done',['ebay:d'],{...scan,marketplace_delivered:true}),
    pkg('stop',['ebay:d'],{...scan,state:'stopped'}),
    pkg('unscanned',['ebay:d'],{...scan,accepted_at:null})]};
  const finance=new Map(records);
  finance.set('ebay:e',{...records.get('ebay:e'),net_sales:2500,refunded:1});
  const checks=[check('a','p',true),check('a','l',false),check('b','p',false),check('c','l',false)];
  const {inTransit,scanQueue}=build(index,checks,finance);
  const {total,pickup, later:moved,verify}=inTransit.movement;
  assert.deepEqual([total.orders,total.itemValue,total.itemValueKnown],[3,66.59,3]);
  assert.deepEqual([pickup.itemValue,moved.itemValue,verify.orders],[15.56,51.03,0]);
  assert.equal(scanQueue.open.movement.total.itemValue,14.55);
  assert.equal(scanQueue.closed.movement.total.itemValue,52.04);
  assert.equal(scanQueue.unknown.movement.total.orders,0);
  assert.equal(scanQueue.deliveredOpen.movement,undefined);
  finance.set('ebay:c',{...records.get('ebay:c'),sales_complete:false});
  assert.equal(build(index,checks,finance).inTransit.movement.total.itemValueKnown,2);
});
test('Friday to Saturday is 24 hours, and only fresh history at or after the exact cutoff confirms a delay',()=>{
  const at=Date.parse('2026-12-26T20:00:00Z');
  const first='2026-12-25T20:00:00Z';
  const report=fields=>buildShipmentFundsReport([pkg('p',['a'],{
    accepted_at:first,last_movement_at:first,movement_checked_at:new Date(at).toISOString(),state:'moving',...fields
  })],[],new Map(),at).inTransit.movement;
  assert.equal(report({}).pickup.orders,1);
  for(const fields of [{movement_checked_at:'2026-12-26T19:59:59Z'}, {movement_checked_at:null},
    {movement_checked_at:'2026-12-26T20:00:01Z'}, {state:'unavailable'}, {check_failed:true},
    {last_movement_at:null}, {last_movement_at:'2026-12-25T19:00:00Z'},
    {accepted_at:'2026-12-24T18:00Z',last_movement_at:'2026-12-24T19:00Z',movement_checked_at:'2026-12-26T07:59Z'}]){
    const result=report(fields);
    assert.equal(result.total.orders,0);
    assert.equal(result.verify.orders,1);
  }
  const reset=report({last_movement_at:'2026-12-25T20:00:01Z',state:'stalled'});
  assert.equal(reset.total.orders+reset.verify.orders,0);
});
test('saved labels move out of handoff only on independent evidence and never duplicate payment review',()=>{
  const saved=(id,fields={})=>pkg(id,['ebay:'+id],{label_orders:['ebay:'+id],...fields});
  const index={orders:['a','b','c','d'].map(i=>order(i)),packages:[
    saved('a',{accepted_at:null,state:'awaiting',last_checked_at:'2026-12-23T19:50Z'}),
    saved('b'),saved('c',{accepted_at:null,marketplace_delivered:true}),
    saved('d',{delivered_at:'2026-12-23T09:00Z'})],
    packing:['a','b','c','d'].map(i=>({...order(i),tracking:'USPS-'+i,due_at:'2026-12-30T06:00Z'}))};
  const r=build(index,[{...check('b','b',true),packing_note:'Hold for certificate'},check('c','c',true),check('d','d',true)]);
  assert.deepEqual([r.handoff.orders,r.handoff.itemValue,r.acceptanceUnconfirmed.orders],[1,14.55,0]);
  assert.equal(r.packing[0].trackingChecked,'2026-12-23T19:50Z');
  assert.deepEqual([r.scanQueue.open.orders,r.inTransit.itemValue,r.scanQueue.closed.orders],[1,1.01,0]);
  assert.equal(r.scanQueue.open.rows[0].labelOnly,true);
  assert.equal(r.scanQueue.open.rows[0].packingNote,'Hold for certificate');
  assert.deepEqual(r.deliveredLabels.map(r=>r.order_id),['c','d']);
  assert.equal(r.deliveredLabels[0].marketplaceDelivery,true);
  assert.equal(r.allDelivered.orders+r.waitingHeld.orders+r.overdueHeld.orders,0);
  assert.match(reportCsv(r.rows),/Saved label only.*Hold for certificate/);
  assert.equal(build({...index,packing:[]},null).waitingHeld.orders,0);
});
test('provisional labels on a mixed package keep accepted siblings distinct and respect carrier returns',()=>{
  const index={orders:[order('a'),order('b')],packages:[
    pkg('s',['ebay:a','ebay:b'],{label_orders:['ebay:b']})]};
  const checks=[check('a','s',false),check('b','s',true)];
  const r=build(index,checks);
  assert.deepEqual([r.inTransit.orders,r.inTransit.packages,r.scanQueue.closed.orders,r.scanQueue.open.orders],[2,1,1,1]);
  const finance=new Map([...records].map(([k,v])=>[k,{...v,followup:{...v.followup,exclusions:['Carrier return to sender']}}]));
  const returned=build(index,checks,finance);
  assert.equal(returned.shippingReview[0].orders,2);
  assert.equal(returned.inTransit.orders+returned.handoff.orders+returned.waitingHeld.orders,0);
  assert.equal(reportCsv(returned.shippingReview[0].rows).includes('Carrier return to sender'),true);
});
test('an accepted package with one packed and one saved order retains the shared warning until verified',()=>{
  const parcel=pkg('s',['ebay:a','ebay:b'],{label_orders:['ebay:b']});
  const index={orders:[order('a'),order('b')],packages:[parcel],packing:[order('b')]};
  const checks=[check('a','s',false),check('b','s',true)];
  const r=build(index,checks);
  assert.deepEqual([r.scanQueue.open.orders,r.scanQueue.closed.orders,r.handoff.orders],[1,1,0]);
  assert.equal(r.scanQueue.open.rows[0].sharedLabel,true);
  assert.equal(r.scanQueue.open.rows[0].labelOnly,true);
  parcel.delivered_at='2026-12-23T09:00Z';
  const d=build(index,checks);
  assert.deepEqual(d.deliveredLabels.map(r=>r.order_id),['b']);
  assert.equal(d.waitingHeld.orders,1);
});
test('handoff counts an order once across packing, shared labels, split packages and repeat rows',()=>{
  const pre={accepted_at:null,state:'awaiting'};
  const index={orders:[order('a'),order('b'),order('b'),order('c')],packages:[
    pkg('combined',['ebay:a','ebay:b','ebay:b'],pre),
    pkg('split',['ebay:a'],{accepted_at:null,state:'unavailable',carrier:'usps',last_checked_at:'2026-12-23T19:58Z'}),
    pkg('picked-up',['ebay:c'])],
    packing:[order('a'),order('d'),order('d'),order('e'),{...order('e'),tracking:'label'}]};
  const checks=[check('c','picked-up',false),check('e','picked-up',true,true),check('e','picked-up',true,true)];
  const result=build(index,checks);
  assert.deepEqual(result.packing.map(o=>o.key),['ebay:d']);
  assert.deepEqual(result.breakdown.map(g=>g.orders),[2,1,1]);
  assert.equal(result.handoff.orders,3);
  assert.equal(result.handoff.itemValue,48.56);
  const keys=[...result.rows,...result.packing].map(r=>r.key);
  assert.equal(keys.length,new Set(keys).size);
  index.packages[1].accepted_at='2026-12-23T19:59Z';
  const refreshed=build(index,checks);
  assert.equal(refreshed.handoff.orders,2);
  assert.equal(refreshed.handoff.itemValue,34.01);
});

test('split and combined shipments count one whole order and one current status across each dollar summary',()=>{
  const index={orders:[order('a'),order('b'),order('a')],packages:[
    pkg('p',['ebay:a','ebay:b','ebay:a']),pkg('split',['ebay:a']),pkg('old',['ebay:a'],{delivered_at:'2026-12-22T21:00Z'})]};
  const checks=[check('a','p',true),check('a','split',true),check('a','old',true),check('b','p',false),
    check('c','p',true,true),check('c','p',true,true)];
  const report=build(index,checks), q=report.scanQueue;
  assert.equal(report.inTransit.orders,3);
  assert.equal(report.inTransit.itemValue,66.59);
  assert.equal(q.open.orders,2);assert.equal(q.open.itemValue,65.58);assert.equal(q.open.packages,2);
  assert.equal(q.closed.orders,1);assert.equal(q.closed.itemValue,1.01);
  assert.equal(q.deliveredOpen.orders,0);assert.equal(q.unknown.orders,0);
  assert.equal(q.open.rows[0].scanTracking,'USPS-p / USPS-split');
  assert.equal(q.open.rows[1].buyer,'buyer-c');
  assert.equal(index.packages[0].orders.length,3);
  const csv=reportCsv(report.rows);
  assert.match(csv,/Pending Orders status/);assert.match(csv,/"open","Verify contents"/);
  const entries=['a','b','c'].map((id,i)=>({ref:id,oid:'order-'+id,order_id:id,kind:'sale',cents:100+i,order_status:'fulfilled'}));
  const issues=new Map([...records].map(([key,r])=>[key,r.followup]));
  const held=buildAccountFunds({verified_at:'2026-12-23T19:55Z',ledger_cents:303,entries},report.rows,issues,now);
  assert.deepEqual(held.groups.filter(g=>g.count).map(g=>[g.stage,g.cents]),[['accepted_open',202],['accepted_closed',101]]);
  assert.equal(held.routine.cents,303);assert.equal(held.rows[0].pendingOpen,true);
  const after=build(index,[check('a','p',false),check('a','split',false),check('b','p',false)]);
  assert.equal(after.scanQueue.open.orders,0);assert.equal(after.scanQueue.closed.itemValue,15.56);
});

test('a disputed order never inflates a sibling, deadline, carrier total or shared-label closeout',()=>{
  const pre={accepted_at:null,state:'awaiting',carrier:'usps',due_at:'2026-12-23T19:00Z'};
  const index={orders:['a','b','c','d'].map(id=>order(id)),packages:[
    pkg('mixed',['ebay:a','ebay:b','ebay:a'],pre),pkg('split',['ebay:a'],pre),
    pkg('moving',['ebay:c']),pkg('delivered',['ebay:d'],{marketplace_delivered:true})],
    packing:[{...order('f'),tracking:'ABC'},order('f'),order('g')]};
  const finance=new Map(records),good=records.get('ebay:a');
  const issue={...good,payment:{fund:'available'},followup:{...good.followup,issues:[{kind:'payment_dispute',status:'OPEN'}]}};
  finance.set('ebay:a',issue);finance.set('ebay:c',{...good,refunded:2});
  finance.set('ebay:e',issue);finance.set('ebay:f',{...good,cancelled:10});
  finance.set('ebay:g',{...good,followup:{issues_checked_at:'2026-12-19T10:00Z'}});
  const checks=[check('c','moving',false),check('e','delivered',true,true)];
  const r=build(index,checks,finance);
  assert.deepEqual([r.handoff.orders,r.handoff.itemValue,r.undelivered.packages],[1,1.01,1]);
  assert.deepEqual(r.breakdown.map(g=>[g.orders,g.packages]),[[0,0],[1,1],[0,0]]);
  assert.equal(r.breakdown[1].reviews[0].orders,1);
  assert.equal(r.carrierBreakdown[0].itemValue,1.01);
  assert.equal(r.scanQueue.closed.orders+r.scanQueue.deliveredOpen.orders,0);
  assert.deepEqual(r.shippingReview.map(g=>[g.key,g.orders]),[['handoff',2],['transit',1],['delivered',1],['unverified',1]]);
  assert.equal(new Set(r.shippingReview.flatMap(g=>g.rows.map(o=>o.key))).size,5);
  finance.set('ebay:a',good);
  const clean=build(index,checks,finance);
  assert.deepEqual([clean.handoff.orders,clean.handoff.itemValue,clean.undelivered.packages],[2,15.56,2]);
});
test('open delivered labels remain visible, independently of delivery confirmation and 48-hour payouts',()=>{
  const index={orders:[order('a')],packages:[pkg('d',['ebay:a'],{delivered_at:'2026-12-23T08:00Z'})]};
  const r=build(index,[check('a','d',true),check('b','d',true,true),check('b','d',true,true)]);
  assert.equal(r.scanQueue.deliveredOpen.orders,2);assert.equal(r.scanQueue.deliveredOpen.itemValue,15.56);
  assert.equal(r.scanQueue.open.orders,0);assert.equal(r.inTransit.orders,0);assert.equal(r.total.orders,1);
  assert.equal(r.waitingHeld.orders,1);assert.equal(r.waitingHeld.heldAmount,1);
  assert.equal(r.rows.some(x=>x.key==='ebay:b'),false);
});
test('ignore packing alone, invalid scans, other markets, stopped labels and stray identity matches',()=>{
  const packages=[pkg('a',['ebay:a'],{accepted_at:null}),pkg('b',['ebay:b'],{accepted_at:'invalid'}),
    pkg('c',['ebay:c'],{accepted_at:'2026-12-25T00:00Z'}),pkg('d',['ebay:d'],{stopped_at:'2026-12-23T10:00Z'}),
    pkg('e',['ebay:e','tiktok:e'])];
  const r=build({orders:[...['a','b','c','d','e'].map(i=>order(i)),order('e','tiktok')],packages},
   [...['a','b','c','d'].map(i=>check(i,i,true)),{...check('e','e',true),order_number:'wrong'},check('c','e',true)],records,'ebay');
  assert.equal(r.inTransit.orders,1);assert.equal(r.scanQueue.unknown.orders,1);assert.equal(r.scanQueue.open.orders,0);
  assert.equal(r.scanQueue.closed.orders,0);assert.equal(r.scanQueue.unknown.itemValueKnown,1);
  assert.equal(r.rows.some(x=>x.platform==='tiktok'),false);
});
test('incomplete queue checks never imply closed and unavailable values never become verified zeros',()=>{
  const index={orders:[order('a'),order('b')],packages:[pkg('p',['ebay:a','ebay:b']),pkg('split',['ebay:a'])]};
  for(const checks of [null,[],[check('a','p',false)]]) {
    const r=build(index,checks);
    assert.equal(r.scanQueue.unknown.orders,2);assert.equal(r.scanQueue.closed.orders,0);
  }
  const partial=new Map([['ebay:a',records.get('ebay:a')],['ebay:b',{followup:records.get('ebay:b').followup}]]);
  const q=build(index,[check('a','p',true),check('b','p',true)],partial).scanQueue;
  assert.equal(q.open.orders,2);assert.equal(q.open.itemValue,14.55);assert.equal(q.open.itemValueKnown,1);
  partial.delete('ebay:b');
  const missing=build(index,[check('a','p',true),check('b','p',true)],partial);
  assert.equal(missing.scanQueue.open.orders,1);
  assert.deepEqual(missing.shippingReview.map(g=>[g.key,g.orders]),[['unverified',1]]);
  assert.equal(orderWorkspaceLink(q.open.rows[0],true),'pending-orders.html?orderId=order-a');
  assert.equal(orderWorkspaceLink(order('a b','whatnot'),true),'pending-whatnot-orders.html?search=order-a%20b');
  assert.equal(orderWorkspaceLink(order('a','tiktok'),false),'pending-tiktok-orders.html?view=history&search=order-a');
});
