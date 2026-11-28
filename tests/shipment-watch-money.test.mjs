import {test} from 'node:test';
import assert from 'node:assert/strict';
import {totals,funds,transitHours,elapsed,selectPackages,scanDay} from '../shipment-watch-money.mjs';
const now=Date.parse('2026-11-28T17:00:00Z'),order=(net,payment={},extra={})=>({net_sales:net,sales_complete:true,earnings:net-3,earnings_complete:true,payment,...extra});
test('overview deduplicates whole orders across split labels, preserves refunds and negative earnings',()=>{
 const records=new Map([['ebay:a',order(100,{fund:'held'})],['ebay:b',order(0,{fund:'paid_out'},{earnings:-5})]]);
 const t=totals(['ebay:a','ebay:a','ebay:b'],records);assert.equal(t.orders,2);assert.equal(t.sales,100);assert.equal(t.earnings,92);assert.equal(t.held,1);assert.equal(t.released,1);
});
test('unknown/partial values are not zero and never turn missing funds or processing into released',()=>{
 const t=totals(['a','b','c'],new Map([['a',order(null,{}, {sales_complete:false,earnings_complete:false,earnings:1000})],['b',order(0,{fund:'processing'},{earnings_complete:false,earnings:-7})]]));
 assert.equal(t.salesKnown,1);assert.equal(t.earningsKnown,0);assert.equal(t.earnings,-7);assert.equal(t.released,0);assert.equal(t.processing,1);assert.equal(t.unknown,2);
});
test('positive payout evidence and partial holds retain their distinct meanings',()=>{
 assert.equal(funds(order(1,{fund:'available'})).label,'Released · available for payout');
 assert.equal(funds(order(1,{fund:'held',held:10,credit:80})).group,'mixed');
 assert.equal(funds(order(1,{fund:'held',held:80,credit:80,payouts:[{status:'SUCCEEDED',sale:80}]})).state,'paid_out');
 assert.equal(funds(order(1,{fund:'held',held:80,credit:80,payouts:[{status:'FAILED',sale:80}]})).state,'held');
 assert.equal(funds(order(1,{fund:'unknown',payouts:[{status:'SUCCEEDED',sale:10}]})).state,'mixed');
});
test('transit clock measures real elapsed time, excludes delivered/stopped/unscanned, rejects future scans',()=>{
 const p={accepted_at:'2026-11-26T15:00:00Z'};assert.equal(transitHours(p,now),50);assert.match(elapsed(p,now),/^2d 2h/);
 for(const patch of [{delivered_at:'2026-11-28T10:00Z'},{marketplace_delivered:true},{stopped_at:'2026-11-28'}, {accepted_at:null},{accepted_at:'2027-01-01'}])assert.equal(transitHours({...p,...patch},now),null);
 assert.equal(scanDay('2026-11-28T03:00Z'),'2026-11-27');
});
test('sort and filters apply to the whole result before pagination, use ET calendar bounds, unknown values last',()=>{
 const records=new Map(Array.from({length:85},(_,i)=>['ebay:'+i,order(i)]));
 const rows=Array.from({length:85},(_,i)=>({id:String(i).padStart(3,'0'),orders:['ebay:'+i],due_at:'2026-12-01',accepted_at:i%2?'2026-11-28T03:00Z':'2026-11-26T15:00Z'}));
 rows.push({id:'unknown',orders:['missing'],due_at:'2026-12-01'});
 assert.equal(selectPackages(rows,records,{sort:'value_desc'},now)[0].id,'084');assert.equal(selectPackages(rows,records,{sort:'value_asc'},now).at(-1).id,'unknown');
 assert.deepEqual(selectPackages(rows,records,{minValue:83,maxValue:84,sort:'value_desc'},now).map(x=>x.id),['084','083']);
 assert.equal(selectPackages(rows,records,{scanFrom:'2026-11-27',scanTo:'2026-11-27'},now).length,42);
 assert.equal(selectPackages(rows,records,{minHours:49,maxHours:51},now).length,43);
 assert.equal(selectPackages(rows,records,{sort:'transit_desc'},now)[0].id,'000');
 assert.equal(selectPackages(rows,records,{sort:'scan_desc'},now)[0].id,'001');
});
