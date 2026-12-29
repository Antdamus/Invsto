import assert from 'node:assert/strict';
import {test,before,after,beforeEach} from 'node:test';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {trackingEvent,providerError} from '../supabase/functions/shipment-watch/model.mjs';
const worker='00000000-0000-4000-8000-000000000001',phone='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003';
const oid='10000000-0000-4000-8000-000000000001',lid='20000000-0000-4000-8000-000000000001',track='9400100000001234567890';
let db,backfilledDeadline;
before(async()=>{
 db=new PGlite();
 // Reuse the scan-gate's small schema fixture so the real checkout guard runs here too.
 const source=await readFile(new URL('./shipping-label-scan-database.test.mjs',import.meta.url),'utf8');
 const fixture=source.match(/await db\.exec\(`([\s\S]*?)`\);/)[1].replaceAll('${worker}',worker).replaceAll('${phone}',phone).replaceAll('${other}',other);
 await db.exec(fixture);
 await db.exec(`create role service_role;create table employees(user_id uuid,role text,active boolean);
 insert into employees values('${worker}','worker',true),('${other}','admin',true);
 create table task_notifications(id uuid default gen_random_uuid(),recipient_user_id uuid,source text check(source in('order','team','return')),task_id uuid,notification_type text check(notification_type in('task_assigned','customer_issue_sync')),title text,body text,priority text,metadata jsonb,read_at timestamptz,created_at timestamptz default now());
 alter table task_notifications add column actor_email text;
 create table ebay_return_tasks(id uuid,return_case_id uuid);
 create table ebay_return_cases(id uuid,issue_kind text,source_lane text);
 create function customer_issue_is_employee_task(jsonb) returns boolean language sql as $$select true$$;`);
 const inboxSource=await readFile(new URL('../supabase/migrations/20261010220000_catalogue_requests.sql',import.meta.url),'utf8');
 await db.exec(inboxSource.slice(inboxSource.indexOf('create or replace function public.notification_inbox'),inboxSource.indexOf("notify pgrst,'reload schema'")));
 await db.exec(await readFile(new URL('../supabase/migrations/20261127160000_shipping_label_scan_gate.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261128010000_shipment_watch.sql',import.meta.url),'utf8'));
 await db.exec(`create schema vault;create table vault.decrypted_secrets(id uuid primary key default gen_random_uuid(),decrypted_secret text);
 create function vault.create_secret(text,text,text) returns uuid language plpgsql as $$declare sid uuid;begin insert into vault.decrypted_secrets(decrypted_secret) values($1) returning id into sid;return sid;end$$;
 create function vault.update_secret(uuid,text) returns void language sql as $$update vault.decrypted_secrets set decrypted_secret=$2 where id=$1$$;
 create schema net;create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$select 1::bigint$$;
 create schema cron;create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261128011000_shipment_watch_service.sql',import.meta.url),'utf8'));
 await db.exec(`alter table ebay_orders add column tracking_number text,add column sale_date timestamptz,add column shipped_on_date timestamptz,add column label_uploaded_at timestamptz;
 create table ebay_report_watch(order_number text primary key,delivery jsonb);
 alter table tiktok_orders add column shipped_time text,add column created_time text,add column reopened_at timestamptz,add column marketplace_status text;
 alter table whatnot_orders add column purchased_at timestamptz,add column cancelled_at timestamptz;
 alter table whatnot_order_lines add column completed_at timestamptz,add column carrier text;`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261128020000_shipment_watch_history.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261128030000_shipment_watch_ebay_recovery.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261128040000_shipment_watch_ebay_verification.sql',import.meta.url),'utf8'));
 await db.exec(`alter table ebay_orders add column ship_by_date timestamptz;
 insert into ebay_orders(id,order_number,ship_by_date) values('${oid}','11-11111-11111','2026-10-05T23:59:59Z');
 insert into shipment_watch_packages(id,tracking_number,carrier,packed_at,due_at,source,accepted_at,delivered_at,stopped_at,stop_reason)
 values('${oid}','${track}','usps','2026-10-08T00:00Z','2026-10-10T00:00Z','historical','2026-10-09T00:00Z','2026-10-12T00:00Z','2026-10-13T00:00Z','Original evidence retained');
 insert into shipment_watch_items(package_id,line_id,platform,order_id,order_number,quantity,closed_at) values('${oid}','legacy','ebay','${oid}','11-11111-11111',1,'2026-10-08');`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261128050000_shipment_watch_ebay_deadlines.sql',import.meta.url),'utf8'));
 backfilledDeadline=(await db.query('select to_jsonb(p) as value from shipment_watch_packages p')).rows[0].value;
 await db.exec(await readFile(new URL('../supabase/migrations/20261128060000_shipment_watch_movement.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261202010000_shipment_alert_accuracy.sql',import.meta.url),'utf8'));
 const financeIndex=await readFile(new URL('../supabase/migrations/20261128070000_shipment_watch_financials.sql',import.meta.url),'utf8');
 await db.exec(financeIndex.slice(0,financeIndex.indexOf('create function public.shipment_watch_page')));
 await db.exec(await readFile(new URL('../supabase/migrations/20261204010000_shipment_tracking_identity.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261228184000_shipment_carrier_eta.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261229024500_shipment_scan_log.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261229025000_shipment_daily_scans.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261229030000_shipment_delivery_scan_history.sql',import.meta.url),'utf8'));
});
after(()=>db?.close());
beforeEach(async()=>{
 await db.exec(`reset role;set test.staff='yes';set test.actor='${worker}';truncate shipment_watch_history_gaps,shipment_watch_history_runs,ebay_report_watch,shipment_watch_events,shipment_watch_items,shipment_watch_packages,task_notifications,shipping_label_scan_checks,shipping_label_scan_attempts,shipping_label_scan_sessions,shipping_label_scan_index,ebay_order_lines,ebay_orders,tiktok_order_lines,tiktok_orders,whatnot_order_lines,whatnot_orders cascade;
 update shipment_watch_settings set enabled=false,secret_id=null,monthly_limit=1000,business_days=1,dispatch_token=null,claimed=false,lease_until=null;
 insert into ebay_orders(id,order_number,buyer_username,buyer_name,label_file_path,label_metadata,raw_payload) values('${oid}','11-11111-11111','sample-buyer','Sample Customer','label.pdf','{"trackingNumber":"${track}"}','{}');
 insert into ebay_order_lines(id,order_id,item_title) values('${lid}','${oid}','Sample ring');`);
});
const val=async(sql,args=[])=>(await db.query(sql,args)).rows[0].value;
const pack=async()=>{
 const sid=await val("select begin_shipping_label_scan('ebay',array[$1]) value",[lid]);
 await db.query('select verify_shipping_label_scan($1,$2)',[sid,track]);
 await db.exec(`update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1 where id='${lid}'`);
 return await val('select id value from shipment_watch_packages limit 1');
};
const apply=(id,event)=>db.query('select shipment_watch_apply($1,$2)',[id,{tracking_number:track,carrier:'usps',status:'PRE_TRANSIT',status_at:new Date().toISOString(),movement_checked:true,movement_check_source:'carrier_poll',last_movement_at:event.accepted_at||null,...event}]);

test('carrier scan log captures intermediate stops once, survives replay and excludes label and scheduling events',async()=>{
 const id=await pack();
 await db.exec("update shipment_watch_packages set registration_attempt_at=now()");
 const at=n=>new Date(Date.now()-n*60000).toISOString();
 const expected={carrier:'usps',tracking_number:track};
 const event=(n,code,status='TRANSIT')=>({status,status_date:at(n),substatus:{code}});
 const history=[event(50,'label_created','PRE_TRANSIT'),event(45,'package_accepted'),event(40,'package_arrived'),
   event(20,'delivery_rescheduled'),event(10,'package_departed')];
 const data=trackingEvent({...expected,tracking_status:history.at(-1),tracking_history:history},expected,{source:'poll'});
 assert.deepEqual(data.scans.map(s=>s.kind),['package_accepted','package_arrived','package_departed']);
 await apply(id,data);
 await apply(id,data);
 assert.equal(await val("select next_check_at between now()+interval '14 minutes' and now()+interval '15 minutes' value from shipment_watch_packages"),true);
 const notice=trackingEvent({...expected,tracking_status:history[3]},expected);
 assert.equal(notice.accepted_at,null);
 assert.deepEqual(notice.scans,[]);
 const late=event(30,'package_processed');
 await apply(id,trackingEvent({...expected,tracking_status:late},expected));
 assert.equal(await val('select count(*)::int value from shipment_carrier_scans'),4);
 assert.equal(await val('select status_at=$1 value from shipment_watch_packages',[history.at(-1).status_date]),true);
 await assert.rejects(apply(id,{...data,carrier:'ups'}),/identity/);
 await apply(id,{...data,scans:[{kind:'transit',at:at(-30)},{kind:'transit',at:at(60*24*34)},{kind:'label_created',at:at(15)}]});
 assert.equal(await val('select count(*)::int value from shipment_carrier_scans'),4);
 await assert.rejects(db.exec('select shipment_carrier_day()'),/Active admin/);
 await db.exec(`set test.actor='${other}';set role authenticated`);
 await assert.rejects(db.exec('select * from shipment_carrier_scans'),/denied/);
 await assert.rejects(db.exec("select shipment_carrier_day('bad')"),/Unknown marketplace/);
 await assert.rejects(db.exec("select shipment_carrier_day('all','2099-01-01')"),/earlier date/);
 assert.deepEqual((await val("select shipment_carrier_day('tiktok') value")).packages,[]);
 const day=await val('select shipment_carrier_day() value');
 assert.equal(day.active,1);
 const prior=await val("select shipment_carrier_day('ebay',$1::date-1) value",[day.today]);
 const all=[...day.packages,...prior.packages];
 assert.equal(all.flatMap(p=>p.scans).length,4);
 assert.equal(all[0].orders[0].order_id,oid);
 assert.equal(Date.parse(all[0].first_scan),Date.parse(history[1].status_date));
});

test('history-only checks fill a recent delivery once without changing its status or timing',async()=>{
 const id=await pack();
 const when=new Date(Date.now()-80000).toISOString(), arrived=new Date(Date.now()-360000).toISOString();
 const jobs=()=>val('select shipment_delivery_history_jobs(1) value');
 await apply(id,{status:'DELIVERED',delivered_at:when,status_at:when,accepted_at:arrived});
 assert.deepEqual(await jobs(),[]);
 await db.exec("update shipment_watch_settings set enabled=true,secret_id=gen_random_uuid()");
 assert.deepEqual(await jobs(),[],'never register a delivery');
 await db.exec("update shipment_watch_packages set registered_at=now(),registration_attempt_at=now()");
 assert.deepEqual(await val('select shipment_delivery_history_jobs(0) value'),[]);
 assert.equal((await jobs())[0].mode,'delivery_history');
 assert.deepEqual(await jobs(),[]);
 const snapshot=()=>val('select to_jsonb(p) value from shipment_watch_packages p');
 const before=await snapshot();
 const event={status:'RETURNED',movement_check_source:'delivery_history',delivered_at:when,
   scans:[{at:arrived,kind:'package_arrived'},{at:when,kind:'delivered'}]};
 await apply(id,{...event,carrier:'fedex'});
 await apply(id,{...event,delivered_at:arrived});
 assert.equal(await val('select count(*)::int value from shipment_carrier_scans'),0);
 await apply(id,event);
 assert.deepEqual(await snapshot(),before);
 assert.equal(await val('select count(*)::int value from shipment_carrier_scans'),2);
 await db.exec("update shipment_watch_packages set delivery_history_attempt_at=now()-interval '2 hours'");
 assert.deepEqual(await jobs(),[]);
 await db.exec('set role authenticated');
 await assert.rejects(jobs(),/denied/);
});

test('carrier days use Eastern midnight, include older deliveries and exclude staff-only and stopped packages',async()=>{
 const id=await pack();
 await db.exec(`set test.actor='${other}'`);
 const read=day=>val("select shipment_carrier_day('all',$1) value",[day]);
 assert.equal((await read('2024-03-10')).packages.length,0);
 await db.exec(`update shipment_watch_packages set accepted_at='2024-03-10T04:59:59Z',
   last_movement_at='2024-03-10T05:00Z',delivered_at='2024-03-11T04:00Z' where id='${id}'`);
 assert.deepEqual((await read('2024-03-09')).packages[0].scans.map(s=>s.kind),['first']);
 assert.deepEqual((await read('2024-03-10')).packages[0].scans.map(s=>s.kind),['transit']);
 assert.deepEqual((await read('2024-03-11')).packages[0].scans.map(s=>s.kind),['delivered']);
 await db.exec("update shipment_watch_packages set stopped_at=now()");
 assert.equal((await read('2024-03-11')).packages.length,0);
});

test('carrier ETA changes without a scan, rejects replay, and can be withdrawn independently of movement',async()=>{
 const id=await pack();
 const at=new Date(Date.now()-120000).toISOString();
 const expected={carrier:'usps',tracking_number:track};
 const event=(eta,source='poll',time=at)=>trackingEvent({...expected,eta,original_eta:'2027-01-31T00:00:00Z',
   tracking_status:{status:'TRANSIT',status_date:time}},expected,{source});
 const read=()=>val("select to_char(estimated_delivery_date,'YYYY-MM-DD') value from shipment_watch_packages where id=$1",[id]);
 assert.equal(event('2027-01-04T02:00:00Z').estimated_delivery_date,'2027-01-03');
 for(const value of ['2027-02-30','bad','2027-01-01T00:00',null,undefined])assert.equal(event(value).estimated_delivery_date,null);
 await apply(id,event('2027-01-03T00:00:00.000Z','webhook'));
 assert.equal(await read(),'2027-01-03');
 await apply(id,event('2027-01-04'));
 await apply(id,event('2027-01-03','webhook'));
 await apply(id,event('2027-01-02','poll',new Date(Date.parse(at)-1).toISOString()));
 assert.equal(await read(),'2027-01-04');
 assert.equal(await val('select eta_checked_at is not null and last_movement_at=$2 and delivered_at is null value from shipment_watch_packages where id=$1',[id,at]),true);
 await apply(id,event(null));
 assert.equal(await read(),null);
 await apply(id,event('2027-01-05','webhook',new Date(Date.now()-60000).toISOString()));
 assert.equal(await read(),'2027-01-05');
});

const fedexCode='385923086877',fedexBarcode='1289408270170008534000385923086877';

// Combine the real scan, packing, worker, permissions and reporting migrations.
// Production uses UUIDs and does not create packing evidence for saved labels.
test('saved labels use one capped job, promote on physical close, and keep returns and delivered labels separate',async()=>{
 await db.exec('begin');
 try {
 const migration=async name=>db.exec(await readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8'));
 await db.exec(`
 alter table ebay_orders add status text default 'pending',add label_status text default 'label_uploaded',add updated_at timestamptz default now();
 alter table ebay_order_lines add raw_payload jsonb default '{}';
 alter table ebay_report_watch add active boolean,add state_at timestamptz, add seller_shipping_status text,add seller_shipping_checked_at timestamptz,add seller_tracking_number text,add browser_checked timestamptz;
 alter table ebay_return_cases add order_id uuid,add order_number text,add status text,add ebay_status text,
   add updated_at timestamptz,add ebay_return_id text,add provider_action_required boolean,add ebay_due_at timestamptz;
 create table ebay_account_holds(singleton boolean, entries jsonb);
 create table weekly_ebay_payment_observations(order_number text,checked_at timestamptz,funds text);
 create table weekly_ebay_sale_updates(order_number text,modified_at timestamptz,changes jsonb);
 create table ebay_finance_jobs(job_key text,last_checked_at timestamptz,state text,updated_at timestamptz);
 create table ebay_issue_sync_lanes(lane text,last_success_at timestamptz);
 insert into ebay_issue_sync_lanes select lane,now() from unnest(array['inquiry','case','return','payment_dispute']) lane;
 create function ebay_sale_watch_state(text,jsonb) returns boolean language sql as $$select true$$;
 alter table tiktok_orders add updated_at timestamptz,add cancel_return text,add stage text,add ship_by_date date;
 create table tiktok_order_cancellations(order_id uuid,pending boolean);
 create table tiktok_inventory_attachments(line_id uuid,quantity int,consumed_quantity int);
 alter table whatnot_orders add source_updated_at timestamptz,add status text;
 alter table whatnot_order_lines add ship_by_date date;
 create function whatnot_line_scope(whatnot_order_lines,whatnot_orders) returns text language sql as $$select ($1).work_state$$;
 create table weekly_sales_refunds(market text,order_number text,state text,item_amount numeric,currency text,source_updated_at timestamptz);
 create table weekly_sales_settlements(market text,order_number text,currency text,checked_at timestamptz);
 create table weekly_sales_feed(market text,state text,through_at timestamptz);
 insert into weekly_sales_feed values('whatnot','ready',now()),('tiktok','ready',now());
 create table pending_order_work_blockers(id uuid,reason text,created_at timestamptz,released_at timestamptz);
 create table pending_order_work_blocker_lines(blocker_id uuid,order_line_id uuid);
 create table ebay_order_revert_events(order_line_ids uuid[],notes text,created_at timestamptz);
 update ebay_orders set label_uploaded_at=now()-interval '2 hours',ship_by_date=now()+interval '1 day';
 insert into ebay_orders(id,order_number,buyer_username,label_file_path,label_metadata,label_uploaded_at)
 values('${phone}','11-22222-33333','sample-buyer','label.pdf','{"trackingNumber":"${track}"}',now()-interval '2 hours');
 insert into ebay_order_lines(id,order_id,item_title) values('${other}','${phone}','Shared item');
 insert into pending_order_work_blockers values('${oid}','Watch missing',now(),null);
 insert into pending_order_work_blocker_lines values('${oid}','${lid}');
 insert into ebay_order_revert_events values(array['${other}']::uuid[],'Send certificate',now());
 insert into whatnot_orders(id,buyer_id,username,purchased_at,status) values('wn1','b','buyer',now()-interval '100 days','completed');
 insert into whatnot_order_lines(id,order_id,shipment_id,tracking_number,shipment_status,work_state)
 values('wnl','wn1','ship','9400100000001234567892','delivered','pending');
 `);
 for (const name of ['20261223230000_shipment_funds_scan_queue','20261224003000_shipment_funds_worklist',
   '20261224010500_shipment_funds_check_result','20261224015000_shipment_order_issues',
   '20261224190000_shipment_saved_labels','20261224190100_shipment_scan_evidence',
   '20261224191500_shipment_shared_label_links']) await migration(name);
 const jobs=()=>val('select shipment_watch_jobs() value');
 assert.deepEqual(await jobs(),[]);
 await db.exec(`set test.actor='${other}';update shipment_watch_settings set enabled=true,secret_id=gen_random_uuid(),monthly_limit=1;`);
 const first=await jobs();assert.equal(first.length,1);
 const id=first[0].id;
 assert.equal(first[0].tracking_number,track);assert.equal(first[0].mode,'register');
 assert.deepEqual(await jobs(),[]);
 assert.equal(await val('select count(*)::int value from shipment_watch_items where closed_at is null and quantity=0 and session_id is null and label_only'),3);
 assert.equal(await val('select count(*)::int value from shipping_label_scan_checks'),0);
 const work=()=>val("select shipment_funds_worklist('all') value");
 const before=await work();
 assert.equal(before.packing.length,2);assert.equal(before.queue.length,1);assert.equal(before.queue[0].platform,'whatnot');
 assert.equal(before.packages.find(p=>p.id===id).label_orders.length,2);
 await apply(id,{status:'TRANSIT',accepted_at:new Date(Date.now()-120000).toISOString(),status_at:new Date(Date.now()-60000).toISOString()});
 const after=await work();assert.equal(after.packing.length,0);assert.equal(after.queue.length,3);
 assert.ok(after.queue.every(x=>x.is_open));
 assert.match(after.queue.find(x=>x.order_id===oid).packing_note,/Watch missing/);
 assert.match(after.queue.find(x=>x.order_id===phone).packing_note,/Send certificate/);
 assert.equal(await val("select line_status value from ebay_order_lines where id=$1",[lid]),'pending');
 await db.exec(`set test.actor='${worker}'`);await pack();
 assert.equal(await val('select count(*)::int value from shipment_watch_packages where tracking_number=$1',[track]),1);
 assert.equal(await val("select count(*)::int value from shipment_watch_items where package_id=$1 and not label_only and closed_at is not null",[id]),1);
 assert.equal(await val("select source value from shipment_watch_packages where id=$1 and accepted_at is not null and registration_attempt_at is not null",[id]),'verified_close');
 // A combined label packed before tracking began has only its closed order.
 // A common tracking number alone must never associate a second order.
 await db.exec(`delete from shipment_watch_items where package_id='${id}' and label_only;
   update shipment_watch_items set label_refs='["different.pdf"]' where package_id='${id}'`);
 assert.deepEqual(await jobs(),[]);
 assert.equal(await val('select count(*)::int value from shipment_watch_items where package_id=$1',[id]),1);
 await db.exec(`update shipment_watch_items set label_refs=(select jsonb_agg(distinct label_ref)
   from shipping_label_scan_index where tracking='${track}' and order_number='11-22222-33333') where package_id='${id}'`);
 assert.deepEqual(await jobs(),[]);
 assert.deepEqual(await jobs(),[]);
 assert.equal(await val('select count(*)::int value from shipment_watch_items where package_id=$1 and label_only and quantity=0 and closed_at is null',[id]),1);
 assert.equal(await val('select count(*)::int value from shipment_watch_packages where tracking_number=$1',[track]),1);
 const mixed=await val("select shipment_watch_index('active') value");
 assert.deepEqual(mixed.packages.find(p=>p.id===id).orders.sort(),['ebay:'+oid,'ebay:'+phone].sort());
 assert.deepEqual(mixed.packages.find(p=>p.id===id).label_orders,['ebay:'+phone]);
 await db.exec(`set test.actor='${other}';update shipment_watch_packages set carrier_status='RETURNED' where id='${id}'`);
 const flags=()=>val("select shipment_funds_followup($1) value",[[{platform:'ebay',order_id:oid},{platform:'ebay',order_id:phone}]]);
 assert.ok((await flags()).every(x=>x.exclusions.includes('Carrier return to sender')));
 assert.equal((await val("select shipment_watch_index('active') value")).packages.length,0);
 assert.deepEqual((await val("select shipment_watch_index('order_review') value")).review_keys.sort(),['ebay:'+oid,'ebay:'+phone].sort());
 await db.exec(`update shipment_watch_packages set stopped_at=now() where id='${id}'`);
 assert.ok((await flags()).every(x=>!x.exclusions.length));
 await jobs();assert.equal(await val("select count(*)::int value from shipment_watch_packages where tracking_number=$1",[track]),1);
 await db.exec(`update ebay_orders set label_metadata='{"trackingNumber":"9400100000001234567896"}' where id='${phone}'`);
 assert.deepEqual(await jobs(),[]);
 assert.match(await val("select last_error value from shipment_watch_packages where tracking_number='9400100000001234567896'"),/Monthly tracking limit/);
 await db.exec(`update ebay_orders set label_metadata='{"trackingNumber":"9400100000001234567897"}' where id='${phone}'`);
 await jobs();
 assert.equal(await val("select stopped_at is not null value from shipment_watch_packages where tracking_number='9400100000001234567896'"),true);
 assert.equal(await val("select count(*)::int value from shipment_watch_items where platform='ebay' and label_only and order_id=$1 and package_id in(select id from shipment_watch_packages where stopped_at is null)",[phone]),1);
 await db.exec('set role authenticated');
 assert.equal(await val("select has_function_privilege('sync_shipment_saved_labels()', 'EXECUTE') value"),false);
 assert.equal(await val("select has_function_privilege('shipment_open_order_note(text,text)', 'EXECUTE') value"),false);
 } finally {await db.exec('rollback');}
});
const fedexProof=()=>({checkedAt:new Date().toISOString(),results:[{orderNumber:'11-11111-11111',orderFulfillmentStatus:'FULFILLED',lineItems:[{lineItemId:'line-1',quantity:1}],fulfillments:[{shippingCarrierCode:'FedEx',shipmentTrackingNumber:fedexCode,lineItems:[{lineItemId:'line-1'}]}]}]});
async function packFedex(){
 await db.query('update ebay_orders set label_metadata=$1 where id=$2',[{trackingNumber:fedexBarcode},oid]);
 const sid=await val("select begin_shipping_label_scan('ebay',array[$1]) value",[lid]);
 await db.query('select verify_shipping_label_scan($1,$2)',[sid,fedexBarcode]);
 await db.exec(`update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1 where id='${lid}'`);
 return val('select id value from shipment_watch_packages limit 1');
}
test('corroborated FedEx barcode correction preserves packing evidence and does not fabricate scans',async()=>{
 const id=await packFedex();assert.equal(await val('select shipment_watch_reconcile_fedex($1,$2) value',[id,fedexProof()]),true);
 const p=(await db.query('select * from shipment_watch_packages')).rows[0];
 assert.equal(p.tracking_number,fedexCode);assert.equal(p.scanned_tracking_number,fedexBarcode);assert.equal(p.carrier,'fedex');
 assert.equal(p.accepted_at,null);assert.equal(p.delivered_at,null);assert.equal(p.registration_attempt_at,null);
 assert.equal(await val('select matched_tracking value from shipping_label_scan_checks limit 1'),fedexBarcode);
 assert.equal(await val('select count(*)::int value from shipment_watch_identity_evidence'),1);
 assert.equal(await val('select shipment_watch_reconcile_fedex($1,$2) value',[id,fedexProof()]),false);
 const index=await val('select shipment_watch_index() value');assert.equal(index.packages[0].carrier,'fedex');assert.equal(index.packages[0].tracking_number,fedexCode);
 const second='20000000-0000-4000-8000-000000000002';
 await db.exec(`insert into ebay_order_lines(id,order_id,item_title) values('${second}','${oid}','Second ring')`);
 const sid=await val("select begin_shipping_label_scan('ebay',array[$1]) value",[second]);await db.query('select verify_shipping_label_scan($1,$2)',[sid,fedexBarcode]);
 await db.exec(`update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1 where id='${second}'`);
 assert.equal(await val('select count(*)::int value from shipment_watch_packages'),1);assert.equal(await val('select count(*)::int value from shipment_watch_items'),2);
});
test('FedEx identity correction rejects incomplete, conflicting, stale and unrelated evidence',async()=>{
 const id=await packFedex();
 for(const change of [p=>p.results=[],p=>p.checkedAt='2000-01-01',p=>p.results[0].fulfillments[0].shipmentTrackingNumber='111111111111',p=>p.results[0].fulfillments[0].shippingCarrierCode='USPS',p=>p.results[0].lineItems.push({lineItemId:'uncovered',quantity:1})]){
  const proof=fedexProof();change(proof);await assert.rejects(db.query('select shipment_watch_reconcile_fedex($1,$2)',[id,proof]));
 }
 assert.equal(await val('select tracking_number value from shipment_watch_packages'),fedexBarcode);
 await db.exec('set role authenticated');await assert.rejects(db.query('select shipment_watch_reconcile_fedex($1,$2)',[id,fedexProof()]),/permission/);
});
test('FedEx correction leaves registered trackers and duplicate package identities for review',async()=>{
 const id=await packFedex();
 await db.query("insert into shipment_watch_packages(tracking_number,carrier,packed_at,due_at) values($1,'fedex',now(),now())",[fedexCode]);
 await assert.rejects(db.query('select shipment_watch_reconcile_fedex($1,$2)',[id,fedexProof()]),/Another package/);
 await db.query('update shipment_watch_packages set registration_attempt_at=now() where id=$1',[id]);
 assert.equal(await val('select shipment_watch_reconcile_fedex($1,$2) value',[id,fedexProof()]),false);
});

test('normal closure atomically adds the exact scanned package and excludes unrelated labels',async()=>{
 const id=await pack();assert.ok(id);
 const data=await val('select shipment_watch_list() value');assert.equal(data.total,1);
 assert.equal(data.packages[0].items[0].order_number,'11-11111-11111');
 assert.equal(data.packages[0].tracking_number,track);assert.equal(data.packages[0].state,'unverified');assert.equal(data.settings.connected,false);
 assert.equal(data.packages[0].items[0].quantity,1);
 assert.equal(JSON.stringify(data).includes('destination'),false);
});
test('failed closure does not register a package and raw API closure is not guessed as verified packing',async()=>{
 await assert.rejects(db.exec(`update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1 where id='${lid}'`),/Scan and match/);
 await db.exec(`set test.actor='';update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1 where id='${lid}'`);
 assert.equal(await val('select count(*)::int value from shipment_watch_packages'),0);
});
test('shared label deduplicates separate closed lines without losing item links',async()=>{
 await pack();const second='20000000-0000-4000-8000-000000000002';
 await db.exec(`insert into ebay_order_lines(id,order_id,item_title) values('${second}','${oid}','Second ring')`);
 const sid=await val("select begin_shipping_label_scan('ebay',array[$1]) value",[second]);await db.query('select verify_shipping_label_scan($1,$2)',[sid,track]);
 await db.exec(`update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1 where id='${second}'`);
 assert.equal(await val('select count(*)::int value from shipment_watch_packages'),1);assert.equal(await val('select count(*)::int value from shipment_watch_items'),2);
});
test('deadline is the next business evening and handles daylight-saving weekends',async()=>{
 assert.equal(await val("select shipment_watch_due('2026-11-27 21:00Z',1)='2026-12-01 01:00:00Z'::timestamptz value"),true);
 assert.equal(await val("select shipment_watch_due('2026-03-06 21:00Z',1)='2026-03-10 00:00:00Z'::timestamptz value"),true);
});

test('migration backfills old packages without altering carrier or stopped evidence',()=>{
 assert.equal(new Date(backfilledDeadline.due_at).toISOString(),'2026-10-05T23:59:59.000Z');
 assert.equal(backfilledDeadline.due_source,'ebay');
 assert.equal(new Date(backfilledDeadline.fallback_due_at).toISOString(),'2026-10-10T00:00:00.000Z');
 assert.equal(new Date(backfilledDeadline.delivered_at).toISOString(),'2026-10-12T00:00:00.000Z');
 assert.equal(new Date(backfilledDeadline.accepted_at).toISOString(),'2026-10-09T00:00:00.000Z');
 assert.equal(backfilledDeadline.stop_reason,'Original evidence retained');
 assert.equal(new Date(backfilledDeadline.stopped_at).toISOString(),'2026-10-13T00:00:00.000Z');
});

test('late verified closure keeps the exact eBay deadline rather than giving a new business day',async()=>{
 await db.exec("update ebay_orders set ship_by_date=now()-interval '2 days'");
 const id=await pack();
 assert.equal(await val('select p.due_at=o.ship_by_date and p.fallback_due_at>p.due_at and p.due_source=\'ebay\' value from shipment_watch_packages p cross join ebay_orders o'),true);
 await apply(id,{});assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'overdue');
 assert.equal(await val('select accepted_at value from shipment_watch_packages'),null);
});

test('shared package uses earliest linked eBay deadline and recalculates after link removal',async()=>{
 await db.exec("update ebay_orders set ship_by_date='2026-11-30T23:59:59Z'");await pack();
 const oid2='10000000-0000-4000-8000-000000000002';
 await db.exec(`insert into ebay_orders(id,order_number,ship_by_date) values('${oid2}','22-22222-22222','2026-11-26T12:34:56Z'),('10000000-0000-4000-8000-000000000003','33-33333-33333','2026-10-01');
 insert into shipment_watch_items(package_id,line_id,platform,order_id,quantity,closed_at) select id,'second-order','ebay','${oid2}',1,now() from shipment_watch_packages;`);
 assert.equal(await val("select due_at='2026-11-26T12:34:56Z'::timestamptz value from shipment_watch_packages"),true);
 await db.exec("delete from shipment_watch_items where line_id='second-order'");
 assert.equal(await val("select due_at='2026-11-30T23:59:59Z'::timestamptz value from shipment_watch_packages"),true);
});

test('platform sync updates deadlines, clears premature alerts and reopens them when due again',async()=>{
 const id=await pack();await db.exec("update ebay_orders set ship_by_date=now()-interval '1 hour'");await apply(id,{});await db.exec('select shipment_watch_alerts()');
 assert.equal(await val("select count(*)::int value from task_notifications where read_at is null and body like '%eBay ship-by%'"),2);
 await db.exec("update ebay_orders set ship_by_date=now()+interval '2 days';select shipment_watch_alerts()");
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'awaiting');
 assert.equal(await val("select count(*)::int value from task_notifications where read_at is null"),0);
 assert.equal(await val("select count(*)::int value from task_notifications where metadata->>'resolved'='true'"),2);
 await db.exec("update ebay_orders set ship_by_date=now()-interval '1 minute';select shipment_watch_alerts();select shipment_watch_alerts()");
 assert.equal(await val('select count(*)::int value from task_notifications'),2);
 assert.equal(await val('select count(*)::int value from task_notifications where read_at is null'),2);
});

test('missing platform dates retain the original fallback policy and do not borrow unrelated orders',async()=>{
 await pack();const original=await val('select fallback_due_at::text value from shipment_watch_packages');
 assert.equal(await val('select due_source value from shipment_watch_packages'),'calculated');
 await db.exec("update shipment_watch_settings set business_days=5;update ebay_orders set ship_by_date='2026-12-01T12:00:00Z'");
 assert.equal(await val('select due_source value from shipment_watch_packages'),'ebay');
 await db.exec('update ebay_orders set ship_by_date=null');
 assert.equal(await val('select due_at::text value from shipment_watch_packages'),original);
 assert.equal(await val('select due_source value from shipment_watch_packages'),'calculated');
 await db.exec('set role authenticated');
 await assert.rejects(db.exec(`select shipment_watch_refresh_deadline('${oid}')`),/permission denied/);
});

test('historical import uses the platform deadline even if shipment was recorded later',async()=>{
 await db.exec(`set test.actor='';update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1,fulfilled_at='2026-11-09' where id='${lid}';
 update ebay_orders set shipped_on_date='2026-11-09',ship_by_date='2026-11-05T17:45:12Z' where id='${oid}'`);
 await importHistory();await importHistory();
 assert.equal(await val("select due_at='2026-11-05T17:45:12Z'::timestamptz and due_source='ebay' value from shipment_watch_packages"),true);
 assert.equal(await val('select count(*)::int value from shipment_watch_items'),1);
 assert.equal(await val('select count(*)::int value from shipping_label_scan_checks'),0);
});
test('only fresh carrier pre-transit can produce a no-scan overdue alert; warnings deduplicate',async()=>{
 const id=await pack();await db.exec("update shipment_watch_packages set due_at=now()-interval '1 hour'");
 await db.exec('select shipment_watch_alerts()');
 assert.equal(await val("select count(*)::int value from task_notifications where title='Closed package needs a tracking check'"),2);
 await apply(id,{});assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'overdue');
 await db.exec('select shipment_watch_alerts();select shipment_watch_alerts()');
 assert.equal(await val('select count(*)::int value from task_notifications'),2);
 await db.exec("update shipment_watch_packages set last_checked_at=now()-interval '13 hours'");
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'unavailable');
});
test('acceptance survives stale events and resolves the outstanding alert',async()=>{
 const id=await pack();await db.exec("update shipment_watch_packages set due_at=now()-interval '1 hour'");await apply(id,{});await db.exec('select shipment_watch_alerts()');
 const now=new Date().toISOString();await apply(id,{status:'TRANSIT',status_at:now,accepted_at:now});
 await apply(id,{status:'PRE_TRANSIT',status_at:new Date(Date.now()-3600000).toISOString()});await db.exec('select shipment_watch_alerts()');
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'moving');
 assert.equal(await val('select count(*)::int value from task_notifications where read_at is null'),0);
 await assert.rejects(apply(id,{tracking_number:'wrong'}),/identity mismatch/);
});
test('unknown does not claim a scan; impossible dates do not mark delivered',async()=>{
 const id=await pack();await apply(id,{status:'UNKNOWN',status_at:null});assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'unavailable');
 await apply(id,{status:'DELIVERED',status_at:'2099-01-01T00:00:00Z',delivered_at:'2099-01-01T00:00:00Z'});
 assert.equal(await val('select delivered_at value from shipment_watch_packages'),null);
});
test('paid registrations require connection and enablement, reserve quota once, and never silently retry POST',async()=>{
 await pack();assert.deepEqual(await val('select shipment_watch_jobs() value'),[]);
 await db.exec("update shipment_watch_settings set enabled=true,secret_id=gen_random_uuid(),monthly_limit=1");
 const jobs=await val('select shipment_watch_jobs() value');assert.equal(jobs.length,1);assert.equal(jobs[0].mode,'register');
 await db.exec('update shipment_watch_packages set next_check_at=now()');assert.equal((await val('select shipment_watch_jobs() value'))[0].mode,'poll');
 await db.exec("insert into shipment_watch_packages(tracking_number,carrier,packed_at,due_at) values('9400100000009876543210','usps',now(),now())");
 assert.deepEqual(await val('select shipment_watch_jobs() value'),[]);assert.match(await val("select last_error value from shipment_watch_packages where tracking_number<>'"+track+"'"),/Monthly tracking limit/);
});
test('roles cannot forge scans or inspect credentials; stopping requires an administrator and reason',async()=>{
 const id=await pack();await assert.rejects(db.query("select shipment_watch_action($1,'stop','replaced label')",[id]),/Administrator/);
 await db.exec(`set test.actor='${other}'`);await db.query("select shipment_watch_action($1,'stop','Label voided and replaced')",[id]);
 assert.equal((await val('select shipment_watch_list() value')).total,0);
 assert.equal((await val("select shipment_watch_list('stopped') value")).packages[0].state,'stopped');
});
test('browser roles cannot mutate package facts or call service-only processing',async()=>{
 const id=await pack();await db.exec('set role authenticated');
 await assert.rejects(db.query('select shipment_watch_apply($1,$2)',[id,{}]),/permission denied/);
 await assert.rejects(db.exec('select * from shipment_watch_settings'),/permission denied/);
 await assert.rejects(db.exec('select shipment_watch_credentials()'),/permission denied/);
 assert.equal((await val('select shipment_watch_list() value')).total,1);
 await db.exec("set test.staff='no'");await assert.rejects(val('select shipment_watch_list() value'),/staff access/);
});

test('only admins can configure limits; service credentials stay private; scheduler tokens are single use',async()=>{
 await db.exec('set role authenticated');await assert.rejects(db.exec('select shipment_watch_control(true,800,1)'),/Administrator/);
 await db.exec(`set test.actor='${other}'`);await assert.rejects(db.exec('select shipment_watch_control(true,800,1)'),/Connect Shippo/);
 await db.exec('reset role');await db.query('select shipment_watch_connect($1,$2)',['invented-test-key',other]);
 assert.equal((await val('select shipment_watch_credentials() value')).key,'invented-test-key');
 await db.exec('set role authenticated;select shipment_watch_control(true,800,1);reset role');
 const token=await val('select dispatch_token value from shipment_watch_settings');assert.ok(token);
 assert.equal(await val('select shipment_watch_claim($1) value',[token]),true);
 assert.equal(await val('select shipment_watch_claim($1) value',[token]),false);
 assert.equal(await val("select shipment_watch_claim('00000000-0000-4000-8000-000000000000') value"),false);
});
test('TikTok and Whatnot verified closures start the same package watch',async()=>{
 await db.exec(`insert into tiktok_orders(id,order_number,buyer_username,recipient_name) values('${oid}','500000000001','tk-buyer','TikTok Customer');insert into tiktok_order_lines(id,order_id,title,tracking_number) values('${lid}','${oid}','Ring','9400100000009999999999');
 insert into tiktok_order_documents(order_id,kind,path,tracking_number) values('${oid}','label','tk.pdf','9400100000009999999999');
 insert into whatnot_orders(id,buyer_id,username,customer_name) values('wn-order','wn-buyer','sample','Whatnot Customer');insert into whatnot_order_lines(id,order_id,title,tracking_number,shipment_id,shipment_status) values('wn-line','wn-order','Pendant','1Z0000000000000001','ship-a','label_generated');`);
 let sid=await val("select begin_shipping_label_scan('tiktok',array[$1]) value",[lid]);await db.query('select verify_shipping_label_scan($1,$2)',[sid,'9400100000009999999999']);await db.exec(`update tiktok_order_lines set fulfilled_at=now() where id='${lid}'`);
 sid=await val("select begin_shipping_label_scan('whatnot',array['wn-line']) value");await db.query('select verify_shipping_label_scan($1,$2)',[sid,'1Z0000000000000001']);await db.exec("update whatnot_order_lines set work_state='completed' where id='wn-line'");
 const data=await val('select shipment_watch_list() value');assert.equal(data.total,2);assert.deepEqual(data.packages.map(p=>p.items[0].platform).sort(),['tiktok','whatnot']);
});

test('Shippo parsing accepts carrier possession, rejects manifests and mismatched/test identities',()=>{
 const expected={tracking_number:track,carrier:'usps'},status_date='2026-11-28T10:00:00Z';
 const data={...expected,tracking_status:{status:'PRE_TRANSIT',status_date},tracking_history:[]};
 assert.equal(trackingEvent(data,expected).accepted_at,null);
 assert.equal(trackingEvent({...data,tracking_status:{status:'PRE_TRANSIT',status_date,substatus:{code:'package_accepted'}}},expected).accepted_at,'2026-11-28T10:00:00.000Z');
 assert.equal(trackingEvent({...data,tracking_status:{status:'DELIVERED'}},expected).status,'UNKNOWN');
 assert.throws(()=>trackingEvent({...data,test:true},expected),/identity/);
 assert.throws(()=>trackingEvent({...data,carrier:'ups'},expected),/identity/);
 assert.match(providerError(403),/authorization/);assert.match(providerError(429),/rate limit/);
});

const importHistory=()=>val("select import_shipment_watch_history('2026-10-01T04:00:00Z','2026-12-01T05:00:00Z') value");

test('movement deadline preserves local scan time over weekends and daylight saving',async()=>{
 for(const [scan,due] of [['2026-11-27T15:00Z','2026-11-30T15:00Z'],['2026-11-28T15:00Z','2026-11-30T15:00Z'],['2026-03-06T15:00Z','2026-03-09T14:00Z'],['2026-10-30T14:00Z','2026-11-02T15:00Z']]){
  assert.equal(await val('select shipment_watch_movement_due($1)=$2::timestamptz value',[scan,due]),true);
 }
});

test('no movement alerts use latest scan, clear on movement and reopen for a later stall',async()=>{
 const id=await pack(),old=new Date(Date.now()-5*86400000).toISOString();
 await apply(id,{status:'TRANSIT',status_at:old,accepted_at:old});await db.exec('select shipment_watch_alerts();select shipment_watch_alerts()');
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'stalled');
 assert.equal(await val("select count(*)::int value from task_notifications where title='Package has no carrier movement' and read_at is null"),2);
 const initialDue=await val('select due_at::text value from shipment_watch_packages'),now=new Date().toISOString();
 await apply(id,{status:'TRANSIT',status_at:now,last_movement_at:now});await db.exec('select shipment_watch_alerts()');
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'moving');
 assert.equal(await val('select count(*)::int value from task_notifications where read_at is null'),0);
 assert.equal(await val('select due_at::text value from shipment_watch_packages'),initialDue);
 assert.equal(await val('select next_check_at<=movement_due_at value from shipment_watch_packages'),true);
 await db.exec("update shipment_watch_packages set movement_due_at=now()-interval '1 hour'");await db.exec('select shipment_watch_alerts()');
 assert.equal(await val('select count(*)::int value from task_notifications where read_at is null'),2);
 assert.equal(await val('select count(*)::int value from task_notifications'),2);
});

test('duplicates and older webhook history never reset or rewind the movement clock',async()=>{
 const id=await pack(),scan=new Date(Date.now()-2*3600000).toISOString();
 await apply(id,{status:'TRANSIT',status_at:scan,accepted_at:scan});
 const before=await val('select jsonb_build_array(last_movement_at,movement_due_at,movement_checked_at) value from shipment_watch_packages');
 await apply(id,{status:'TRANSIT',status_at:new Date(Date.now()-86400000).toISOString(),last_movement_at:new Date(Date.now()-86400000).toISOString()});
 assert.deepEqual(await val('select jsonb_build_array(last_movement_at,movement_due_at,movement_checked_at) value from shipment_watch_packages'),before);
 await apply(id,{status:'TRANSIT',status_at:scan,last_movement_at:scan});
 assert.deepEqual((await val('select jsonb_build_array(last_movement_at,movement_due_at) value from shipment_watch_packages')),before.slice(0,2));
 assert.equal(await val("select count(*)::int value from shipment_watch_events where kind='movement'"),1);
});

test('unavailable history and pre-deadline checks cannot masquerade as confirmed no movement',async()=>{
 const id=await pack(),old=new Date(Date.now()-5*86400000).toISOString();
 await apply(id,{status:'TRANSIT',status_at:old,accepted_at:old,movement_checked:false});
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'unavailable');
 await db.exec('select shipment_watch_alerts()');assert.equal(await val('select count(*)::int value from task_notifications'),0);
 await apply(id,{status:'TRANSIT',status_at:old,accepted_at:old});
 await db.exec("update shipment_watch_packages set movement_checked_at=movement_due_at-interval '1 minute'");
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'unavailable');
 await apply(id,{status:'TRANSIT',status_at:old,accepted_at:old});
 await db.exec("update shipment_watch_packages set last_error='Carrier check unavailable'");await db.exec('select shipment_watch_alerts()');
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'unavailable');
 assert.equal(await val("select count(*)::int value from task_notifications where title='Package has no carrier movement'"),0);
 await db.exec('update shipment_watch_packages set last_error=null');
 await apply(id,{status:'TRANSIT',last_movement_at:'2099-01-01T00:00Z'});
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'unavailable');
});

test('delivery or stopped monitoring resolves movement alerts and direct legacy apply is private',async()=>{
 const id=await pack(),old=new Date(Date.now()-5*86400000).toISOString();
 await apply(id,{status:'TRANSIT',status_at:old,accepted_at:old});await db.exec('select shipment_watch_alerts()');
 const now=new Date().toISOString();await apply(id,{status:'DELIVERED',delivered_at:now,last_movement_at:now});await db.exec('select shipment_watch_alerts()');
 assert.equal((await val("select shipment_watch_list('all') value")).packages[0].state,'delivered');
 assert.equal(await val('select count(*)::int value from task_notifications where read_at is null'),0);
 await db.exec('set role service_role');await assert.rejects(db.query('select shipment_watch_apply_carrier($1,$2)',[id,{}]),/permission denied/);
});

test('movement parser ignores delay notices and polling times, retains the latest physical scan',()=>{
 const expected={tracking_number:track,carrier:'usps'},accepted={status:'TRANSIT',status_date:'2026-11-23T15:00:00Z',substatus:{code:'package_accepted'}},departed={status:'TRANSIT',status_date:'2026-11-24T15:00:00Z',substatus:{code:'package_departed'}};
 const data={...expected,tracking_status:{status:'TRANSIT',status_date:'2026-11-26T15:00:00Z',object_updated:'2026-11-28T16:00:00Z',substatus:{code:'delayed'}},tracking_history:[departed,accepted,departed]};
 const result=trackingEvent(data,expected,{source:'poll'});assert.equal(result.last_movement_at,'2026-11-24T15:00:00.000Z');assert.equal(result.accepted_at,'2026-11-23T15:00:00.000Z');assert.equal(result.movement_checked,true);
 assert.equal(trackingEvent({...expected,tracking_status:{status:'PRE_TRANSIT',status_date:'2026-11-28T16:00:00Z',substatus:{code:'information_received'}}},expected).last_movement_at,null);
 assert.equal(trackingEvent({...expected,tracking_status:{status:'TRANSIT',status_date:'2026-11-28T16:00:00Z'}},expected).last_movement_at,'2026-11-28T16:00:00.000Z');
});
test('only a requested complete tracking history certifies no movement',()=>{
 const expected={tracking_number:track,carrier:'usps'},scan={status:'TRANSIT',status_date:'2026-11-24T15:00:00Z'};
 const data={...expected,tracking_status:scan,tracking_history:[scan]};
 assert.equal(trackingEvent(data,expected).movement_checked,false,'webhook replay is not a fresh check');
 assert.equal(trackingEvent(data,expected,{source:'poll'}).movement_checked,true);
 for(const history of [undefined,[],[{}],[null],[{...scan,status_date:'2026-11-25T15:00:00Z'}]]){
  assert.equal(trackingEvent({...data,tracking_history:history},expected,{source:'poll'}).movement_checked,false);
 }
 const delivered=trackingEvent({...expected,tracking_status:{status:'DELIVERED',status_date:scan.status_date}},expected);
 assert.equal(delivered.delivered_at,'2026-11-24T15:00:00.000Z','delivery evidence does not wait for polling');
});

test('duplicate webhooks cannot refresh an overdue check or postpone the scheduled poll',async()=>{
 const id=await pack(),scan=new Date(Date.now()-5*86400000).toISOString();
 await apply(id,{status:'TRANSIT',status_at:scan,accepted_at:scan});
 await db.exec("update shipment_watch_packages set movement_checked_at=movement_due_at-interval '1 minute',next_check_at=now()-interval '1 minute'");
 const before=await val('select jsonb_build_array(movement_checked_at,next_check_at) value from shipment_watch_packages');
 await apply(id,{status:'TRANSIT',status_at:scan,last_movement_at:scan,movement_checked:false,movement_check_source:'webhook'});
 assert.deepEqual(await val('select jsonb_build_array(movement_checked_at,next_check_at) value from shipment_watch_packages'),before);
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'unavailable');
 await db.exec('select shipment_watch_alerts()');
 assert.equal(await val("select count(*)::int value from task_notifications where metadata->>'state'='stalled'"),0);
 await apply(id,{status:'TRANSIT',status_at:scan,last_movement_at:scan});
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'stalled');
 assert.equal(await val("select next_check_at>now()+interval '5 hours' value from shipment_watch_packages"),true,'a completed poll retains the bounded interval');
});

test('incomplete polls revoke old confirmation without losing later known scans',async()=>{
 const id=await pack(),scan=new Date(Date.now()-5*86400000).toISOString();
 await apply(id,{status:'TRANSIT',status_at:scan,accepted_at:scan});
 await apply(id,{status:'TRANSIT',status_at:scan,last_movement_at:scan,movement_checked:false});
 assert.equal(await val('select movement_checked_at value from shipment_watch_packages'),null);
 await apply(id,{status:'TRANSIT',status_at:scan,last_movement_at:scan});
 await apply(id,{status:'TRANSIT',status_at:new Date().toISOString(),last_movement_at:new Date(Date.now()-6*86400000).toISOString()});
 assert.equal(await val('select movement_checked_at value from shipment_watch_packages'),null);
 assert.equal(new Date(await val('select last_movement_at value from shipment_watch_packages')).toISOString(),scan);
});

test('delivered packages disappear from both notification views before alert reconciliation',async()=>{
 const id=await pack(),scan=new Date(Date.now()-5*86400000).toISOString();
 await apply(id,{status:'TRANSIT',status_at:scan,accepted_at:scan});await db.exec('select shipment_watch_alerts()');
 assert.equal((await val('select notification_inbox() value')).unread_count,1);
 const now=new Date().toISOString();
 await apply(id,{status:'DELIVERED',status_at:now,delivered_at:now,last_movement_at:now,movement_checked:false,movement_check_source:'webhook'});
 // Intentionally do not run the alert writer: the inbox must use current facts immediately.
 for(const view of ['unread','recent']){
  const inbox=await val("select notification_inbox('all',$1,30) value",[view]);
  assert.equal(inbox.total,0);assert.equal(inbox.unread_count,0);assert.equal(inbox.counts.system,0);assert.deepEqual(inbox.unread,[]);
 }
 assert.equal(await val('select count(*)::int value from task_notifications'),2,'audit rows are retained');
 await db.exec('select shipment_watch_alerts()');
 assert.equal((await val("select notification_inbox('all','recent') value")).total,0);
 await db.exec('set role authenticated');
 assert.equal((await val('select notification_inbox() value')).total,0);
 await assert.rejects(db.query('select shipment_watch_notice_current($1,$2)',[id,{}]),/permission denied/);
});

test('new movement and stale histories hide old warnings; a later verified stall can alert again',async()=>{
 const id=await pack(),scan=new Date(Date.now()-5*86400000).toISOString();
 await apply(id,{status:'TRANSIT',status_at:scan,accepted_at:scan});await db.exec('select shipment_watch_alerts()');
 await db.exec("update shipment_watch_packages set movement_checked_at=now()-interval '13 hours'");
 assert.equal((await val("select notification_inbox('all','recent') value")).total,0);
 const next=new Date(Date.now()-3*86400000).toISOString();
 await apply(id,{status:'TRANSIT',status_at:next,last_movement_at:next});
 assert.equal((await val('select shipment_watch_list() value')).packages[0].state,'stalled');
 assert.equal((await val('select notification_inbox() value')).total,0,'old warning refers to a different scan');
 await db.exec('select shipment_watch_alerts()');
 assert.equal((await val('select notification_inbox() value')).total,1);
 await db.exec("update shipment_watch_packages set marketplace_delivered=true");
 assert.equal((await val('select notification_inbox() value')).total,0);
});

test('history deduplicates package labels, preserves gaps and never fabricates physical scan sessions',async()=>{
 await db.exec(`set test.actor='';update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1,fulfilled_at='2026-11-05' where id='${lid}';
 update ebay_orders set label_uploaded_at='2026-11-04',sale_date='2026-11-01' where id='${oid}';
 insert into ebay_orders(id,order_number,buyer_username,buyer_name,label_metadata,label_uploaded_at) values('10000000-0000-4000-8000-000000000002','22-22222-22222','sample-buyer','Sample Customer','{}','2026-10-10');
 insert into ebay_order_lines(id,order_id,item_title,line_status,fulfilled_quantity) values('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Other ring','fulfilled',1);`);
 const result=await importHistory();assert.equal(result.new_packages,1);assert.equal(result.records_without_tracking,1);
 assert.equal((await importHistory()).new_packages,0);assert.equal(await val('select count(*)::int value from shipment_watch_items'),1);
 assert.equal(await val('select count(*)::int value from shipping_label_scan_checks'),0);
 assert.equal(await val('select source value from shipment_watch_packages'),'historical');
 await db.exec(`set test.actor='${worker}';select shipment_watch_alerts()`);assert.equal(await val('select count(*)::int value from task_notifications'),0,'initial backfill waits for carrier checks');
 assert.equal((await val('select shipment_watch_coverage() value')).gap_count,1);
});
test('confirmed marketplace delivery is retained and does not consume paid registration quota',async()=>{
 await db.exec(`set test.actor='';update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1 where id='${lid}';update ebay_orders set shipped_on_date='2026-10-10' where id='${oid}';
 insert into ebay_report_watch values('11-11111-11111','{"description":"Delivered","at":"2026-10-12T12:00:00Z","source":"eBay package delivery record"}');
 update shipment_watch_settings set enabled=true,secret_id=gen_random_uuid();`);
 await importHistory();assert.deepEqual(await val('select shipment_watch_jobs() value'),[]);
 await db.exec(`set test.actor='${worker}';select shipment_watch_alerts()`);
 assert.equal((await val("select shipment_watch_list('delivered') value")).total,1);assert.equal(await val('select count(*)::int value from task_notifications'),0);
});
test('multiple legacy labels need review and cannot create paid tracking or invent item allocation',async()=>{
 await db.exec(`set test.actor='';update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1 where id='${lid}';update ebay_orders set label_uploaded_at='2026-11-03',label_metadata='{"trackingNumbers":["${track}","9400100000009876543210"]}' where id='${oid}';update shipment_watch_settings set enabled=true,secret_id=gen_random_uuid();`);
 await importHistory();assert.deepEqual(await val('select shipment_watch_jobs() value'),[]);assert.equal(await val('select sum(quantity)::int value from shipment_watch_items'),0);
 await db.exec(`set test.actor='${worker}'`);assert.equal((await val("select shipment_watch_list('review') value")).total,2);
 const id=await val('select id value from shipment_watch_packages limit 1');await assert.rejects(db.query('select shipment_watch_confirm_history($1,$2)',[id,'Checked original label and customer']),/Administrator/);
 await db.exec(`set test.actor='${other}'`);await db.query('select shipment_watch_confirm_history($1,$2)',[id,'Checked original label and customer']);assert.equal((await val('select shipment_watch_jobs() value')).length,1);
});
test('Whatnot history uses purchase dates, not recent imports, and recognizes existing delivery evidence',async()=>{
 await db.exec(`insert into whatnot_orders(id,buyer_id,username,customer_name,purchased_at) values('old','buyer-old','old','Old Buyer','2026-05-01'),('current','buyer-current','current','Current Buyer','2026-10-20');
 insert into whatnot_order_lines(id,order_id,title,quantity,tracking_number,shipment_status,work_state,carrier) values('old-line','old','Old ring',1,'9400100000001111111111','delivered','external_history','usps'),('new-line','current','New ring',1,'9400100000002222222222','delivered','external_history','usps');`);
 await importHistory();assert.equal(await val('select count(*)::int value from shipment_watch_packages'),1);assert.equal(await val('select marketplace_delivered value from shipment_watch_packages'),true);
 assert.equal(await val('select tracking_number value from shipment_watch_packages'),'9400100000002222222222');
});

const recoveryEvidence=(fulfillments=[{shipmentTrackingNumber:'123456789012',shippingCarrierCode:'FedEx',lineItems:[{lineItemId:'sample-line'}]}])=>({checkedAt:new Date().toISOString(),results:[{orderNumber:'11-11111-11111',orderFulfillmentStatus:'FULFILLED',lineItems:[{lineItemId:'sample-line',quantity:1}],fulfillments}]});
const recover=ev=>val("select recover_shipment_watch_ebay_tracking($1,'2026-10-01T04:00:00Z','2026-12-01T05:00:00Z') value",[ev]);
async function missingHistory(){
 await db.exec(`set test.actor='';update ebay_order_lines set line_status='fulfilled',fulfilled_quantity=1,fulfilled_at='2026-11-05' where id='${lid}';update ebay_orders set label_metadata='{}',label_file_path=null,label_uploaded_at='2026-11-05' where id='${oid}'`);
 await importHistory();
}
test('eBay recovery fills only the exact missing order, preserves FedEx identity and clears its linked gap',async()=>{
 await missingHistory();const ev=recoveryEvidence();const result=await recover(ev);assert.equal(result.recovered_orders,1);
 assert.equal(await val('select tracking_number value from ebay_orders'),'123456789012');
 assert.equal(await val('select carrier value from shipment_watch_packages'),'fedex');
 assert.equal(await val('select count(*)::int value from shipment_watch_history_gaps'),0);
 assert.equal(await val('select count(*)::int value from shipping_label_scan_sessions'),0);
 assert.equal(await val('select accepted_at value from shipment_watch_packages'),null);
 assert.equal(await val('select line_status value from ebay_order_lines'),'fulfilled');
 assert.equal((await recover(ev)).recovered_orders,0);assert.equal(await val('select count(*)::int value from shipment_watch_items'),1);
 await db.exec(`set test.actor='${worker}'`);assert.equal((await val('select shipment_watch_coverage() value')).recovered_orders,1);
});
test('eBay replacement labels stay unresolved and cannot start paid tracking',async()=>{
 await missingHistory();const ev=recoveryEvidence([{shipmentTrackingNumber:track,shippingCarrierCode:'USPS',lineItems:[{lineItemId:'sample-line'}]},{shipmentTrackingNumber:'9400100000009876543210',shippingCarrierCode:'USPS',lineItems:[{lineItemId:'sample-line'}]}]);
 assert.equal((await recover(ev)).orders_needing_review,1);assert.equal(await val('select tracking_number value from ebay_orders'),null);
 assert.match(await val('select reason value from shipment_watch_history_gaps'),/multiple tracking numbers/);
 await db.exec('update shipment_watch_settings set enabled=true,secret_id=gen_random_uuid()');assert.deepEqual(await val('select shipment_watch_jobs() value'),[]);
});
test('eBay recovery rejects incomplete line coverage and never overwrites tracking added during the audit',async()=>{
 await missingHistory();const ev=recoveryEvidence();ev.results[0].lineItems.push({lineItemId:'another-line',quantity:1});
 assert.equal((await recover(ev)).orders_needing_review,1);assert.equal(await val('select tracking_number value from ebay_orders'),null);
 await db.exec(`update ebay_orders set tracking_number='${track}'`);assert.equal((await recover(recoveryEvidence())).recovered_orders,0);
 assert.equal(await val('select tracking_number value from ebay_orders'),track);
});
test('missing eBay tracking remains explicit; stale evidence and browser-forged recoveries are rejected',async()=>{
 await missingHistory();const ev=recoveryEvidence([]);assert.equal((await recover(ev)).orders_without_usable_tracking,1);
 assert.match(await val('select reason value from shipment_watch_history_gaps'),/no shipping fulfillment/);
 await assert.rejects(recover({...ev,checkedAt:'2000-01-01T00:00:00Z'}),/Fresh eBay evidence/);
 await db.exec('set role authenticated');await assert.rejects(recover(recoveryEvidence()),/permission denied/);
 await assert.rejects(db.exec('select * from shipment_watch_ebay_recovery'),/permission denied/);
});

const verify=ev=>val("select verify_shipment_watch_ebay($1,'2026-10-01T04:00:00Z','2026-12-01T05:00:00Z') value",[ev]);
const verifiedEvidence=(codes=['123456789012'])=>recoveryEvidence(codes.map(code=>({shipmentTrackingNumber:code,shippingCarrierCode:'FedEx',shippedDate:'2026-11-05T16:00:00Z',lineItems:[{lineItemId:'sample-line'}]})));
test('verification replaces malformed historical barcode references with exact eBay tracking and survives reimport',async()=>{
 await missingHistory();await db.exec("update ebay_orders set label_metadata='{\"trackingNumber\":\"1027638151390008010900123456789012\"}',label_file_path='original.pdf'");await importHistory();
 const result=await verify(verifiedEvidence());assert.equal(result.verified_orders,1);
 assert.equal(await val('select tracking_number value from ebay_orders'),'123456789012');
 assert.equal(await val("select label_metadata->>'trackingNumber' value from ebay_orders"),'1027638151390008010900123456789012');
 assert.equal(await val("select carrier value from shipment_watch_packages where stopped_at is null"),'fedex');
 assert.equal(await val("select count(*)::int value from shipment_watch_items i join shipment_watch_packages p on p.id=i.package_id where p.tracking_number<>'123456789012'"),0);
 assert.equal(await val('select count(*)::int value from shipping_label_scan_sessions'),0);
 assert.equal(await val("select accepted_at value from shipment_watch_packages where stopped_at is null"),null);
 await importHistory();assert.equal(await val('select count(*)::int value from shipment_watch_items'),1);
 assert.equal(await val("select jsonb_array_length(evidence->'previous_watch_items') value from shipment_watch_ebay_recovery where outcome='verified'"),1);
});
test('verification separates orders mistakenly grouped by a shared PDF without changing their packing closure',async()=>{
 await missingHistory();await db.exec(`update ebay_orders set label_metadata='{"trackingNumbers":["123456789012","123456789099"]}',label_file_path='bulk.pdf';
 insert into ebay_orders(id,order_number,buyer_username,buyer_name,label_file_path,label_metadata,label_uploaded_at) values('10000000-0000-4000-8000-000000000002','22-22222-22222','other-buyer','Other customer','bulk.pdf','{"trackingNumbers":["123456789012","123456789099"]}','2026-11-05');
 insert into ebay_order_lines(id,order_id,item_title,line_status,quantity,fulfilled_quantity,fulfilled_at) values('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Other ring','fulfilled',1,1,'2026-11-05');`);
 await importHistory();const ev=verifiedEvidence();ev.results.push({...verifiedEvidence(['123456789099']).results[0],orderNumber:'22-22222-22222'});
 assert.equal((await verify(ev)).verified_orders,2);
 assert.equal(await val("select count(*)::int value from shipment_watch_packages where review_reason is not null and stopped_at is null"),0);
 assert.equal(await val('select count(*)::int value from shipment_watch_items'),2);
 assert.equal(await val("select count(*)::int value from ebay_order_lines where fulfilled_at='2026-11-05'"),2);
});
test('corroborated alternative labels retain ambiguity but both receive bounded carrier checks',async()=>{
 await missingHistory();assert.equal((await verify(verifiedEvidence(['123456789012','123456789099']))).verified_orders,1);
 assert.equal(await val('select count(*)::int value from shipment_watch_history_gaps'),0);
 assert.equal(await val('select sum(quantity)::int value from shipment_watch_items'),0);
 assert.equal(await val("select count(*)::int value from shipment_watch_packages where review_reason like 'eBay lists multiple labels%'"),2);
 await db.exec('update shipment_watch_settings set enabled=true,secret_id=gen_random_uuid(),monthly_limit=1');
 assert.equal((await val('select shipment_watch_jobs() value')).length,1);
 assert.equal(await val('select count(*)::int value from shipment_watch_packages where registration_attempt_at is not null'),1);
});
test('verification cannot replace physical scan evidence or accept incomplete, undated or wrong-item records',async()=>{
 await missingHistory();let ev=verifiedEvidence();ev.results[0].lineItems.push({lineItemId:'missing',quantity:1});assert.equal((await verify(ev)).verified_orders,0);
 ev=verifiedEvidence();delete ev.results[0].fulfillments[0].shippedDate;assert.equal((await verify(ev)).verified_orders,0);
 ev=verifiedEvidence();ev.results[0].fulfillments[0].lineItems=[{lineItemId:'wrong'}];assert.equal((await verify(ev)).verified_orders,0);
 assert.equal(await val('select count(*)::int value from shipment_watch_ebay_verified'),0);
 await db.exec(`update ebay_order_lines set line_status='pending',fulfilled_quantity=0;update ebay_orders set label_metadata='{"trackingNumber":"${track}"}',label_file_path='label.pdf';set test.actor='${worker}'`);
 await pack();assert.equal((await verify(verifiedEvidence())).verified_orders,0);
 assert.equal(await val('select count(*)::int value from shipment_watch_items where session_id is not null'),1);
});
test('verification rejects stale evidence and remains service-only',async()=>{
 await missingHistory();await assert.rejects(verify({...verifiedEvidence(),checkedAt:'2000-01-01'}),/Fresh/);
 await db.exec('set role authenticated');await assert.rejects(verify(verifiedEvidence()),/permission denied/);
 await assert.rejects(db.exec('select * from shipment_watch_ebay_verified'),/permission denied/);
});
