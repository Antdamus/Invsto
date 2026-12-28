import { test } from 'node:test';
import { transitForecast } from '../shipment-funds-forecast.mjs';
import assert from 'node:assert/strict';
import { buildShipmentFundsReport, heldOrderGroups, reportCsv } from '../shipment-funds-report.mjs';
const now = Date.parse('2026-12-04T02:00:00Z');
const rec = (sales, held, extra = {}) => ({currency:'USD',net_sales:sales,sales_complete:true,payment:{fund:'held',held,credit:held,checked:'2026-12-04T01:00:00Z',source:'Finances API'},followup:{issues_checked_at:'2026-12-04T01:00:00Z',exclusions:[],hold_memos:[]},...extra});
const pkg = (id, orders, extra = {}) => ({id,orders,state:'moving',accepted_at:'2026-12-01T12:00:00Z',...extra});
test('non-stalled totals reconcile split and shared labels, checks and both stall types',()=>{
 const ids=['shared','split','delivered','old','check','pickup','late','problem','awaiting','undated','incomplete'];
 const orders=ids.map(id=>({platform:'ebay',order_id:id,order_number:'order-'+id,
   queueState:id==='shared'?'open':'closed',
   delivery_windows:['undated','incomplete'].includes(id)?null:[['2026-12-06','2026-12-08']]}));
 const records=new Map(ids.map(id=>['ebay:'+id,rec(100.01,70.12)]));
 records.set('ebay:problem',rec(200,150,{refunded:20}));
 const recent=(id,keys,eta,extra={})=>pkg(id,keys.map(k=>'ebay:'+k),{accepted_at:'2026-12-03T17:00:00Z',
    estimated_delivery_date:eta,eta_checked_at:'2026-12-04T01:55:00Z',...extra});
 const old={accepted_at:'2026-12-01T12:00:00Z',last_movement_at:'2026-12-02T01:00:00Z',movement_checked_at:'2026-12-04T01:55:00Z'};
 const r=buildShipmentFundsReport([
   recent('shared',['shared','shared','split','late','problem'],'2026-12-04'),
   recent('other',['split'],'2026-12-06'),recent('done',['split','delivered'],'2026-12-10',{delivered_at:'2026-12-04T01:00Z'}),
   recent('old',['old'],'2026-12-02'),recent('undated',['undated'],'2026-02-30'),
   recent('part1',['incomplete'],'2026-12-04'),recent('part2',['incomplete'],null),
   recent('check',['check'],'2026-12-07',{...old,movement_checked_at:null}),
   recent('pickup',['pickup'],'2026-12-05',{...old,last_movement_at:old.accepted_at}),
   recent('late',['late'],'2026-12-05',old),
   recent('wait',['awaiting'],'2026-12-06',{state:'awaiting',accepted_at:null}),
 ],orders,records,now);
 const {recent:active,total,verify,outsideStalled}=r.inTransit.movement;
 assert.deepEqual([active.orders,active.itemValue,total.orders,total.itemValue,verify.orders,verify.itemValue],[5,500.05,2,200.02,1,100.01]);
 assert.deepEqual([outsideStalled.orders,outsideStalled.itemValue,r.inTransit.itemValue],[6,600.06,800.08]);
 assert.equal(r.scanQueue.open.movement.recent.orders,1);
 assert.equal(r.scanQueue.closed.movement.recent.orders,4);
 const f=transitForecast(r.inTransit,r.generatedAt);
 assert.deepEqual(f.groups.map(g=>[g.key,g.items.length,g.cents]),[['2026-12-04',1,10001],['2026-12-06',1,10001],['past',1,10001],['unknown',2,20002]]);
 assert.equal(f.groups[1].running,20002);
 assert.deepEqual(f.counts,{carrier:2,ebay:0,release:0});
 assert.equal(transitForecast(r.inTransit,r.generatedAt,{includeChecks:true}).dated,3);
 assert.equal(r.waitingHeld.orders,1,'only the delivered order starts the 48-hour clock');
 assert.equal(r.overdueHeld.orders,0);
});

