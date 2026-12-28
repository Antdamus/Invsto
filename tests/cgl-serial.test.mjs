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

test('only one clearly positioned MODEL row can guide an overlapping serial read',()=>{
  const label={x0:30,y0:15,x1:120,y1:37},code={x0:150,y0:16,x1:220,y1:39};
  const model={text:'MODEL : X1234',words:[{text:'MODEL',bbox:label},{text:'X1234',bbox:code}]};
  const merged={text:'Ra1 g3b1'},other={text:'SERIAL : ABC123'};
  const anchor=(...lines)=>CGL.modelLine({blocks:[{paragraphs:[{lines}]}]});
  assert.deepEqual(anchor(model,merged),{label,code});
  assert.equal(anchor(model),null);
  assert.equal(anchor(model,merged,other),null);
  assert.equal(anchor(model,merged,model,merged),null);
  assert.equal(anchor({text:'CGL report number 2750000000000000'},merged),null);
  assert.equal(CGL.extract(model.text),null);
});

test('a leading colon on the row below SERIAL belongs to the label',()=>{
  const read=mark=>{
    const label={text:'SUISSE MOVEMENT. SERIAL'};
    const text=mark+'4100234567DX';
    const row={text,words:[{text,confidence:92,bbox:{x0:50,x1:340,y0:42,y1:75}}]};
    return CGL.locate({blocks:[{paragraphs:[{lines:[label,row]}]}]},800);
  };
  for(const mark of [':','"',"'","”",'-']){
    const result=read(mark);
    assert.equal(result.wrapped,true);
    assert.equal(result.hit.value,'4100234567DX');
    assert.equal(result.hit.safe,mark===':');
  }
  for(const text of [':4100234567DX','SERIAL\n:2700000000000000','SERIAL\n"Natural Diamonds 3.00']){
    assert.equal(CGL.extract(text),null);
  }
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

test('spaced serials need reliable, aligned groups and use the same key for scanning and search',()=>{
  const word=(text,x0,x1,confidence=95)=>({text,confidence,bbox:{x0,x1,y0:20,y1:50}});
  const words=[word('SERIAL',10,105),word(':',116,120),word('J',134,144,92),
    word('10234',155,240),word('5678',260,324)];
  const line={text:'SERIAL : J 10234 5678',words};
  const data={blocks:[{paragraphs:[{lines:[line]}]}],confidence:99};
  const read=()=>CGL.candidate(data,600);
  assert.equal(CGL.initial(data).prefix,words[2]);
  assert.deepEqual(read(),{value:'J102345678',confidence:92,safe:true});
  assert.equal(CGL.normalize('j 10234  5678'),read().value);
  for(const w of words.slice(2)){
    const old=w.confidence;
    w.confidence=72;
    assert.equal(read().safe,false);
    w.confidence=old;
  }
  words.push(word('terms',440,510));
  assert.equal(read().value,'J102345678');
  words[4].bbox.y0=42;
  assert.equal(read().safe,false);
  words[4].bbox.y0=20;
  words[2].text='|';
  assert.equal(read(),null);
  assert.equal(CGL.initial(data).prefix,words[2]);
  words[2].text='112';
  assert.equal(CGL.initial(data),null);
  assert.equal(read().value,'112102345678');
  words[4].text='DIAM';
  assert.equal(read().safe,false);
  assert.equal(CGL.candidate({text:line.text,confidence:99},600).safe,false);
});

test('a spaced serial can end in short letter pairs with reliable, aligned boxes',()=>{
  const word=(text,x0,x1,confidence=92)=>({text,confidence,bbox:{x0,x1,y0:20,y1:50}});
  const words=[word('SERIAL',16,120),word(':',132,135),word('2610',150,225),
    word('Q58',240,300),word('AB',310,350,86),word('RT',364,406)];
  const data={blocks:[{paragraphs:[{lines:[{text:'SERIAL : 2610 Q58 AB RT',words}]}]}]};
  const read=()=>CGL.candidate(data,550);
  assert.deepEqual(read(),{value:'2610Q58ABRT',confidence:86,safe:true});
  assert.equal(read().value,CGL.normalize('2610 q58 ab rt'));
  words[5].confidence=40;
  assert.equal(read().safe,false);
  words[5].confidence=92;
  words[5].bbox.y0=39;
  assert.equal(read().safe,false);
  words[5].bbox.y0=20;
  words[5].text='TERMS';
  assert.equal(read().safe,false);
  words[5].text='RT';
  words.push(word('OF',418,445));
  assert.equal(read().safe,false);
  words.splice(2,5,word('27',155,192),word('AB',204,246),word('RT',258,298));
  assert.equal(read().safe,false);
});

test('isolated line tolerates space after the label but excludes a distant stray digit',()=>{
  const word=(text,x0,x1,y1=60)=>({text,bbox:{x0,x1,y0:20,y1},confidence:91});
  const line={text:'SERIAL : B304089 3',words:[
    word('SERIAL',20,150),word(':',170,180),word('B304089',242,412),word('3',522,545,21)
  ]};
  const data={blocks:[{paragraphs:[{lines:[line]}]}]};
  const read=CGL.locate(data,600,{singleLine:true});
  assert.equal(read.hit.value,'B304089');
  assert.equal(read.hit.safe,true);
});

test('unread print requires a confident completion of the observed prefix',()=>{
  const short={value:'B30408',confidence:95,safe:true};
  const full={value:'B304089',confidence:90,safe:true};
  assert.deepEqual(CGL.checkEnding(short,full),full);
  assert.deepEqual(CGL.checkEnding({...short,value:'B3040',safe:false},full),full);
  for(const rerun of [null, short, {...short,value:'B3040'}, {...full,value:'8304089'}, {...full,safe:false}]){
    const uncertain=CGL.checkEnding(short,rerun);
    assert.equal(uncertain.safe,false);
    const gate=CGL.tracker();
    assert.deepEqual([gate.observe(uncertain),gate.observe(uncertain),gate.observe(uncertain)],['reading','reading','review']);
  }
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

test('one retry alert per unreadable certificate, silence between cards and while held',()=>{
  const gate=CGL.tracker(),read={value:'Z012345',safe:true};
  const frames=(hit,printed)=>Array.from({length:20},()=>gate.observe(hit,printed));
  assert.ok(frames(null,false).every(state=>state==='looking'));
  assert.equal(frames(null,true).filter(state=>state==='retry').length,1);
  assert.equal(gate.observe(read),'reading');
  assert.equal(gate.observe(read),'ready');
  gate.accept(read.value);
  assert.ok(frames(read,true).every(state=>state==='held'));
  frames(null,false);
  const unstable=Array.from({length:20},(_,i)=>gate.observe(i%2?read:null,true));
  assert.equal(unstable.filter(state=>state==='retry').length,1);
});
