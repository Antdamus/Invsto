import {test,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testStore} from './cgl-stacks-fixture.mjs';

let store,session;
before(async()=>{store=await testStore()});
after(()=>store?.db.close());
const cmd=(_op,_expected=1,args={},actor=store.ann)=>store.change({
  _session:session,_request:randomUUID(),_op,_stack:1,_expected,...args
},actor);
const scan=(_serial,v,stack=1)=>cmd('add',v,{_serial,_stack:stack});
beforeEach(async()=>{
  session=randomUUID();
  await cmd('create',null,{_name:'December sale',_capacity:4});
});

test('active team can share a session, unauthenticated and inactive actors cannot read, write, or bypass commands',async()=>{
  const {db,act,ann,bill,read}=store;
  assert.equal((await read(session,bill)).stacks[0].by,'Ann');
  await assert.rejects(act(ann,'update cgl_stack_sessions set closed=true'),/permission denied/);
  await assert.rejects(act(ann,'select * from cgl_stack_events'),/permission denied/);
  await assert.rejects(act(ann,'delete from cgl_stacks'),/permission denied/);
  await db.query('update employees set active=false where user_id=$1',[bill]);
  for(const actor of ['',randomUUID(),bill]){
    assert.deepEqual(await act(actor,'select * from cgl_stack_sessions'),[]);
    await assert.rejects(read(session,actor),/active Invsto/);
    await assert.rejects(cmd('new_stack',1,{},actor),/active Invsto/);
    await assert.rejects(cmd('insert_repeat',1,{_serial:'R1000',_position:1},actor),/active Invsto/);
    await assert.rejects(store.resize({_session:session,_request:randomUUID(),_previous_capacity:4,_capacity:5},actor),/active Invsto/);
  }
  await db.query('update employees set active=true where user_id=$1',[bill]);
});

test('top first, capacity, ordered pull and undo with no reflow to another pile',async()=>{
  for(let i=1;i<=4;i++)await scan('AX00'+i,i);
  await assert.rejects(scan('AX005',5),/full/);
  await cmd('new_stack',5);
  await scan('B0001',1,2);
  await assert.rejects(scan('ax 00-1',2,2),/already in stack 1/);
  await assert.rejects(cmd('pull',5,{_serial:'AX002',_position:1}),/Position changed/);
  const after=await cmd('pull',5,{_serial:'AX002',_position:3},store.bill);
  assert.deepEqual(after.stacks[0].serials,['AX004','AX003','AX001']);
  assert.equal(after.stacks[0].by,'Bill');
  assert.equal(after.stacks[0].last_position,3);
  assert.deepEqual(after.stacks[1].serials,['B0001']);
  await assert.rejects(cmd('pull',5,{_serial:'AX001',_position:4}),/Stack changed/);
  assert.equal((await cmd('undo',6)).stacks[0].serials[2],'AX002');
  await assert.rejects(cmd('undo',7),/No recent/);
});

test('rebuild is resumable and separate, blocks pulls, preserves other stacks and can be undone',async()=>{
  await scan('ABC123',1);await scan('DEF456',2);await cmd('new_stack',3);
  await cmd('rebuild',3);
  await assert.rejects(cmd('pull',4,{_serial:'DEF456',_position:1}),/rebuild/);
  await assert.rejects(cmd('finish_rebuild',4),/replacement/);
  await scan('DEF456',4);await scan('GHI789',5);
  await assert.rejects(scan('GHI789',1,2),/already in/);
  const draft=(await store.read(session,store.bill)).stacks[0];
  assert.deepEqual(draft.serials,['DEF456','ABC123']);
  assert.deepEqual(draft.draft,['GHI789','DEF456']);
  await assert.rejects(cmd('close',7),/rebuild/);
  assert.equal((await cmd('cancel_rebuild',6)).stacks[0].draft,null);
  assert.deepEqual((await cmd('undo',7)).stacks[0].draft,draft.draft);
  const replaced=await cmd('finish_rebuild',8);
  assert.deepEqual(replaced.stacks[0].serials,draft.draft);
  assert.equal(replaced.stacks[0].draft,null);
  assert.deepEqual((await cmd('undo',9)).stacks[0].serials,draft.serials);
});

test('report IDs rejected, retries do not add twice, close prevents writes, new session starts clean',async()=>{
  for(const value of ['2750000000000000','SERIAL','A3','<script>1'])await assert.rejects(scan(value,1),/watch serial/);
  const opts={_request:randomUUID(),_serial:'4072000012DY'};
  await cmd('add',1,opts);
  assert.equal((await cmd('add',1,opts)).revision,2);
  await assert.rejects(scan(opts._serial,2),/Already in/);
  await cmd('close',2);
  await assert.rejects(scan('B123',2),/Reopen/);
  await cmd('reopen',3);
  assert.deepEqual((await store.read(session)).stacks[0].serials,['4072000012DY']);
  const fresh=await cmd('create',null,{_session:randomUUID(),_name:'Redo',_capacity:12});
  assert.deepEqual(fresh.stacks[0].serials,[]);
});