test('prefer fresh carrier dates, keep unknown amounts partial and use only current held dollars in projections',()=>{
 const ids=['a','b','c','d','e','f','g','h'];
 const orders=ids.map(id=>({platform:'ebay',order_id:id,order_number:id,delivery_windows:[[null,'2026-12-05T08:00:00Z'],['2026-12-04','2026-12-06']],
   release_estimates:id==='b'?['2026-12-05T02:00:00Z']:null}));
 const records=new Map(ids.map(id=>['ebay:'+id,rec(99,15.12)]));
 records.set('ebay:c',rec(99,0,{payment:{fund:'available'}}));
 records.set('ebay:d',rec(99,50,{payment:{fund:'held',held:50,checked:'2026-12-01T01:00Z'}}));
 records.set('ebay:e',rec(99,null));
 records.set('ebay:f',rec(null,7.05,{sales_complete:false}));
 const packages=ids.map(id=>pkg(id,['ebay:'+id],{accepted_at:'2026-12-03T12:00Z',
   estimated_delivery_date:id==='b'?null:id==='g'?'2026-12-02':id==='a'?'2026-12-31':'2026-12-03',
   eta_checked_at:id==='f'?'2026-12-01T09:00Z':'2026-12-04T01:00Z',check_failed:id==='d'}));
 const r=buildShipmentFundsReport(packages,orders,records,now);
 const calc=options=>transitForecast(r.inTransit,r.generatedAt,options);
 const delivery=calc();
 assert.equal(delivery.today,'2026-12-03');
 assert.deepEqual([delivery.dated,delivery.cents,delivery.unknown,delivery.counts.carrier,delivery.counts.ebay],[7,59400,1,4,3]);
 assert.equal(calc({fallback:false}).dated,4);
 const release=calc({releases:true});
 assert.deepEqual([release.excluded,release.dated,release.cents,release.peak],[3,4,5241,1512]);
 assert.deepEqual(release.groups.map(g=>[g.key,g.cents]),[['2026-12-04',1512],['2026-12-05',1512],['2026-12-08',705],['2027-01-02',1512],['unknown',1512]]);
 assert.deepEqual(release.counts,{release:1,carrier:2,ebay:1});
 assert.equal(calc({releases:true,fallback:false}).dated,3);
 assert.equal(r.rows.find(o=>o.order_id==='h').followupDueAt,'');
});

