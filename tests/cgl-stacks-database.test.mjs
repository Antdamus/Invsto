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