test('two competing edits cannot both succeed, undo cannot resurrect a duplicate',async()=>{
  await scan('A100',1);
  const results=await Promise.allSettled([cmd('pull',2,{_serial:'A100',_position:1}),cmd('pull',2,{_serial:'A100',_position:1},store.bill)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  await cmd('new_stack',3);await scan('A100',1,2);
  await assert.rejects(cmd('undo',3),/already in stack 2/);
});

test('adjusting the shared limit preserves piles, drafts and undo even above the new limit',async()=>{
  const resize=(_previous_capacity,_capacity,_request=randomUUID())=>store.resize({
    _session:session,_request,_previous_capacity,_capacity
  },store.bill);
  for(const n of [0,-1,501,null])await assert.rejects(resize(4,n),/1 to 500/);
  for(let i=1;i<=4;i++)await scan('AX00'+i,i);
  await cmd('new_stack',5);
  await scan('BY001',1,2);
  await cmd('rebuild',2,{_stack:2});
  await scan('BY001',3,2);await scan('BY002',4,2);
  const before=await store.read(session),request=randomUUID();
  const result=await resize(4,1,request);
  assert.equal(result.capacity,1);
  assert.equal(result.revision,before.revision+1);
  assert.deepEqual(result.stacks,before.stacks);
  assert.deepEqual(await resize(4,1,request),result);
  assert.deepEqual(await resize(1,1),result);
  await assert.rejects(resize(4,8),/Someone changed/);
  await assert.rejects(scan('AX005',5),/full/);
  await assert.rejects(scan('BY003',5,2),/full/);
  await cmd('pull',5,{_serial:'AX002',_position:3});
  assert.equal((await cmd('undo',6)).stacks[0].serials[2],'AX002');
  await resize(1,5);
  assert.equal((await scan('AX005',7)).stacks[0].serials.length,5);
  const cancelled=await cmd('cancel_rebuild',5,{_stack:2});
  await cmd('close',cancelled.revision);
  await assert.rejects(resize(5,10),/Reopen/);
});

test('only confirmed matching serials overflow, grouped above the match across piles, one copy pulled and undone',async()=>{
  const copies=(_expected,_position=3,_serial='AX002',args={})=>
    cmd('insert_repeat',_expected,{_serial,_position,...args},store.bill);
  await assert.rejects(copies(1,1),/Match changed/);
  for(let i=1;i<=4;i++)await scan('AX00'+i,i);
  await cmd('new_stack',5);await scan('BX001',1,2);
  await assert.rejects(scan('AX002',2,2),/already in stack 1/);
  await assert.rejects(copies(2,1,'AX002',{_stack:2}),/Match changed/);
  await assert.rejects(copies(5,1),/Match changed/);
  await assert.rejects(copies(5,3,'XX002'),/Match changed/);
  await assert.rejects(copies(5,null),/Match changed/);
  const req={_request:randomUUID()};
  const first=await copies(5,3,'ax-002',req);
  assert.deepEqual(await copies(5,3,'ax-002',req),first);
  assert.equal(first.stacks[0].last_position,3);
  assert.equal(first.stacks[0].last,'insert_repeat');
  assert.deepEqual(first.stacks[0].serials,['AX004','AX003','AX002','AX002','AX001']);
  assert.deepEqual(first.stacks[1].serials,['BX001']);
  await assert.rejects(copies(5),/Stack changed/);
  await assert.rejects(copies(6,4),/Match changed/);
  await assert.rejects(scan('AX005',6),/full/);
  const third=await copies(6);
  assert.deepEqual(third.stacks[0].serials,['AX004','AX003','AX002','AX002','AX002','AX001']);
  const pull=await cmd('pull',7,{_serial:'AX002',_position:4});
  assert.deepEqual(pull.stacks[0].serials,first.stacks[0].serials);
  assert.equal(pull.stacks[0].last_position,4);
  assert.deepEqual((await cmd('undo',8)).stacks[0].serials,third.stacks[0].serials);
  await copies(9,1,'AX004');
  assert.deepEqual((await cmd('undo',10)).stacks[0].serials,third.stacks[0].serials);
  const end=await copies(11,6,'AX001');
  assert.equal(end.stacks[0].serials.length,7);
  assert.deepEqual((await cmd('pull',12,{_serial:'AX001',_position:7})).stacks[0].serials,third.stacks[0].serials);
  await cmd('close',(await store.read(session)).revision);
  await assert.rejects(copies(13),/Reopen/);
});

test('rebuild retains repeated cards in the draft and restores an overfull group without allowing a new serial',async()=>{
  for(let i=1;i<=4;i++)await scan('AB00'+i,i);
  const original=await cmd('insert_repeat',5,{_serial:'AB001',_position:4});
  await cmd('rebuild',6);
  await assert.rejects(cmd('insert_repeat',7,{_position:4,_serial:'AB001'}),/Match changed/);
  await scan('AB001',7);
  const draft=await cmd('insert_repeat',8,{_serial:'AB001',_position:1});
  assert.deepEqual(draft.stacks[0].draft,['AB001','AB001']);
  assert.deepEqual(draft.stacks[0].serials,original.stacks[0].serials);
  assert.deepEqual((await cmd('undo',9)).stacks[0].draft,['AB001']);
  await cmd('insert_repeat',10,{_serial:'AB001',_position:1});
  await scan('AB002',11);await scan('AB003',12);
  await assert.rejects(scan('AB007',13),/full/);
  await scan('AB004',13);
  assert.deepEqual((await cmd('finish_rebuild',14)).stacks[0].serials,original.stacks[0].serials);
});