test('tracking sort keeps numeric IDs intact, sorts by descending cents, and keeps unverified amounts last',()=>{
  const rows = [
    ['T10',500,'d'],['T2',null,'e'],['T2',200,'b'],['T2',200,'a'],['T10',50,'c'],
    ['',700,'x'],['001234567890123456789',120,'n'],['T2',170,'f']
  ].map(([tracking,heldCents,order_number])=>({tracking,heldCents,order_number}));
  const groups=heldOrderGroups(rows,'tracking');
  assert.deepEqual(groups.map(g=>g.tracking),['001234567890123456789','T2','T10','']);
  assert.deepEqual(groups[1].rows.map(r=>r.order_number),['a','b','f','e']);
  assert.equal(groups[1].unknown,1);assert.equal(groups[1].cents,570);
  assert.deepEqual(heldOrderGroups(rows,'largest').map(g=>g.tracking),['T10','T2','001234567890123456789','']);
  assert.deepEqual(heldOrderGroups(rows,'amount')[0].rows.map(r=>r.heldCents),[700,500,200,200,170,120,50,null]);
  assert.equal(rows[0].order_number,'d');
});
test('default ranks tracking numbers by their largest hold, never the sum, and keeps the smaller holds together',()=>{
  const rows = [['T1',700],['T2',100],['T1',800],['T2',900],['T3',750]]
    .map(([tracking,amount])=>({tracking,heldCents:amount*100}));
  const groups=heldOrderGroups(rows);
  assert.deepEqual(groups.map(g=>g.tracking),['T2','T1','T3']);
  assert.deepEqual(groups.flatMap(g=>g.rows.map(r=>r.heldCents/100)),[900,100,800,700,750]);
});
test('moved-then-stalled labels rank by top net order, keep split amounts once and never group missing labels together',()=>{
  const stalled=(id,tracking_number,orders,extra={})=>pkg(id,orders,{tracking_number,last_movement_at:'2026-12-02T12:00Z',movement_checked_at:'2026-12-04T01:55Z',...extra});
  const labels=[
    stalled('A','T10',['a','b','c','b']),stalled('B',' t2 ',['d']),
    stalled('C','T2',['e']),stalled('D','T3',['d'],{last_movement_at:'2026-12-04T01:00Z'}),
    stalled('E','T7',['f','g']),stalled('F','T4',['g','f']),stalled('G','T4',['f']),
    stalled('H','',['h']),stalled('I',null,['i']),stalled('J','T13',['j']),
    stalled('K','T12',['k'],{movement_checked_at:null}),
    stalled('L','T1',['l'],{last_movement_at:'2026-12-01T12:00Z'}),
    stalled('M','T99',['m']),stalled('N','T9',['n'],{marketplace_delivered:true})];
  const finance=new Map(Object.entries({a:90,b:95,c:null,d:100,e:1,f:95,g:30,h:2,i:3,j:null,k:200,l:300,m:400,n:500})
    .map(([key,amount])=>[key,rec(amount,key==='a'?80:1,{sales_complete:amount!=null,cancelled:key==='m'?1:0})]));
  const r=buildShipmentFundsReport(labels,[],finance,now);
  const later=r.inTransit.movement.later;
  assert.deepEqual(later.trackingGroups.map(g=>[g.tracking,g.rows.map(r=>r.key),g.itemValue,g.itemValueKnown]),[
    ['T2',['d','e'],101,2],['T4 / T7',['f','g'],125,2],['T10',['b','a','c'],185,2],
    ['', ['i'],3,1],['',['h'],2,1],['T13',['j'],0,0]]);
  assert.deepEqual([later.orders,later.itemValue],[10,416]);
  assert.equal(r.inTransit.movement.pickup.orders,1);
  assert.equal(r.inTransit.movement.verify.orders,1);
});
test('a split order belongs to one set of tracking numbers and contributes only once',()=>{
  const packs=[pkg('a',['one','two'],{tracking_number:' T10 ',marketplace_delivered:true}),
    pkg('b',['one','two'],{tracking_number:'T2',marketplace_delivered:true})];
  const report=buildShipmentFundsReport(packs,[],new Map([['one',rec(10,8)],['two',rec(20,16)]]),now);
  const groups=heldOrderGroups(report.rows);
  assert.equal(groups.length,1);assert.equal(groups[0].tracking,'T2 / T10');
  assert.equal(groups[0].cents,2400);assert.equal(groups[0].rows.length,2);
});
test('in-transit counts include stalls and exceptions, but exclude unscanned, delivered and stopped packages', () => {
  const packages = [pkg('a',['a']),pkg('b',['b'],{state:'stalled'}),pkg('c',['c'],{state:'exception'}),pkg('d',['d'],{accepted_at:null}),pkg('e',['e'],{marketplace_delivered:true}),pkg('f',['f'],{stopped_at:'2026-12-03'})];
  const r = buildShipmentFundsReport(packages, [], new Map(['a','b','c','d','e','f'].map(key => [key,rec(100,95)])), now);
  assert.equal(r.inTransit.orders,3); assert.equal(r.inTransit.itemValue,300);
  assert.equal(r.undelivered.orders,4); assert.equal(r.undelivered.itemValue,400);
  assert.equal(r.followupNeedsVerification.orders,1); assert.equal(r.followupNeedsVerification.heldAmount,95);
  assert.equal(r.stoppedPackages,1);
});
test('shared and split orders are counted once and partially delivered orders stay undelivered', () => {
  const r=buildShipmentFundsReport([pkg('one',['a','a']),pkg('two',['a'],{delivered_at:'2026-12-03'}),pkg('three',['b'],{delivered_at:'2026-12-03'}),pkg('four',['b'],{marketplace_delivered:true})],[],new Map([['a',rec(100,90)],['b',rec(50,40)]]),now);
  assert.equal(r.total.orders,2);assert.equal(r.undelivered.itemValue,100);assert.equal(r.splitDeliveryOrders,1);
  assert.equal(r.followupNeedsVerification.orders,1);assert.equal(r.followupNeedsVerification.heldAmount,40);assert.equal(r.followupNeedsVerification.packages,2);
});
test('missing and non-USD amounts stay unverified; zero refunded values remain verified', () => {
  const r=buildShipmentFundsReport([pkg('p',['a','b','c','d'],{marketplace_delivered:true})],[],new Map([['a',rec(0,0)],['b',rec(100,null)],['c',rec(80,70,{currency:'EUR'})]]),now);
  assert.equal(r.total.itemValueKnown,2);assert.equal(r.total.itemValue,100);
  assert.equal(r.followupNeedsVerification.heldAmountKnown,0);assert.equal(r.followupNeedsVerification.heldAmount,0);
  assert.equal(r.allDelivered.unknownFunds,1);
});

