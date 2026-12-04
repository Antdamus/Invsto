import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliveryBusinessWindow,newYorkDay,isBusinessDay} from '../shipment-business-days.mjs';
const at=s=>Date.parse(s);
test('two complete weekdays after delivery, with weekends skipped',()=>{
 assert.equal(deliveryBusinessWindow('2026-11-20T17:00Z',at('2026-11-25T04:59:59Z')).overdue,false);
 const w=deliveryBusinessWindow('2026-11-20T17:00Z',at('2026-11-25T05:00:01Z'));
 assert.equal(w.dueDay,'2026-11-24');assert.equal(w.overdue,true);assert.equal(w.completed,2);
});
test('Thanksgiving and observed New Year holidays cross dates and years correctly',()=>{
 assert.equal(deliveryBusinessWindow('2026-11-25T15:00Z',at('2026-12-01T15:00Z')).dueDay,'2026-11-30');
 assert.equal(isBusinessDay('2026-07-03'),false);
 assert.equal(isBusinessDay('2027-12-31'),false);
 assert.equal(deliveryBusinessWindow('2027-12-30T15:00Z',at('2028-01-05T15:00Z')).dueDay,'2028-01-04');
});
test('New York midnight and DST do not use the UTC date as a business date',()=>{
 assert.equal(newYorkDay('2026-12-04T02:00Z'),'2026-12-03');
 assert.equal(deliveryBusinessWindow('2026-03-06T20:00Z',at('2026-03-11T04:01Z')).dueDay,'2026-03-10');
 assert.equal(deliveryBusinessWindow('2027-01-01T00:00Z',at('2026-12-03T12:00Z')),null);
 assert.equal(deliveryBusinessWindow('not a date',at('2026-12-03T12:00Z')),null);
});
