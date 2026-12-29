import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {sync, plan, Review} from '../supabase/functions/ebay-label-tracking/shipping.ts';

const item = {lineItemId:'91', legacyItemId:'555', quantity:2};
const second = {...item, lineItemId:'92'};
const job = {order_number:'11-12345-12345', carrier:'FedEx', tracking:'123456780001', buyer:'user', items:[item]};
const order = {orderId:job.order_number, buyer:{username:'user'}, orderPaymentStatus:'PAID',
  cancelStatus:{cancelState:'NONE_REQUESTED'}, orderFulfillmentStatus:'NOT_STARTED',
  lineItems:[item,second].map(i=>({...i,lineItemFulfillmentStatus:'NOT_STARTED'}))};
const empty = {fulfillments:[]};
const shipment = {lineItems:[item],shippingCarrierCode:'FEDEX',shipmentTrackingNumber:job.tracking};
const existing = {fulfillments:[shipment]};

test('one fulfillment per selected order with the exact line selection, quantity, carrier and tracking',async()=>{
  const posts=[];
  for(let i=0;i<5;i++) {
    const id='11-12345-1234'+i;
    let reserved=false;
    const result=await sync({...job,order_number:id}, async (path,payload)=>{
      if(payload){assert.ok(reserved);posts.push([path,payload]);return new Response(null,{status:201});}
      if(path.endsWith('/shipping_fulfillment')) return reserved ? Response.json(existing) : new Response(null,{status:204});
      return Response.json({...order,orderId:id});
    },async()=>reserved=true);
    assert.equal(result.state,'sent');
  }
  assert.equal(new Set(posts.map(([path])=>path)).size,5);
  for(const [path,payload] of posts){
    assert.ok(path.endsWith('/shipping_fulfillment'));
    assert.deepEqual(payload,{lineItems:[{lineItemId:'91',quantity:2}],shippingCarrierCode:'FedEx',trackingNumber:job.tracking});
  }
  assert.equal(plan({...job,items:[item,second]},order,empty).lineItems.length,2);
});

test('existing packages, wrong buyer, holds and partial shipments cannot be overwritten',()=>{
  assert.equal(plan(job,order,existing),null);
  const missingQuantity={fulfillments:[{...shipment,lineItems:[{lineItemId:'91'}]}]};
  assert.throws(()=>plan(job,order,missingQuantity),Review);
  assert.equal(plan({...job,items:[{...item,quantity:1}]},
    {...order,lineItems:[{...order.lineItems[0],quantity:1}]},missingQuantity),null);
  assert.equal(plan(job,order,{fulfillments:[{...shipment,lineItems:[{...item,quantity:'2'}]}]}),null);
  for(const changes of [{orderPaymentStatus:'PARTIALLY_REFUNDED'},{orderPaymentStatus:'PENDING'}, {buyer:{username:'someone'}},
    {orderId:'different'}, {cancelStatus:{cancelState:'CANCEL_REQUESTED'}}, {orderFulfillmentStatus:'FULFILLED'},
    {lineItems:[]}, {lineItems:[{...item,lineItemFulfillmentStatus:'FULFILLED'}]},
    {lineItems:[{...order.lineItems[0],quantity:3}]}, {lineItems:[{...order.lineItems[0],legacyItemId:'999'}]}]) {
    assert.throws(()=>plan(job,{...order,...changes},empty),Review);
  }
  for(const data of [{},{fulfillments:[{}]}, {fulfillments:[shipment,shipment]}, ...[
    {shippingCarrierCode:'USPS'}, {shipmentTrackingNumber:'999999999999'},
    {lineItems:[{...item,quantity:1}]}, {lineItems:[second]}].map(change=>({fulfillments:[{...shipment,...change}]}))]){
    assert.throws(()=>plan(job,order,data),Review);
  }
  assert.ok(plan(job,order,{fulfillments:[{...shipment,lineItems:[second],shipmentTrackingNumber:'999999999999'}]}));
});