test('active issues are excluded from held totals and call lists; missing issue evidence is not treated as clear',()=>{
 const records=new Map([
  ['clear',rec(100,90)],['return',rec(100,90,{followup:{issues_checked_at:'2026-12-04T01:00Z',exclusions:['Active return']}})],
  ['missing',rec(100,90,{followup:null})],['refund',rec(100,90,{refunded:10})],
  ['staleIssue',rec(100,90,{followup:{issues_checked_at:'2026-11-30',exclusions:[]}})]
 ]);
 const r=buildShipmentFundsReport([pkg('p',[...records.keys()],{delivered_at:'2026-11-27T14:00Z'})],[],records,now);
 assert.equal(r.waitingHeld.orders,0);assert.equal(r.waitingHeld.heldAmount,0);
 assert.equal(r.overdueHeld.orders,1);assert.equal(r.overdueHeld.heldAmount,90);
 assert.equal(r.excludedHeld.orders,2);assert.equal(r.unverifiedIssues.orders,2);
});

test('call list waits for all packages, 48 hours and a fresh hold check after that window',()=>{
 const records=new Map(['old','recent','split','missingDate','stale','preWindow','unknownAmount','zero'].map(k=>[k,rec(100,90)]));
 records.get('stale').payment.checked='2026-12-01T12:00Z';
 records.get('preWindow').payment.checked='2026-12-03T20:00Z';
 records.get('unknownAmount').payment.held=null;records.get('zero').payment.held=0;
 const testNow=Date.parse('2026-12-04T15:00Z');
 for(const record of records.values()) {record.followup.issues_checked_at='2026-12-04T14:00Z';}
 const packages=[pkg('old',['old','stale','unknownAmount','zero'],{delivered_at:'2026-11-27T15:00Z'}),
  pkg('recent',['recent','split'],{delivered_at:'2026-12-03T15:00Z'}),pkg('split-old',['split'],{delivered_at:'2026-11-20T15:00Z'}),
  pkg('no-date',['missingDate'],{marketplace_delivered:true}),pkg('pre-window',['preWindow'],{delivered_at:'2026-12-01T21:00Z'})];
 records.get('old').payment.checked='2026-12-04T14:00Z';
 const r=buildShipmentFundsReport(packages,[],records,testNow),find=k=>r.rows.find(r=>r.key===k);
 assert.equal(r.overdueHeld.orders,1);assert.equal(r.overdueHeld.heldAmount,90);
 assert.deepEqual([r.waitingHeld.orders,r.waitingHeld.packages,r.waitingHeld.heldAmount],[2,2,180]);
 assert.equal(r.followupNeedsVerification.orders,4);
 assert.equal(find('recent').followupStatus,'waiting');assert.equal(find('split').deliveryDay,'2026-12-03');
 assert.equal(find('missingDate').followupStatus,'verify_delivery');assert.equal(find('stale').followupStatus,'verify_payment');
 assert.equal(find('preWindow').followupStatus,'verify_payment');assert.equal(find('unknownAmount').followupStatus,'verify_amount');
 assert.equal(find('zero').followupStatus,'not_applicable');
});

