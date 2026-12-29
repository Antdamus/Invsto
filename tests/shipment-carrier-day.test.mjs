import assert from 'node:assert/strict';
import {test} from 'node:test';
import {carrierGroups} from '../shipment-carrier-day.mjs';

const first = '2026-12-28T10:00:00Z', second = '2026-12-28T14:00:00Z';
const ebay = {platform:'ebay',order_id:'1'}, other = {platform:'tiktok',order_id:'1'};
const scans = [{at:first,kind:'package_accepted'},{at:second,kind:'package_departed'}];
const pkg = {id:'A',first_scan:first,scans,orders:[ebay,other]};
const record = {currency:'USD',sales_complete:true,net_sales:'22.45'};
test('split labels, shared orders and later delivery are distinct events with one value per order per view',()=>{
  const split = {id:'B',first_scan:'2026-12-27T12:00:00Z',orders:[ebay],scans:[{at:second,kind:'delivered'}]};
  const cash = new Map([['ebay:1',record],['tiktok:1',{...record,net_sales:0.09}]]);
  const groups = carrierGroups([pkg,split],cash);
  assert.equal(groups.first.sales,22.54);
  assert.equal(groups.first.packages,1);
  assert.equal(groups.first.rows.length,1);
  assert.equal(groups.all.sales,22.54);
  assert.equal(groups.all.packages,2);
  assert.equal(groups.all.rows.length,3);
  assert.equal(groups.all.orders,2);
  assert.equal(groups.delivered.sales,22.45);
  assert.equal(groups.delivered.rows.length,1);
});
test('unmatched scans remain visible, and incomplete or foreign currency values stay out of totals',()=>{
  for (const unknown of [undefined,{...record,currency:'CAD'},{...record,net_sales:null},{...record,sales_complete:false}]) {
    const cash = new Map([['ebay:1',record],['tiktok:1',unknown]]);
    const groups = carrierGroups([pkg,{...pkg,id:'orphan',orders:[]}],cash);
    assert.equal(groups.all.sales,22.45);
    assert.equal(groups.all.salesKnown,1);
    assert.equal(groups.all.orders,2);
    assert.equal(groups.all.missing,1);
    assert.equal(groups.all.rows.length,4);
  }
});