test('lost response only reconciles by reading eBay and never repeats the write',async()=>{
  let posts=0, seen=empty;
  const call=async(path,body)=>{
    if(body){posts++;throw Error('disconnected');}
    return Response.json(path.endsWith('/shipping_fulfillment')?seen:order);
  };
  await assert.rejects(sync(job,call,async()=>false),Review);
  assert.equal(posts,0);
  await assert.rejects(sync(job,call,async()=>true),/disconnected/);
  const inFlight={...job,post_started_at:'2026-12-29'};
  await assert.rejects(sync(inFlight,call,async()=>true),/Waiting/);
  seen=existing;
  assert.equal((await sync(inFlight,call)).state,'sent');
  assert.equal((await sync(job,call)).state,'existing');
  assert.equal(posts,1);
});

test('a seller API rejection is bounded to its order and sanitized for staff',async()=>{
  const result=await sync(job,async(path,body)=>body
    ? Response.json({errors:[{errorId:321,message:'do not display'}]},{status:400})
    : Response.json(path.endsWith('/shipping_fulfillment')?empty:order),async()=>true);
  assert.equal(result.state,'review');
  assert.match(result.detail,/321/);
  assert.doesNotMatch(result.detail,/do not display/);
});

test('a separate package on other items is preserved and the new shipment must read back',async()=>{
  const prior={...shipment,lineItems:[second],shipmentTrackingNumber:'999999999999'};
  let posted=false;
  const result=await sync(job,async(path,body)=>{
    if(body){
      assert.ok(path.endsWith('/shipping_fulfillment/create_additional'));
      posted=true;
      return new Response(null,{status:201});
    }
    return Response.json(path.endsWith('/shipping_fulfillment')
      ? {fulfillments:posted?[prior,shipment]:[prior]} : order);
  },async()=>true);
  assert.equal(result.state,'sent');
  await assert.rejects(sync(job,async(path,body)=>body ? new Response(null,{status:201})
    : Response.json(path.endsWith('/shipping_fulfillment')?empty:order),async()=>true),/Waiting for eBay/);
});