test('verified marketplace time can fill missing delivery dates; descriptions and future dates cannot',()=>{
 const evidence={issues_checked_at:'2026-12-04T01:00Z',exclusions:[]};
 const records=new Map([
  ['dated',rec(100,90,{followup:{...evidence,delivery:{at:'2026-11-23T15:00Z'}}})],
  ['text',rec(100,90,{followup:{...evidence,delivery:{description:'Delivered on Nov 23'}}})],
  ['future',rec(100,90,{followup:{...evidence,delivery:{at:'2027-01-01'}}})]
 ]);
 const r=buildShipmentFundsReport([pkg('p',[...records.keys()],{marketplace_delivered:true})],[],records,now);
 assert.equal(r.overdueHeld.orders,1);assert.equal(r.followupNeedsVerification.orders,2);
 assert.match(reportCsv(r.rows),/48 hours after delivery UTC/);
 assert.match(reportCsv(r.rows),/2026-11-25T15:00:00.000Z/);
});
test('paid-out sale credits override stale hold labels, and partial holds use the actual held amount', () => {
  const r=buildShipmentFundsReport([pkg('p',['a','b'],{marketplace_delivered:true})],[],new Map([
    ['a',rec(100,90,{payment:{fund:'held',credit:90,held:90,payouts:[{status:'SUCCEEDED',sale:90}]}})],
    ['b',rec(100,30,{payment:{fund:'held',credit:90,held:30}})],
  ]),now);
  assert.equal(r.followupNeedsVerification.orders,1);assert.equal(r.followupNeedsVerification.heldAmount,30);assert.equal(r.rows.find(r=>r.key==='b').fundStatus,'mixed');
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
  assert.match(reportCsv(r.rows),/Check tracking details/);assert.match(reportCsv(r.rows),/Confirm carrier/);
  assert.doesNotMatch(reportCsv(r.rows),/undelivered|Tracking requires verification/);
});

test('pending carrier updates are distinct from pre-transit, errors and manual work', () => {
  const label=(id,orders,extra={})=>pkg(id,orders,{accepted_at:null,state:'unavailable',tracking_number:id,
    carrier:'usps',check_failed:false,last_checked_at:'2026-12-04T01:55Z',due_at:'2026-12-04T05:00Z',...extra});
  const pending=[label('1',['a','b','split']),label('2',['c'],{due_at:'2026-12-04T04:59Z'}),
    label('3',['d'],{due_at:'2026-12-04T02:00Z'}),label('4',['e'],{due_at:null})];
  const records=new Map(['a','b','c','d','e','split'].map(id=>[id,rec(20,15)]));
  const r=buildShipmentFundsReport(pending,[],records,now);
  assert.equal(r.breakdown[1].orders,0);
  assert.equal(r.breakdown[2].label,'Awaiting carrier update');
  assert.deepEqual(r.breakdown[2].reviews.map(g=>[g.key,g.orders,g.itemValue]),[
    ['pending_late',1,20],['pending_today',1,20],['pending_undated',1,20],['pending_later',3,60]]);
  assert.doesNotMatch(reportCsv(r.rows),/Overdue|Tracking requires verification|Awaiting first carrier scan/);
  assert.match(reportCsv(r.rows),/Awaiting carrier update/);
  const mixed=buildShipmentFundsReport([...pending,
    label('5',['split'],{check_failed:true}),label('6',['stale'],{last_checked_at:'2026-12-03T13:59Z'}),
    label('7',['retry'],{last_error:'check failed'}),label('8',['new'],{state:'unverified',last_checked_at:null}),
    label('9',['error'],{state:'exception'}),label('10',['review'],{state:'review'}),
    label('11',['accepted'],{accepted_at:'2026-12-04T01:00Z',check_failed:true})],[],records,now);
  assert.equal(mixed.breakdown[2].label,'Carrier updates & issues');
  assert.deepEqual(mixed.breakdown[2].reviews.map(g=>g.key),[
    'pending_late','pending_today','review','exception','failed','stale','unverified','pending_undated','pending_later']);
  assert.equal(mixed.rows.find(row=>row.key==='split').trackingReason,'failed');
  assert.equal(mixed.rows.find(row=>row.key==='accepted').stage,'accepted');
  assert.equal(mixed.breakdown[2].reviews.reduce((n,g)=>n+g.itemValue,0),120);
});

