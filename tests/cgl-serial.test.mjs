import {test} from 'node:test';
import assert from 'node:assert/strict';
import CGL from '../cgl-serial.js';

test('select only printed watch SERIAL on same line or below, never report, date or model',()=>{
  for(const printed of [
    'CGL report number 2750000000000000\nMOVEMENT. SERIAL : 4072123456DY\nNatural Diamonds',
    'ORIGINAL SUISSE MOVEMENT.SERIAL:\n4072123456DY',
    'SERIAL NO. 4072123456DY',
    'movement. serial :4072123456dy',
    'SERIAL : 4072123456DY no repres',
    'MOVEMENT. SERIAL : 4072 123456DY'
  ]) assert.equal(CGL.extract(printed)?.value,'4072123456DY',printed);
  for(const invalid of ['MOVEMENT','SERIAL :\nNatural Diamonds','MODEL : 16013',
    'CGL report number 2750000000000000','SERIAL : 2750000000000000','SERIAL : 1234\nSERIAL : 2345',
    'DATE 12.12.2026\nCGL 2750000000000000']) assert.equal(CGL.extract(invalid),null,invalid);
});

test('confidence is taken from the value, ignoring terms in the next column',()=>{
  const word=(text,x,confidence=95)=>({text,bbox:{x0:x,x1:x+85,y0:5,y1:25},confidence});
  const read=conf=>CGL.candidate({blocks:[{paragraphs:[{lines:[
    {text:'SERIAL: XY01234 terms',words:[word('SERIAL:',1),word('XY01234',97,conf),word('terms',320)]}
  ]}]}]},512);
  assert.deepEqual(read(92),{value:'XY01234',confidence:92,safe:true});
  assert.equal(read(64).safe,false);
  assert.equal(CGL.candidate({text:'SERIAL: 0012345',confidence:99},800).safe,false);
});

test('two matching reads required, one held certificate does not repeat, uncertain reads pause',()=>{
  const gate=CGL.tracker(), first={value:'12345AB',safe:true}, next={value:'12345AC',safe:true};
  assert.equal(gate.observe(first),'reading');
  assert.equal(gate.observe(next),'reading');
  assert.equal(gate.observe(first),'reading');
  assert.equal(gate.observe(first),'ready');
  gate.accept(first.value);
  assert.equal(gate.observe(first),'held');
  assert.equal(gate.observe(first),'held');
  assert.equal(gate.observe(next),'reading');
  assert.equal(gate.observe(next),'ready');
  gate.accept(next.value);
  const weak={value:'Z1234',safe:false};
  assert.equal(gate.observe(weak),'reading');
  assert.equal(gate.observe(weak),'reading');
  assert.equal(gate.observe(weak),'review');
});
