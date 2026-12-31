import {test, before, after, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {id,db,rpc,setup,resetCases} from './repairs-fixture.mjs';
const save=(n,action,details)=>rpc('save_repair_case',id(n),action,details);
const scan=value=>rpc('match_repair_scan',value);
const first='9400100000001234567890', second='9400100000009876543210';
const details=(n,extra={})=>({line_id:id(n),quantity:1,kind:'repair',instructions:'Replace clasp',label_source:'store',shipping_payer:'customer',tracking:first,...extra});
const version=c=>({id:c.id,revision:c.revision});
const receive=async(n,c,code,extra={})=>{
  const preview=await scan(code);
  return save(n,'receive',{...version(c),scan:code,verified_method:preview.match_kind,verified_tracking:preview.tracking,...extra});
};
before(setup);
beforeEach(resetCases);
after(()=>db.close());

const walkIn=(n,extra={})=>details(n,{label_source:'in_person',shipping_payer:'not_applicable',tracking:null,...extra});
test('planned drop-off stays open until an employee confirms receipt, without a scan',async()=>{
  const planned=await save(630,'create',walkIn(10));
  assert.equal(planned.phase,'awaiting_delivery');
  assert.equal(planned.received_at,null);
  assert.equal(planned.tracking,null);
  const input={...version(planned),verified_method:'in_person',confirmed_dropoff:true,note:'Verified at the counter'};
  await assert.rejects(save(631,'receive',{...input,confirmed_dropoff:false}),/Confirm the item/);
  await assert.rejects(save(631,'receive',{...input,scan:first}),/without a scan/);
  await assert.rejects(receive(631,planned,first),/Change the return method/);
  await db.exec(`set test.actor='${id(2)}'`);
  const checked=await save(632,'receive',input);
  assert.equal(checked.phase,'in_store');
  assert.equal(checked.match_kind,'in_person');
  assert.equal(checked.received_by,id(2));
  assert.ok(checked.received_at);
  assert.equal(checked.received_tracking,null);assert.equal(checked.scanned_code,null);
  assert.equal((await save(632,'receive',input)).received_at,checked.received_at);
  await assert.rejects(save(633,'receive',input),/has changed/);
  await assert.rejects(save(634,'receive',{...input,...version(checked)}),/already checked in/);
});
test('immediate in-person intake is atomic on retry and rejects stray shipping details',async()=>{
  for(const invalid of [{tracking:first},{carrier:'UPS'},{label_path:'wrong.pdf'},{shipping_payer:'store'}]){
    await assert.rejects(save(639,'create',walkIn(10,invalid)),/in-person/);
  }
  await assert.rejects(save(639,'create',details(10,{check_in_now:true})),/in-person case/);
  const request=walkIn(10,{kind:'exchange',check_in_now:true});
  const c=await save(640,'create',request);
  assert.equal(c.phase,'in_store');assert.equal(c.received_by,id(1));
  assert.equal(c.match_kind,'in_person');
  assert.deepEqual(await save(640,'create',request),c);
  assert.deepEqual((await db.query('select action from repair_case_events order by revision')).rows.map(e=>e.action),['create','receive']);
  await assert.rejects(save(641,'create',request),/open case/);
  await assert.rejects(save(642,'edit',{...details(10),...version(c)}),/original label/);
  await assert.rejects(save(643,'send',{...version(c),confirmed_handoff:true}),/label|ready/i);
});
test('an in-person handoff can replace an expected package while preserving its original label',async()=>{
  const c=await save(650,'create',details(10));
  const received=await save(651,'receive',{...version(c),verified_method:'in_person',confirmed_dropoff:true});
  assert.equal(received.tracking,first);
  assert.equal(received.match_kind,'in_person');
  assert.equal(received.received_tracking,null);
  assert.equal(received.phase,'in_store');
});

test('trusted shipped order, line photos, private label, quantity, retries and one open case per item',async()=>{
  const o=await rpc('repair_order_item',id(10));
  assert.equal(o.contact.name,'Alice');
  assert.deepEqual(o.screenshots.map(p=>p.path).sort(),['first.png','video-receipts/111222333444.png']);
  const other=await rpc('repair_order_item',id(12));
  assert.deepEqual(other.screenshots.map(p=>p.path).sort(),['same-item-other-line.png','wrong-line.png']);
  await assert.rejects(save(100,'create',details(15)),/shipped item/);
  await assert.rejects(save(100,'create',details(10,{quantity:2})),/shipped quantity/);
  await assert.rejects(save(100,'create',details(10,{tracking:''})),/valid return tracking/);
  await assert.rejects(save(100,'create',details(10,{tracking:'123456789012345'})),/outbound/);
  const path=`${id(1)}/${id(100)}/${id(101)}.pdf`;
  const body=details(10,{label_path:path,order_snapshot:{buyer_username:'spoofed'}});
  await assert.rejects(save(100,'create',body),/label is missing/);
  await db.exec(`insert into storage.objects values('repair-return-labels','${path}')`);
  await assert.rejects(save(999,'create',body),/label is missing/);
  const c=await save(100,'create',body);
  assert.equal(c.order_snapshot.buyer_username,'alice');
  assert.equal(c.status,'awaiting_delivery'); assert.equal(c.received_at,null);
  assert.equal((await save(100,'create',body)).id,c.id);
  await assert.rejects(save(100,'create',details(10)),/already saved/);
  await assert.rejects(save(101,'create',details(10)),/open case/);
  assert.equal((await db.query('select * from storage.objects')).rows.length,1);
});

test('full, routed, unique partial, ambiguous, cross-buyer and wrong-case checks are authoritative',async()=>{
  await save(100,'create',details(10));
  const fedex='(96)'+'1'.repeat(18)+'00'+'817392746012';
  assert.equal((await scan(fedex)).tracking,'817392746012');
  const newCase=await save(130,'create',details(13,{tracking:fedex}));
  assert.equal(newCase.tracking,'817392746012');
  assert.equal((await scan(fedex)).match_kind,'carrier_barcode');
  const c=await save(102,'create',details(11,{tracking:second,kind:'exchange'}));
  assert.equal((await scan(']C1 '+first.slice(0,10)+'-'+first.slice(10))).match_kind,'full');
  assert.equal((await scan('42033101'+first)).match_kind,'carrier_barcode');
  assert.equal((await scan(first.slice(-12))).match_kind,'unique_partial');
  await assert.rejects(scan(first.slice(-11)),/12 characters/);
  await assert.rejects(scan(first.slice(0,12)),/Ambiguous/);
  await assert.rejects(save(103,'create',details(12,{tracking:second})),/different buyer/);
  await assert.rejects(receive(104,c,first,{confirm_different:true,note:'try wrong package'}),/another case/);
  await assert.rejects(save(104,'receive',{...version(c),scan:second,verified_tracking:first,verified_method:'full'}),/changed/);
  const received=await receive(104,c,second.slice(-12));
  assert.equal(received.match_kind,'unique_partial');
  assert.equal(received.scanned_code,second.slice(-12)); assert.equal(received.received_tracking,second);
  assert.ok(received.received_at); assert.equal(received.received_by,id(1));
  assert.equal((await receive(104,c,second.slice(-12))).received_at,received.received_at);
  await assert.rejects(receive(105,c,second),/changed/);
  await assert.rejects(receive(105,received,second),/already checked in/);
  await assert.rejects(save(106,'close',{...version(received),note:'Returned to buyer'}),/shipping label and handoff/);
  await assert.rejects(scan(first.slice(0,12)),/Ambiguous/);
});

test('customer-supplied tracking may arrive later, different tracking preserves both numbers and employee',async()=>{
  const setup=details(12,{label_source:'customer',tracking:'',shipping_payer:'undecided'});
  const c=await save(107,'create',setup);
  const expected='1Z0123456789123456';
  const changed=await save(108,'edit',{...setup,...version(c),tracking:expected,shipping_payer:'store_later'});
  assert.equal(changed.tracking,expected);
  await assert.rejects(save(109,'edit',{...setup,...version(changed)}),/original label/);
  const newCode='99999995555555123456';
  await assert.rejects(receive(110,changed,newCode),/Verify the buyer/);
  await assert.rejects(receive(110,changed,'123456789012345',{confirm_different:true,note:'wrong'}),/outbound/);
  await db.exec(`set test.actor='${id(2)}'`);
  const r=await receive(110,changed,newCode,{confirm_different:true,note:'Verified with buyer'});
  assert.equal(r.tracking,expected); assert.equal(r.received_tracking,newCode);
  assert.equal(r.received_by,id(2)); assert.equal(r.match_kind,'different');
  const log=(await db.query('select * from repair_case_events where case_id=$1 order by revision',[c.id])).rows;
  assert.deepEqual(log.map(e=>e.action),['create','edit','receive']); assert.equal(log[2].actor_name,'Ben');
  await db.exec(`set test.actor='${id(1)}'`);
  const noLabel=await save(111,'create',{...setup,line_id:id(13)});
  const received=await receive(112,noLabel,'420331019400999999999999999999',{confirm_different:true,note:'Customer mailed directly'});
  assert.equal(received.match_kind,'unlisted');assert.equal(received.received_tracking,'9400999999999999999999');
});

test('shared label for one buyer needs an explicit item selection and cancellation leaves other items alone',async()=>{
  await save(100,'create',details(10));
  const c=await save(120,'create',details(14));
  assert.equal((await scan(first)).case_ids.length,2);
  await assert.rejects(save(121,'close',{...version(c),note:'test'}),/shipping label and handoff/);
  await save(122,'cancel',{...version(c),note:'Customer changed plans'});
  assert.equal((await scan(first)).case_ids.length,1);
});

test('a new exact match beats a partial and prevents a stale preview from checking in the wrong order',async()=>{
  const c=await save(100,'create',details(10));
  const code=first.slice(-12);
  const preview=await scan(code);
  const other=await save(101,'create',details(11,{tracking:code}));
  const now=await scan(code);
  assert.equal(now.match_kind,'full');
  assert.deepEqual(now.case_ids,[other.id]);
  await assert.rejects(save(102,'receive',{...version(c),scan:code,
    verified_method:preview.match_kind,verified_tracking:preview.tracking}),/another case/);
  assert.equal((await db.query('select count(*)::int n from repair_cases where received_at is not null')).rows[0].n,0);
});

test('changing the label while receipt is open invalidates the preview, and changing the payer preserves check-in',async()=>{
  const body=details(10,{label_source:'customer',tracking:''});
  const c=await save(100,'create',body);
  const updated=await save(101,'edit',{...body,...version(c),tracking:first});
  await assert.rejects(receive(102,c,first),/has changed/);
  const received=await receive(103,updated,first);
  const edit=await save(104,'edit',{...body,...version(received),tracking:first,shipping_payer:'store'});
  assert.equal(edit.received_at,received.received_at);
  assert.equal(edit.shipping_payer,'store');
  assert.equal(edit.status,'in_store');
  await assert.rejects(save(105,'cancel',{...version(edit),note:'test'}),/case status/);
});

const fileKey=(actor,request,n,ext)=>`${id(actor)}/${id(request)}/${id(n)}.${ext}`;
async function upload(path, mime='image/jpeg', size=3200) {
  const bucket=path.endsWith('.pdf')?'repair-shipping-labels':'repair-completion-photos';
  await db.query('insert into storage.objects values($1,$2,$3)',[bucket,path,{mimetype:mime,size}]);
  return path;
}
const shipment='1Z7458234512345678';
const proof=(c,photos)=>({...version(c),resolution:'exchange',verified:true,note:'Size 7 checked',photos});
const label=(c,path,code=shipment)=>({...version(c),ship_label_path:path,ship_tracking:code,ship_carrier:'UPS'});
const handoff=c=>({...version(c),ship_tracking:c.ship_tracking,confirmed_handoff:true});

test('actual exchange, proof, label and shipment are durable independent steps with separate employees',async()=>{
  const c=await save(200,'create',details(10));
  const a=await upload(fileKey(1,202,401,'jpg'));
  const b=await upload(fileKey(1,202,402,'png'),'image/png');
  await assert.rejects(save(202,'complete',proof(c,[a,b])),/Check in/);
  const arrived=await receive(201,c,first);
  await assert.rejects(save(203,'label',label(arrived,a)),/photos first/);
  const done=await save(202,'complete',proof(arrived,[a,b]));
  assert.equal(done.kind,'repair');assert.equal(done.resolution,'exchange');
  assert.deepEqual(done.completion_photos,[a,b]);
  assert.equal(done.completed_by,id(1));assert.equal(done.outcome,'Size 7 checked');
  assert.equal(done.phase,'needs_label');assert.equal(done.ended_at,null);
  await assert.rejects(save(204,'send',handoff(done)),/handoff/);
  await assert.rejects(save(205,'edit',{...details(10),...version(done),kind:'exchange'}),/original request/);
  await db.exec(`set test.actor='${id(2)}'`);
  const path=await upload(fileKey(2,206,403,'pdf'),'application/pdf');
  const ready=await save(206,'label',label(done,path));
  assert.equal(ready.phase,'ready_to_ship');assert.equal(ready.ship_tracking,shipment);
  assert.equal(ready.label_saved_by,id(2));assert.equal(ready.received_tracking,first);
  assert.equal(ready.sent_at,null);assert.equal(ready.ended_at,null);
  assert.equal((await db.query('select * from storage.objects')).rows.length,3);
  await assert.rejects(save(207,'send',{...handoff(ready),confirmed_handoff:false}),/handoff/);
  await assert.rejects(save(207,'send',{...handoff(ready),ship_tracking:first}),/handoff/);
  const sent=await save(207,'send',handoff(ready));
  assert.equal(sent.sent_by,id(2));assert.ok(sent.sent_at);
  assert.equal(sent.ended_at,sent.sent_at);assert.equal(sent.received_at,arrived.received_at);
  assert.equal(sent.phase,'sent');assert.equal(sent.status,'closed');
  assert.equal((await save(207,'send',handoff(ready))).sent_at,sent.sent_at);
  await assert.rejects(save(208,'send',handoff(sent)),/changed/);
  await assert.rejects(save(209,'create',details(12,{tracking:shipment})),/label to a customer/);
  const events=(await db.query('select action,actor_name from repair_case_events order by revision')).rows;
  assert.deepEqual(events.map(e=>e.action),['create','receive','complete','label','send']);
  assert.equal(events.at(-1).actor_name,'Ben');
  await db.exec(`set test.actor='${id(3)}'`);
  assert.equal((await db.query('select * from storage.objects')).rows.length,0);
  await assert.rejects(save(210,'send',handoff(ready)),/staff access/);
});

test('cannot bypass checks with free text, wrong or missing evidence, an older label or superseded handoff',async()=>{
  const c=await receive(221,await save(220,'create',details(10)),first);
  await assert.rejects(rpc('save_repair_intake',id(222),'close',{...version(c),note:'Skip'}),/permission denied/);
  const photo=await upload(fileKey(1,222,501,'jpg'));
  const invalid=await upload(fileKey(1,222,502,'jpg'),'application/pdf');
  const missing=fileKey(1,222,503,'jpg');
  for(const photos of [[],[photo,photo],[missing],[invalid]]) {
    await assert.rejects(save(222,'complete',proof(c,photos)),/photo/);
  }
  await assert.rejects(save(222,'complete',{...proof(c,[photo]),resolution:'other'}),/outcome/);
  await assert.rejects(save(222,'complete',{...proof(c,[photo]),verified:false}),/outcome/);
  await assert.rejects(save(223,'complete',proof(c,[photo])),/photo/);
  const done=await save(222,'complete',proof(c,[photo]));
  await assert.rejects(save(224,'label',label(done,missing)),/Upload/);
  const file=await upload(fileKey(1,224,504,'pdf'),'application/pdf');
  await assert.rejects(save(225,'label',label(done,file)),/Upload/);
  for (const code of [first,'11111111112222','123456789012345','bad','']) {
    await assert.rejects(save(224,'label',label(done,file,code)),/new shipping label|full tracking/);
  }
  const ready=await save(224,'label',label(done,file));
  const next=await upload(fileKey(1,225,505,'pdf'),'application/pdf');
  const replaced=await save(225,'label',label(ready,next,second));
  await assert.rejects(save(226,'send',handoff(ready)),/changed/);
  assert.equal(replaced.ship_tracking,second);
  await assert.rejects(save(226,'send',{...handoff(replaced),ship_tracking:shipment}),/handoff/);
  assert.equal((await save(226,'send',handoff(replaced))).ship_tracking,second);
});

test('a repair can share a shipment with another piece for the same buyer, never another buyer or a later return',async()=>{
  async function repaired(n,line,tracking) {
    const c=await receive(n+1,await save(n,'create',details(line,{tracking})),tracking);
    const file=await upload(fileKey(1,n+2,601,'jpg'));
    const done=await save(n+2,'complete',{...proof(c,[file]),resolution:'repair',note:'Clasp repaired and tested.'});
    assert.equal(done.resolution,'repair');
    const path=await upload(fileKey(1,n+3,602,'pdf'),'application/pdf');
    return save(n+3,'label',label(done,path));
  }
  const ready=await repaired(300,10,first);
  await assert.rejects(repaired(310,11,second),/another customer/);
  const companion=await repaired(320,12,first);
  assert.equal(companion.ship_tracking,ready.ship_tracking);
  await save(330,'send',handoff(ready));
  await save(331,'send',handoff(companion));
  await assert.rejects(repaired(340,10,'9400881234567788999922'),/earlier shipment/);
});

test('no direct edits, anonymous access, or inactive staff access',async()=>{
  const path=`${id(1)}/${id(100)}/${id(101)}.pdf`;
  await db.exec(`insert into storage.objects values('repair-return-labels','${path}')`);
  await save(100,'create',details(10,{label_path:path}));
  assert.equal((await db.query('select * from storage.objects')).rows.length,1);
  await assert.rejects(db.exec("update repair_cases set status='closed'"),/permission denied/);
  await assert.rejects(db.exec("delete from repair_case_events"),/permission denied/);
  await db.exec(`set test.actor='${id(3)}'`);
  assert.equal((await db.query('select * from repair_cases')).rows.length,0);
  assert.equal((await db.query('select * from storage.objects')).rows.length,0);
  await assert.rejects(scan(first),/staff access/);
  await assert.rejects(save(123,'create',details(16)),/staff access/);
  await db.exec('set role anon');
  await assert.rejects(scan(first),/permission denied/);
  await db.exec('reset role');
  assert.equal((await db.query("select count(*)::int n from ebay_order_lines where line_status='fulfilled'")).rows[0].n,14);
});