test('handoff total sums the four cards in cents and skips review, accepted and delivered orders', () => {
  const waiting = {state:'awaiting',accepted_at:null};
  const packages = [pkg('a',['tracked','accepted'],waiting),pkg('b',['tracked'],waiting),
    pkg('c',['unknown'],{...waiting,state:'unavailable'}),pkg('d',['accepted']),
    pkg('e',['delivered'],{delivered_at:'2026-12-03T01:00Z'})];
  const open = ['missing','label','check'].map(id=>({openPacking:true,platform:'ebay',order_id:id,
    tracking:id==='missing'?'':'label',review:id==='check'?'Check existing shipment':''}));
  const records = new Map([['tracked',rec(10.01,5)],['unknown',rec(20.02,10)],['ebay:missing',rec(1.30,1)],
    ['ebay:label',rec(4.49,2)],['ebay:check',rec(250,230)],['accepted',rec(30,15)],['delivered',rec(10,2)]]);
  const total = () => buildShipmentFundsReport(packages,[...open,open[0]],records,now).handoff;
  assert.deepEqual([total().orders,total().itemValue,total().itemValueKnown],[4,35.82,4]);
  records.delete('unknown');
  assert.deepEqual([total().orders,total().itemValue,total().itemValueKnown],[4,15.8,3]);
  assert.equal(buildShipmentFundsReport([],[],new Map(),now).handoff.itemValue,0);
});

test('mixed package evidence keeps unique-order values additive across the categories', () => {
  const r=buildShipmentFundsReport([pkg('accepted',['a']),pkg('unknown',['a','b'],{accepted_at:null,state:'unavailable'}),pkg('waiting',['b'],{accepted_at:null,state:'awaiting'})],[],new Map([['a',rec(100,90)],['b',rec(200,180)]]),now);
  assert.deepEqual(r.breakdown.map(g=>g.orders),[1,0,1]);
  assert.equal(r.breakdown.reduce((n,g)=>n+g.itemValue,0),300);
  assert.equal(r.breakdown.reduce((n,g)=>n+g.packages,0),3);
});

test('each missing scan falls into one Eastern deadline group and each uncertain order into one review group', () => {
  const waiting = (id,orders,due_at) => pkg(id,orders,{accepted_at:null,state:'awaiting',due_at});
  const packages = [
    waiting('shared',['a','b'],'2026-12-04T04:59:59Z'), // still Dec 3 in New York
    waiting('cutoff',['a'],'2026-12-04T02:00Z'),
    waiting('tomorrow',['c'],'2026-12-04T05:00Z'),
    waiting('undated',['d'],null),
    waiting('clear',['e'],'2026-12-03T19:00Z'),
    pkg('missing',['e','f'],{accepted_at:null,state:'unavailable'}),
    pkg('moving',['f']),
    pkg('done',['b'],{state:'delivered',due_at:'2026-11-25T01:00Z'}),
    pkg('stopped',['b'],{state:'stopped',due_at:'2026-11-25T01:00Z'}),
  ];
  const r=buildShipmentFundsReport(packages,[],new Map(['a','b','c','d','e','f'].map((id,i)=>[id,rec(10+i,5)])),now);
  const [accepted,awaiting,review]=r.breakdown;
  assert.deepEqual([accepted.orders,awaiting.orders,review.orders],[1,4,1]);
  assert.deepEqual(awaiting.reviews.map(g=>[g.key,g.orders,g.itemValue]),[
    ['late',1,10],['today',1,11],['later',1,12],['undated',1,13]]);
  assert.deepEqual(review.reviews.map(g=>[g.key,g.orders,g.itemValue]),[['unavailable',1,14]]);
  assert.deepEqual(review.reviews[0].rows[0].reviewPackages.map(p=>p.id),['missing']);
  assert.deepEqual(awaiting.reviews[1].rows[0].reviewPackages.map(p=>p.id),['shared']);
  assert.equal(r.breakdown.reduce((sum,g)=>sum+g.itemValue,0),75);
  assert.equal(r.undelivered.orders,6);
});