async function trackingDatabase(t) {
  const db=new PGlite();
  t.after(()=>db.close());
  const sql=async s=>(await db.query(s)).rows;
  const id=n=>'00000000-0000-4000-a000-'+String(n).padStart(12,'0');
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema storage; create schema net; create schema cron;
    set test.actor='${id(99)}';
    create function auth.uid() returns uuid language sql as $$select current_setting('test.actor')::uuid$$;
    create table employees(user_id uuid,display_name text,email text,role text,active boolean);
    insert into employees values ('${id(99)}','Sales Staff','staff@example.org','employee',true),
      ('${id(98)}','Store Owner','owner@example.org','admin',true),
      ('${id(97)}','Former Admin','ex@example.org','admin',false);
    create function auth.email() returns text language sql as $$select 'staff@example.org'$$;
    create function public.can_manage_inventory() returns boolean language sql as $$select true$$;
    create function public.ebay_fulfillment_block(o jsonb,l jsonb) returns text language sql as $$
      select case when o->>'status' in ('blocked','cancelled') then 'blocked' end $$;
    create table storage.objects(bucket_id text,name text);
    grant usage on schema storage to authenticated;
    grant select,delete,update on storage.objects to authenticated;
    alter table storage.objects enable row level security;
    create policy existing_access on storage.objects to authenticated using(true) with check(true);
    insert into storage.objects values('ebay-labels','manual-labels/test.pdf');
    create table calls(ticket uuid);
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns void
      language sql as $$insert into public.calls values((body->>'ticket')::uuid)$$;
    create function cron.schedule(text,text,text) returns int language sql as $$select 1$$;
    create table ebay_orders(id uuid primary key,order_number text,buyer_username text, status text, label_file_path text,
      label_storage_bucket text,label_metadata jsonb,label_status text,label_uploaded_at timestamptz,label_uploaded_by uuid,updated_at timestamptz);
    create table ebay_order_lines(id uuid primary key,order_id uuid,item_number text,transaction_id text,quantity int,
      line_status text default 'pending',fulfilled_quantity int default 0);
    alter table ebay_orders add column ebay_shipment_id text;
    create table shipping_label_scan_checks(line_id text, consumed_at timestamptz, context jsonb, matched_tracking text);
    create table ebay_order_label_clear_events(id uuid primary key,order_ids uuid[],reason text,
      requested_via text,previous_order_labels jsonb,previous_label_events jsonb);
    create table ebay_order_label_events(id uuid primary key default gen_random_uuid(),
      action text check(action in ('attached','replaced','extra_label','tracking_backfilled','cleared')), order_ids uuid[],
      order_line_ids uuid[],order_numbers text[],label_storage_bucket text,label_file_path text,label_metadata jsonb,
      signed_by uuid,signed_by_email text,source text,created_at timestamptz default now(),shipment_id text);
    insert into ebay_orders(id,order_number,buyer_username,status) values
      ('${id(1)}','11-12345-12341','user','pending'),('${id(2)}','11-12345-12342','user','pending'),
      ('${id(3)}','11-12345-12343','other','pending');
    insert into ebay_order_lines(id,order_id,item_number,transaction_id,quantity) values
      ('${id(11)}','${id(1)}','55','91',2),('${id(12)}','${id(1)}','55','92',1),
      ('${id(21)}','${id(2)}','66','93',1),('${id(31)}','${id(3)}','77','94',1);
  `);
  for(const filename of ['20261003200000_manual_shipping_label_uploads.sql','20261229060500_ebay_label_tracking.sql',
    '20261229063500_remove_pending_shipping_label.sql','20261229065500_history_label_archive.sql']){
    await db.exec(await readFile(new URL('../supabase/migrations/'+filename,import.meta.url),'utf8'));
  }
  const label={path:'manual-labels/test.pdf',order_ids:[id(1),id(2)],ebay_line_ids:[id(11),id(21)],
    metadata:{carrier:'FedEx',trackingNumber:job.tracking,trackingNumbers:[job.tracking]}};
  const attach=(n,...labels)=>db.query('select attach_manual_shipping_labels($1,$2)',[id(n),JSON.stringify(labels)]);
  return {db,sql,id,label,attach};
}

test('real attachment + outbox: signed saves, replay, multiple lines, buyer boundaries, lease, retry and local holds', async t=>{
  const {db,sql,id,label,attach}=await trackingDatabase(t);
  await assert.rejects(attach(40,{...label,order_ids:[id(1),id(3)],ebay_line_ids:[id(11),id(31)]}),/single buyer/);
  await assert.rejects(attach(41,{...label,ebay_line_ids:[id(11),id(31)]}),/one eBay label/);
  await assert.rejects(attach(42,{...label,ebay_line_ids:[id(11)]}),/Review the selected/);
  await assert.rejects(attach(43,{...label,metadata:{...label.metadata,carrier:'UPS'}}),/carrier/);
  await assert.rejects(attach(44,label,label),/one eBay label/);
  await attach(45,{...label,ebay_line_ids:undefined});
  assert.deepEqual(await sql('select * from calls'),[]);
  await attach(46,label);
  await attach(46,label);
  assert.equal((await sql('select * from calls')).length,1);
  const claim=()=>sql('select * from claim_ebay_label_tracking((select ticket from calls limit 1)) order by order_number');
  const [a,b]=await claim();
  assert.deepEqual(a.items,[{lineItemId:'91',legacyItemId:'55',quantity:2}]);
  assert.deepEqual(b.line_ids,[id(21)]);
  assert.deepEqual(await claim(),[]);
  await db.exec(`update ebay_orders set status='blocked' where id='${id(2)}'`);
  const reserve=async j=>(await sql(`select reserve_ebay_label_post('${j.event_id}','${j.run_id}') ok`))[0].ok;
  assert.equal(await reserve(a),true);
  assert.equal(await reserve(a),false);
  assert.equal(await reserve(b),false);
  await db.exec(`update ebay_label_tracking_jobs set state='review',run_id=null,lease_until=null where event_id='${b.event_id}';
    select retry_ebay_label_tracking('${b.event_id}');select retry_ebay_label_tracking('${b.event_id}');`);
  assert.equal((await sql('select * from calls')).length,2);
  await db.exec('set role authenticated');
  await assert.rejects(sql('select ticket from ebay_label_tracking_jobs'),/permission denied/);
  await assert.rejects(sql("select * from claim_ebay_label_tracking(gen_random_uuid())"),/permission denied/);
  assert.equal((await sql('select event_id,state,detail,carrier from ebay_label_tracking_jobs')).length,2);
});

test('removal is scoped, atomic, reversible in the audit, and prevents late eBay writes', async t=>{
  const {db,sql,id,label,attach}=await trackingDatabase(t);
  const extra='manual-labels/extra.pdf';
  await db.exec(`insert into storage.objects values('ebay-labels','${extra}')`);
  await attach(1,label);
  await attach(2,{...label,path:extra,ebay_line_ids:undefined,metadata:{trackingNumber:'123456780003',trackingNumbers:['123456780003']}});
  const targets=async path=>(await db.query(`select o.id order_id,array[e.id] event_ids,o.label_file_path=$1 is_primary,
    case when o.label_file_path=$1 then o.label_uploaded_at::text end uploaded_at
    from ebay_orders o join ebay_order_label_events e on o.id=any(e.order_ids)
    where e.label_file_path=$1 and e.action<>'cleared' order by o.id`,[path])).rows;
  const remove=async(path,...links)=>(await db.query('select remove_pending_shipping_label($1,$2) as result',[path,JSON.stringify(links)])).rows[0].result;
  const [a,b]=await targets(label.path);
  const [ea,eb]=await targets(extra);
  const [worker]=await sql('select * from claim_ebay_label_tracking((select ticket from calls limit 1)) order by order_number');
  await assert.rejects(remove(label.path,a,{...b,event_ids:[]}),/label changed/);
  assert.equal((await targets(label.path)).length,2);
  await db.exec(`update ebay_label_tracking_jobs set state='sent',run_id=null where order_id='${id(2)}'`);
  assert.deepEqual(await remove(label.path,a),{removed:1,promoted:1,awaiting_label:0,stopped:1});
  assert.equal((await sql(`select reserve_ebay_label_post('${worker.event_id}','${worker.run_id}') ok`))[0].ok,false);
  await db.exec(`select retry_ebay_label_tracking('${worker.event_id}')`);
  assert.deepEqual((await sql('select state from ebay_label_tracking_jobs order by order_id')).map(r=>r.state),['removed','sent']);
  assert.deepEqual((await sql(`select label_file_path path from ebay_orders where id<>'${id(3)}' order by id`)).map(r=>r.path),[extra,label.path]);
  await assert.rejects(remove(label.path,a),/label changed/);
  await assert.rejects(remove(extra,ea),/label changed/);
  assert.equal((await remove(extra,eb)).promoted,0);
  assert.deepEqual(await targets(label.path),[b]);
  const [newA]=await targets(extra);
  await db.exec(`insert into shipping_label_scan_checks values('${id(11)}',now(),
    jsonb_build_object('labels',jsonb_build_array(jsonb_build_object('ref','${extra}','tracking','123456780003'))),'123456780003')`);
  await assert.rejects(remove(extra,newA),/used to close items/);
  assert.equal((await remove(label.path,b)).awaiting_label,1);
  assert.deepEqual(await sql(`select label_file_path,label_status,label_metadata from ebay_orders where id='${id(2)}'`),
    [{label_file_path:null,label_status:'awaiting_label',label_metadata:{}}]);
  assert.equal((await sql('select * from ebay_order_label_clear_events')).length,3);
  assert.equal((await sql('select * from storage.objects')).length,2);
  assert.equal((await sql(`select state from ebay_label_tracking_jobs where order_id='${id(2)}'`))[0].state,'sent');
  await db.exec('set role anon');
  await assert.rejects(remove(extra,newA),/permission denied/);
});

test('employee deletions retain immutable PDFs, record staff and time and allow admin-only recovery',async t=>{
  const {db,sql,id,label,attach}=await trackingDatabase(t);
  await attach(1,label);
  const doc=label.path;
  const targets=await sql(`select o.id order_id,array[e.id] event_ids,true is_primary,
    o.label_uploaded_at::text uploaded_at from ebay_orders o join ebay_order_label_events e
    on o.id=any(e.order_ids) order by o.id`);
  const remove=(path,...links)=>db.query('select delete_history_shipping_label($1,$2)',[path,JSON.stringify(links)]);
  const list=(q='')=>db.query('select * from deleted_shipping_labels($1,0)',[q]).then(r=>r.rows);
  const restore=async key=>(await db.query('select restore_history_shipping_label($1) kind',[key])).rows[0].kind;
  await assert.rejects(remove(doc,...targets),/not in Order History/);
  await db.exec(`update ebay_orders set status='fulfilled';update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=quantity;
    update ebay_label_tracking_jobs set state='sent',run_id=null;set role authenticated;set test.actor='${id(97)}'`);
  await assert.rejects(remove(doc,...targets),/Inventory access/);
  await assert.rejects(list(),/admins/);
  await db.exec(`set test.actor='${id(99)}'`);
  await remove(doc,targets[0]);
  await assert.rejects(list(),/admins/);
  await assert.rejects(sql('select * from ebay_label_archive'),/permission denied/);
  await assert.rejects(sql('delete from ebay_label_archive'),/permission denied/);
  assert.deepEqual(await sql('delete from storage.objects returning name'),[]);
  assert.deepEqual(await sql("update storage.objects set name='changed.pdf' returning name"),[]);
  await db.exec('reset role');
  const [a]=await sql('select * from ebay_label_archive');
  assert.equal(a.deleted_by,id(99));assert.equal(a.deleted_by_name,'Sales Staff');assert.ok(a.deleted_at);
  assert.equal(a.order_id,id(1));
  assert.deepEqual((await sql('select label_file_path from ebay_orders order by id')).map(o=>o.label_file_path),[null,doc,null]);
  await db.exec('set role authenticated');
  await assert.rejects(restore(a.id),/admins/);
  await db.exec(`set test.actor='${id(98)}'`);
  const [deleted]=await list('STAFF');
  assert.equal(deleted.id,a.id);assert.equal(deleted.tracking,job.tracking);
  assert.equal((await list(deleted.order_number)).length,1);
  assert.equal((await list('unrelated')).length,0);
  assert.deepEqual(await sql('delete from storage.objects returning name'),[]);
  assert.equal(await restore(a.id),'attached');
  assert.equal(await restore(a.id),'attached');
  assert.equal((await list()).length,0);
  const [log]=await sql("select * from deleted_shipping_labels('',0,true)");
  assert.equal(log.deleted_by_name,'Sales Staff');assert.equal(log.restored_by_name,'Store Owner');assert.ok(log.restored_at);
  assert.deepEqual(await sql('delete from storage.objects returning name'),[]);
  await db.exec('reset role');
  assert.equal((await sql('select restored_by from ebay_label_archive'))[0].restored_by,id(98));
  assert.equal((await sql("select * from ebay_order_label_events where source='label-restore'")).length,1);
  assert.equal((await sql("select * from ebay_label_tracking_jobs where state='sent'")).length,2);
  assert.equal((await sql("select * from ebay_orders where status='fulfilled' and label_file_path is not null")).length,2);
  assert.equal((await sql("select * from ebay_order_lines where line_status='fulfilled'")).length,4);
  await remove(doc,targets[1]);
  const [second]=await list();
  await db.exec(`update ebay_orders set status='cancelled' where id='${id(2)}'`);
  assert.equal(await restore(second.id),'restored_proof');
  assert.equal((await sql(`select label_file_path from ebay_orders where id='${id(2)}'`))[0].label_file_path,null);
});

test('restoring an old label preserves a newer primary and never queues tracking',async t=>{
  const {db,sql,id,label,attach}=await trackingDatabase(t);
  const first={...label,order_ids:[id(1)],ebay_line_ids:undefined};
  await attach(1,first);
  await db.exec(`insert into storage.objects values('ebay-labels','manual-labels/second.pdf')`);
  await attach(2,{...first,path:'manual-labels/second.pdf'});
  await db.exec(`update ebay_orders set status='fulfilled'`);
  const [link]=await sql(`select o.id order_id,array[e.id] event_ids,true is_primary,o.label_uploaded_at::text uploaded_at
    from ebay_orders o join ebay_order_label_events e on o.id=any(e.order_ids) and o.label_file_path=e.label_file_path`);
  await db.query('select delete_history_shipping_label($1,$2)',[label.path,JSON.stringify([link])]);
  await db.exec(`set test.actor='${id(98)}'`);
  assert.equal((await sql('select restore_history_shipping_label(id) kind from ebay_label_archive'))[0].kind,'extra_label');
  assert.equal((await sql(`select label_file_path from ebay_orders where id='${id(1)}'`))[0].label_file_path,'manual-labels/second.pdf');
  assert.equal((await sql('select * from ebay_label_tracking_jobs')).length,0);
});
