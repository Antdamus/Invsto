import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliveryWindow} from '../shipment-delivery-window.mjs';

test('a Friday delivery reaches 48 hours at the same time on Sunday',()=>{
 const start='2026-12-18T13:02:45-05:00';
 const before=deliveryWindow(start,Date.parse('2026-12-20T18:02:44.999Z'));
 assert.deepEqual(before,{deliveryDay:'2026-12-18',elapsedHours:47,dueAt:'2026-12-20T18:02:45.000Z',overdue:false});
 const at=deliveryWindow(start,Date.parse('2026-12-20T18:02:45Z'));
 assert.equal(at.overdue,true);
 assert.equal(at.elapsedHours,48);
});

test('holidays, New York midnight, and changes of UTC offset do not delay or shorten 48 hours',()=>{
 for(const [delivery,cutoff] of [
  ['2026-12-24T14:00Z','2026-12-26T14:00:00.000Z'],
  ['2026-03-06T14:00Z','2026-03-08T14:00:00.000Z'],
  ['2026-10-30T14:00Z','2026-11-01T14:00:00.000Z'],
  ['2026-12-31T14:00Z','2027-01-02T14:00:00.000Z']
 ])assert.equal(deliveryWindow(delivery,Date.parse(cutoff)).dueAt,cutoff);
 assert.equal(deliveryWindow('2026-12-04T02:00Z',Date.parse('2026-12-04T03:00Z')).deliveryDay,'2026-12-03');
});

test('future, incomplete and unzoned times cannot start a follow-up clock',()=>{
 for(const bad of ['2027-01-01T00:00Z','2026-12-02','2026-12-02T12:00','not a date',null]){
  assert.equal(deliveryWindow(bad,Date.parse('2026-12-03T12:00Z')),null);
 }
});