test('first scan deadlines use Eastern summer time and never treat an unverified value as money', () => {
  const packages = ['03:59','04:00'].map((t,i)=>pkg('package'+i,['o'+i],{
    state:'awaiting',accepted_at:null,due_at:'2026-07-18T'+t+'Z'}));
  const r=buildShipmentFundsReport(packages,[],new Map(),Date.parse('2026-07-18T03:00Z'));
  const first=r.breakdown.find(g=>g.stage==='awaiting');
  assert.deepEqual(first.reviews.map(g=>[g.key,g.orders,g.itemValueKnown]),[['late',0,0],['today',1,0],['later',1,0]]);
});

test('one carrier delivery preserves separate eBay states and separates authentication from the call list', () => {
  const checked='2026-12-03T23:01:00Z';
  const byId = {
    a:{status:'label_created',checked,tracking:'123456789012'},
    b:{status:'no_tracking',checked},
    c:{status:'authenticator',checked},
    d:{status:'label_created',checked},
    e:{browser_checked:checked}, f:{}, g:{status:'no_tracking',checked:'2027-01-01T00:00:00Z'},
    h:{status:'delivered',checked}
  };
  const orders=Object.keys(byId).map(id=>({order_id:id,order_number:id,platform:'ebay'}));
  const records=new Map(orders.map(({order_id:id})=>{
    const row=rec(25,20);
    row.followup.ebay_shipping=byId[id];
    if(id==='d')row.followup.delivery={description:'Delivered on Dec 3',checked:'2026-12-04T00:30:00Z'};
    if(id==='h')row.followup.hold_memos=['Funds available within 24 hours of order authentication'];
    return ['ebay:'+id,row];
  }));
  const report=buildShipmentFundsReport([pkg('a',[...records.keys()],{delivered_at:'2026-11-25T12:00:00Z'})],orders,records,now);
  assert.deepEqual(report.rows.map(r=>r.ebay.status),['label_created','no_tracking','authenticator','delivered','no_delivery','unknown','unknown','delivered']);
  assert.equal(report.overdueHeld.orders,6);
  assert.equal(report.overdueHeld.heldAmount,120);
  assert.equal(report.authenticationHeld.orders,2);
  assert.equal(report.allDelivered.orders,8);
  assert.equal(report.allDelivered.packages,1);
  const csv=reportCsv(report.rows);
  assert.match(csv,/eBay shipping status/);
  assert.match(csv,/Label created/);
  assert.match(csv,/No tracking added/);
  assert.match(csv,/Delivered/);
  assert.match(csv,/123456789012/);
});

test('a shared delivery moves from waiting to verification to the call list once, exactly 48 hours after delivery',()=>{
 const records=new Map([['a',rec(100,30)],['b',rec(100,45)]]);
 const packages=[pkg('one',['a','b','a'],{delivered_at:'2026-12-02T05:00Z'})];
 const snapshot=at=>{
  const r=buildShipmentFundsReport(packages,[],records,Date.parse(at));
  assert.equal(r.waitingHeld.timeline.length,r.waitingHeld.orders ? 1 : 0);
  return [r.waitingHeld.heldAmount,r.overdueHeld.heldAmount,r.followupNeedsVerification.orders];
 };
 assert.deepEqual(snapshot('2026-12-04T04:59:59Z'),[75,0,0]);
 assert.deepEqual(snapshot('2026-12-04T05:00:00Z'),[0,0,2]);
 records.get('a').payment.checked='2026-12-04T05:00Z';
 assert.deepEqual(snapshot('2026-12-04T05:02Z'),[0,30,1]);
 records.get('b').payment.checked='2026-12-04T05:03Z';
 assert.deepEqual(snapshot('2026-12-04T05:04Z'),[0,75,0]);
});

test('waiting timeline adds verified cents once per order at its final delivery plus 48 hours',()=>{
 const packages=[
  pkg('later',['split','second','second'],{delivered_at:'2026-12-03T18:20:02-05:00'}),
  pkg('earlier',['split','first'],{delivered_at:'2026-12-03T13:12:00Z'}),
  pkg('other',['third'],{delivered_at:'2026-12-03T23:20:02Z'}),
  pkg('stopped',['first'],{state:'stopped',delivered_at:'2026-12-04T01:30Z'})
 ];
 const records=new Map([['first',rec(20,0.10)],['second',rec(50,0.20)],['split',rec(60,20.07)],
  ['third',rec(90,40,{payment:{fund:'mixed',held:12.34,credit:90,checked:'2026-12-04T01:00Z'}})]]);
 const {waitingHeld:g}=buildShipmentFundsReport(packages,[],records,now);
 assert.deepEqual(g.timeline,[
  {at:Date.parse('2026-12-05T13:12:00Z'),cents:10,orders:1},
  {at:Date.parse('2026-12-05T23:20:02Z'),cents:3271,orders:4}
 ]);
 assert.equal(g.timeline.at(-1).cents/100,g.heldAmount);
 assert.equal(g.timeline.at(-1).orders,g.orders);
});

test('an open issue removes only the affected order from a shared delivery, including at the final step',()=>{
 const clear=rec(20,17.25);
 const records=new Map([
  ['clear',clear],['return',rec(50,45)],['dispute',rec(100,90)],['claim',rec(80,75)],
  ['refund',rec(50,45,{refunded:1})],['cancel',rec(30,23,{cancelled:30})],
  ['auth',rec(20,15,{followup:{...clear.followup,hold_memos:['Within 24 hours of authentication']}})],
  ['unknown',rec(10,null)],['missing',rec(1000,950,{followup:null})],
  ['stale',rec(60,55,{followup:{...clear.followup,issues_checked_at:'2026-12-01T00:00Z'}})]
 ]);
 const orders=[...records.keys()].map(id=>({platform:'ebay',order_id:id,order_number:id}));
 const keys=[...records.keys()].map(id=>'ebay:'+id);
 const packages=[pkg('shared',keys.filter(k=>k!=='ebay:dispute'),{delivered_at:'2026-12-03T13:00Z'}),
  pkg('last',['ebay:dispute'],{delivered_at:'2026-12-03T14:00Z'})];
 const read=()=>buildShipmentFundsReport(packages,orders,new Map([...records].map(([id,r])=>['ebay:'+id,r])),now);
 assert.equal(read().waitingHeld.timeline.at(-1).cents,22725);
 records.get('return').followup.exclusions=['Open return'];
 records.get('dispute').followup.issues=[{kind:'payment_dispute',status:'OPEN'}];
 records.get('claim').followup.exclusions=['Active buyer claim'];
 const result=read();
 assert.deepEqual(result.waitingHeld.timeline,[{at:Date.parse('2026-12-05T13:00Z'),cents:1725,orders:1}]);
 assert.equal(result.excludedHeld.orders,5);
 assert.equal(result.authenticationHeld.orders,1);
 assert.equal(result.followupNeedsVerification.orders,3);
 records.get('return').followup.exclusions=[];
 assert.equal(read().waitingHeld.timeline.at(-1).cents,6225);
});
