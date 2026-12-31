import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {before,after,beforeEach,test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
let db;const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const sqlFile=n=>readFile(new URL('../supabase/migrations/'+n,import.meta.url),'utf8');
const scalar=async(sql,args=[])=>(await db.query(sql,args)).rows[0].v;
before(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
 create table auth.users(id uuid primary key,email text);insert into auth.users values('${id(1)}','operator@example.test'),('${id(2)}','yairensoto@gmail.com');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('email',coalesce(nullif(current_setting('test.email',true),''),'operator@example.test'))$$;
 create function can_manage_inventory() returns boolean language sql stable as $$select current_setting('test.access',true)='yes'$$;
 create function can_access_post_order_issues() returns boolean language sql stable as $$select current_setting('test.access',true)='yes'$$;
 create function is_admin() returns boolean language sql stable as $$select current_setting('test.admin',true)='yes'$$;
 create table employees(id uuid primary key,user_id uuid,email text,display_name text,role text,active boolean);
 insert into employees values('${id(1)}','${id(1)}','operator@example.test','Operator','worker',true),('${id(2)}','${id(2)}','review@example.test','Reviewer','admin',true);
 create table item_types(id uuid primary key);insert into item_types values('${id(20)}');
 create table locations(id uuid primary key,active boolean,location_name text,location_code text);insert into locations values('${id(30)}',true,'Return tray','LOC-30');
 create table item_stock_locations(id uuid primary key default gen_random_uuid(),item_id uuid,location_id uuid,quantity int,condition_status text default 'good',batch_id uuid,
 added_by uuid,confirmation_email text,confirmation_method text,confirmed_at timestamptz,last_updated timestamptz,locked_by uuid,locked_at timestamptz);
 create table stock_transactions(id uuid primary key default gen_random_uuid(),item_id uuid,location_id uuid,quantity int,action_type text,confirmed_at timestamptz,user_id uuid,email text,notes text,source_transaction_id uuid,method text,timestamp timestamptz);
 create table metadata(id text primary key,inventory_version text,changed_item_ids text[],updated_at timestamptz);insert into metadata(id) values('inventory');
 create table ebay_orders(id uuid primary key,order_number text,buyer_username text,buyer_name text,raw_payload jsonb default '{}',status text,tracking_number text,label_metadata jsonb,sale_date timestamptz);
 create table ebay_order_lines(id uuid primary key,order_id uuid,item_number text,item_title text,quantity int,fulfilled_quantity int,line_status text,internal_item_id uuid,stock_location_row_id uuid,location_id uuid,stock_transaction_id uuid,transaction_id text,sold_for numeric,total_price numeric,raw_payload jsonb default '{}');
 create function task_workflow_reviewer(t jsonb) returns uuid language sql stable as $$select '${id(2)}'::uuid$$;
 revoke all on function task_workflow_reviewer(jsonb) from public,anon,authenticated;
 grant usage on schema auth to authenticated;
 select set_config('test.actor','${id(1)}',false);select set_config('test.access','yes',false);select set_config('test.admin','yes',false);`);
 const original=await sqlFile('20260521123000_ebay_returns_workflow.sql');await db.exec(original.slice(original.indexOf('create table if not exists public.ebay_return_cases')));
 await db.exec(await sqlFile('20260521164500_ebay_return_task_queue.sql'));
 await db.exec(`alter table ebay_return_cases add column case_type text default 'matched_order';alter table ebay_return_cases alter column order_id drop not null;alter table ebay_return_cases alter column order_number drop not null;
 alter table ebay_return_tasks drop constraint ebay_return_tasks_status_check;alter table ebay_return_tasks add column latest_note text;
 grant select on employees,ebay_orders,ebay_order_lines to authenticated;`);
 await db.exec(await sqlFile('20261009040000_customer_issues_workspace.sql'));
 await db.exec(await sqlFile('20261009041000_customer_return_safety.sql'));
 await db.exec(await sqlFile('20261009044000_customer_issue_reviewer_access.sql'));
 await db.exec(`create table task_followers(source text,task_id uuid,user_id uuid,primary key(source,task_id,user_id));grant select on task_followers to authenticated;
 create function notify_ebay_return_task_assignment() returns trigger language plpgsql as $$begin return new;end $$;
 create trigger trg_notify_ebay_return_task_assignment after insert or update on ebay_return_tasks for each row execute function notify_ebay_return_task_assignment();
 create table task_notifications(id uuid default gen_random_uuid(),recipient_user_id uuid,source text,task_id uuid,notification_type text constraint task_notifications_notification_type_check check(notification_type<>'invalid'),title text,body text,metadata jsonb,read_at timestamptz,created_at timestamptz default now());
 create function create_task_notification(uuid,text,text,uuid,uuid,text,text,text,text,timestamptz,jsonb,uuid,uuid,text) returns uuid language plpgsql as $$declare n uuid:=gen_random_uuid();begin insert into public.task_notifications(id,recipient_user_id,source,task_id,notification_type,title,body,metadata) values(n,$1,$3,$4,$6,$7,$8,$11);return n;end $$;`);
 await db.exec(await sqlFile('20261009050000_customer_issue_action_cycles.sql'));
 await db.exec(await sqlFile('20261009051000_customer_issue_health_queue.sql'));
 await db.exec(`alter table ebay_return_task_events add column photo_attachments jsonb default '[]';
 create function packaging_detail(uuid,uuid[]) returns jsonb language sql as $$select '{"orders":[],"lines":[],"bag_photos":[],"completion_events":[]}'::jsonb$$;
 create table packaging_shipments(id uuid,order_ids uuid[],tracking_code text,status text,updated_at timestamptz);
 create table packaging_evidence(shipment_id uuid,bucket text,path text,mime_type text,media_type text,label text,created_at timestamptz,removed_at timestamptz);
 create table ebay_order_line_certificates(order_line_id uuid,certificate_url text,report_number text,watch_serial text,attachments jsonb,voided_at timestamptz);
 create table ebay_return_messages(return_case_id uuid,direction text,message_body text,sent_at timestamptz,message_status text);
 create table ebay_conversations(id uuid,other_party_username text,conversation_type text,reference_id text);
 create table ebay_conversation_messages(id uuid,conversation_id uuid,sender_username text,direction text,message_body text,created_at_ebay timestamptz);`);
 await db.exec(await sqlFile('20261009052000_customer_issue_evidence.sql'));
 await db.exec(await sqlFile('20261009045000_customer_issue_refresh_priority.sql'));
 await db.exec(await sqlFile('20261009054000_customer_issue_sync_priority.sql'));
 await db.exec(await sqlFile('20261009055000_customer_issue_sync_alerts.sql'));
 await db.exec(await sqlFile('20261009057000_customer_issue_order_links.sql'));
 await db.exec(await sqlFile('20261009058000_customer_issue_evidence_links.sql'));
 const packaging=await sqlFile('20261008020000_packaging_workspace.sql');
 await db.exec(packaging.slice(packaging.indexOf('create function public.packaging_normalize_tracking'),packaging.indexOf('create index packaging_orders_tracking_idx')));
 await db.exec(`create table ebay_order_label_events(order_ids uuid[],action text,label_metadata jsonb);`);
 await db.exec(await sqlFile('20261009059000_return_receiving_workflow.sql'));
 await db.exec(await sqlFile('20261009062000_return_barcode_no_restock.sql'));
 await db.exec(await sqlFile('20261009065000_customer_issue_card_sorting.sql'));
 await db.exec(await sqlFile('20261009066000_customer_issue_direct_close.sql'));
 await db.exec(await sqlFile('20261009067000_customer_issue_saved_conversation.sql'));
 await db.exec(await sqlFile('20261010010000_customer_issue_notes.sql'));
 await db.exec(await sqlFile('20261010020000_customer_issue_response_badges.sql'));
 await db.exec(await sqlFile('20261010030000_customer_issue_customer_cards.sql'));
 await db.exec(await sqlFile('20261010040000_customer_issue_return_stages.sql'));
 await db.exec(await sqlFile('20261010050000_customer_issue_closed_outcomes.sql'));
 await db.exec(await sqlFile('20261010060000_customer_issue_escalated_badges.sql'));
 await db.exec(await sqlFile('20261010070000_customer_issue_task_notes.sql'));
 await db.exec(await sqlFile('20261010080000_customer_issue_refund_badges.sql'));
 await db.exec(await sqlFile('20261010090000_customer_issue_refund_dates.sql'));
 await db.exec(await sqlFile('20261010100000_customer_issue_staff_task_notes.sql'));
 await db.exec(await sqlFile('20261010110000_customer_issue_employee_tasks.sql'));
 await db.exec(await sqlFile('20261010111000_customer_issue_employee_task_reads.sql'));
 // The production editor can preserve SQL as a single line. Migration guards
 // must accept equivalent whitespace without depending on formatting.
 const liveDefinition=await scalar("select pg_get_functiondef('public.list_customer_issues(text,text,text,integer,integer,text,text)'::regprocedure) v");
 await db.exec(liveDefinition.replace(/\s+/g,' '));
 await db.exec(await sqlFile('20261010193000_customer_issue_review_navigation.sql'));
 await db.exec(await sqlFile('20261012203000_customer_issue_dispute_filters.sql'));
 await db.exec(await sqlFile('20261013100000_customer_issue_return_stage_counts.sql'));
 await db.exec(await sqlFile('20261014110000_customer_return_final_review.sql'));
 await db.exec(await sqlFile('20261031040000_customer_issue_finalized_history.sql'));
 await db.exec(await sqlFile('20261031050000_customer_issue_history_button.sql'));
 await db.exec(await sqlFile('20261031060000_customer_issue_history_close_tasks.sql'));
 await db.exec(await sqlFile('20261031070000_customer_issue_ebay_review.sql'));
 await db.exec(await sqlFile('20261031071000_customer_issue_review_action_validation.sql'));
 await db.exec('alter table ebay_order_label_events add column id uuid default gen_random_uuid(),add column created_at timestamptz default now(),add column order_line_ids uuid[]');
 await db.exec(await sqlFile('20261031080000_customer_issue_review_tracking.sql'));
 await db.exec(await sqlFile('20261103190000_customer_return_money_marks.sql'));
 await db.exec(await sqlFile('20261105010000_customer_issue_appeal_outcomes.sql'));
 await db.exec(await sqlFile('20261105020000_customer_dispute_classification.sql'));
 await db.exec(await sqlFile('20261105021000_customer_dispute_classification_queue.sql'));
 await db.exec(await sqlFile('20261105022000_customer_dispute_review_batch_links.sql'));
 await db.exec(await sqlFile('20261105023000_customer_issue_appeal_placeholder.sql'));
 for(const [signature,original,replacement] of [
  ['list_customer_issues(text,text,text,integer,integer,text,text,uuid,text,text,text)','list_customer_issues','list_customer_issues_before_reload'],
  ['customer_issue_history_preview()','customer_issue_history_preview','customer_issue_history_preview_before_reload']
 ]){
  const definition=await scalar('select pg_get_functiondef($1::regprocedure) v',[signature]);
  await db.exec(definition.replace('FUNCTION public.'+original+'(','FUNCTION public.'+replacement+'('));
 }
 await db.exec(await sqlFile('20261127220000_customer_issue_reload_performance.sql'));
 await db.exec(`alter table item_types add column barcode text,add column deleted_at timestamptz,add column deletion_status text default 'active';
   update item_types set barcode='OGWATCH';`);
 await db.exec(await sqlFile('20261219014500_dispute_physical_returns.sql'));
 await db.exec(await sqlFile('20261231010100_customer_drop_off.sql'));
 await db.exec(await sqlFile('20261231010200_customer_issue_review_override.sql'));


});
after(async()=>db?.close());
beforeEach(async()=>{
 await db.exec(`reset role;select set_config('test.email','operator@example.test',false);select set_config('test.actor','${id(1)}',false);select set_config('test.access','yes',false);select set_config('test.admin','yes',false);
 truncate ebay_return_cases,ebay_order_lines,ebay_orders cascade;
 insert into ebay_orders(id) values('${id(10)}');insert into ebay_order_lines(id,order_id) values('${id(11)}','${id(10)}');
 insert into ebay_return_cases(id,source_lane,issue_kind,ebay_return_id,status,ebay_status,synced_at,raw_payload)
 values('${id(100)}','payment_dispute','dispute','D100','open','CLOSED',now(),'{"ebayDetail":{"paymentDisputeId":"D100","resolution":{"reasonForClosure":"SELLER_WON"}}}');`);
});
const preview=()=>scalar('select customer_issue_history_preview() v');
const archive=()=>scalar('select archive_finalized_customer_issues($1) v',[[id(100)]]);
const status=()=>scalar('select status v from ebay_return_cases where id=$1',[id(100)]);
const manualPlan=async()=> (await preview()).checks[id(100)].manual;
const disputeReview=(caseId=id(100))=>scalar('select customer_issue_dispute_review($1) v',[caseId]);
test('eBay OTHER appeal placeholders do not turn an ordinary seller win into an appeal win',async()=>{
 await db.exec(`update ebay_return_cases set source_lane='case',ebay_return_id='C100',raw_payload='{"ebayDetail":{"caseId":"C100","sellerOutcome":"WIN","appealDetails":{"appealStatus":"OTHER","appealStatusEnum":"OTHER","appealCloseReasonEnum":"OTHER","eligibleForAppeal":false}}}'`);
 const outcome=await scalar('select customer_issue_outcome_summary($1) v',[id(100)]);
 assert.equal(outcome.outcome,'final');assert.equal(outcome.label,'Decided in our favor');assert.equal(outcome.appeal.seller_won,false);assert.equal(outcome.appeal.pending,false);
});
const classify=(classification,version=null,caseId=id(100))=>scalar('select set_customer_dispute_classification($1,$2,$3) v',[caseId,classification,version]);
const reviewQueue=(filter='unreviewed',view='attention',limit=30)=>scalar("select list_customer_issues($1,'all','',0,$2,'newest','all',null,'all','all',$3) v",[view,limit,filter]);
const physicalOptions=()=>scalar('select dispute_return_options($1) v',[id(100)]);
const startPhysical=(lines=[id(11)],order=id(10))=>scalar('select create_dispute_return($1,$2,$3,$4) v',[id(100),order,lines,'TRACK123']);
async function shippedDispute(){
 await db.exec(`update ebay_orders set order_number='01-12345-12345',buyer_username='buyer.one';
 update ebay_order_lines set line_status='fulfilled',quantity=1,fulfilled_quantity=1,item_title='Watch',item_number='9999';
 update ebay_return_cases set order_id='${id(10)}',order_number='01-12345-12345',buyer_username='buyer.one',ebay_status='OPEN',
 raw_payload=raw_payload||'{"automaticOrderMatch":{"line_ids":["${id(11)}"]}}';`);
}
const planDropoff=(lines=[id(11)],target=null)=>scalar('select plan_customer_dropoff($1,$2) v',[lines,target]);
const dropoffRead=target=>scalar("select jsonb_build_array(status,dropoff_status,received_at is not null,return_tracking_number) v from ebay_return_cases where id=$1",[target]);
function handoff(target,{key=500,qty=1,track=null,method='in_person',photo=true,line=id(11)}={}){
 const items=[{order_line_id:line,received_quantity:qty,disposition:'quarantine',return_method:method}];
 return scalar('select receive_customer_return($1,$2,$3,$4,null,$5) v',[id(key),target,JSON.stringify(items),photo?'[{"path":"watch.jpg"}]':'[]',track]);
}
test('a scheduled drop-off stays open with no receipt or stock until an evidenced handoff',async()=>{
 await shippedDispute();
 await db.exec("select set_config('test.admin','no',false);set role authenticated");
 const r=await planDropoff();assert.equal(r.created,true);
 assert.deepEqual(await planDropoff(),{id:r.id,created:false});
 assert.equal((await reviewQueue('unreviewed','return')).rows[0].dropoff_status,'expected');
 await db.exec('reset role');
 assert.deepEqual(await dropoffRead(r.id),['open','expected',false,null]);
 const count=()=>scalar("select count(*)::int v from ebay_return_events where return_case_id=$1",[r.id]);
 assert.equal(await count(),1);
 assert.equal(await scalar('select count(*)::int v from ebay_return_items where return_case_id=$1',[r.id]),0);
 await assert.rejects(handoff(r.id,{photo:false}),/photo or video/);
 await assert.rejects(handoff(r.id,{qty:0}),/item in hand/);
 await assert.rejects(handoff(r.id,{track:'MAIL1'}),/without scanning/);
 await assert.rejects(handoff(r.id,{line:id(12)}),/planned return/);
 const saved=await handoff(r.id);
 assert.equal(saved.restocked_units,0);assert.deepEqual(await handoff(r.id),saved);
 assert.deepEqual(await dropoffRead(r.id),['needs_review','received',true,null]);
 assert.equal(await count(),2);
 assert.equal(await scalar("select payload->>'return_method' v from ebay_return_events where return_case_id=$1 and action='return_received'",[r.id]),'in_person');
 assert.equal((await reviewQueue('unreviewed','return')).rows[0].dropoff_status,'received');
 await assert.rejects(handoff(r.id,{method:'mail'}),/already used/);
 await assert.rejects(planDropoff([id(11)],r.id),/not been received/);
});
test('two planned watches can arrive separately and a different watch cannot be received on their case',async()=>{
 await shippedDispute();
 await db.exec(`insert into ebay_order_lines(id,order_id,item_title,quantity,fulfilled_quantity,line_status)
 values('${id(12)}','${id(10)}','Second watch',1,1,'fulfilled'),('${id(13)}','${id(10)}','Other watch',1,1,'fulfilled')`);
 const r=await planDropoff([id(11),id(12)]);
 await handoff(r.id,{key:503});
 assert.deepEqual(await dropoffRead(r.id),['partially_received','received',true,null]);
 await assert.rejects(handoff(r.id,{key:504,line:id(13)}),/planned return/);
 await handoff(r.id,{key:504,line:id(12)});
 assert.deepEqual(await dropoffRead(r.id),['needs_review','received',true,null]);
});
test('a dispute can plan an in-person return for later, even if the item eventually arrives by mail',async()=>{
 await shippedDispute();
 const plan=()=>scalar('select plan_customer_dropoff($1,null,null,null,$2,$3) v',[[id(11)],id(100),id(10)]);
 const r=await plan();
 assert.deepEqual(await plan(),{id:r.id,created:false});
 assert.deepEqual(await dropoffRead(r.id),['open','expected',false,null]);
 await handoff(r.id,{key:501,method:'mail',track:'TRACK794'});
 assert.deepEqual(await dropoffRead(r.id),['needs_review',null,true,'TRACK794']);
 assert.deepEqual(await dropoffRead(id(100)),['open',null,false,null]);
});
test('in-person receipt preserves earlier label data, rejects unrelated plans and checks access',async()=>{
 await shippedDispute();
 await assert.rejects(planDropoff([id(11)],id(100)),/open physical return/);
 const r=await startPhysical();
 await assert.rejects(planDropoff([id(12)],r.id),/different return/);
 await handoff(r.id,{key:502});
 assert.deepEqual(await dropoffRead(r.id),['needs_review','received',true,'TRACK123']);
 assert.equal(await scalar("select has_function_privilege('anon','plan_customer_dropoff(uuid[],uuid,text,text,uuid,uuid)','execute') v"),false);
 await db.exec("select set_config('test.access','no',false)");
 await assert.rejects(planDropoff(),/access required/);
});
test('physical return from a classified dispute preserves the dispute, reuses the exact return and follows standard intake',async()=>{
 await shippedDispute();await classify('fair');
 const original=()=>scalar('select to_jsonb(c) v from ebay_return_cases c where id=$1',[id(100)]);
 const before=await original();
 assert.equal(before.ebay_status,'OPEN');assert.equal(before.status,'open');
 await db.exec("select set_config('test.admin','no',false);set role authenticated");
 assert.deepEqual((await physicalOptions()).available,{[id(11)]:1});
 const r=await startPhysical();assert.equal(r.created,true);
 assert.deepEqual(await startPhysical(),{id:r.id,created:false});
 const opts=await physicalOptions();assert.deepEqual(opts.available,{});assert.equal(opts.returns[0].id,r.id);
 const queue=await reviewQueue('unreviewed','return');assert.equal(queue.total,1);assert.equal(queue.rows[0].id,r.id);
 assert.equal(queue.rows[0].ebay_return_id,null);assert.equal(queue.rows[0].status,'open');
 assert.equal((await scalar("select lookup_customer_return_package('TRACK123') v")).matches[0].case_id,r.id);
 await db.exec('reset role');assert.deepEqual(await original(),before);
 assert.equal(await scalar('select count(*)::int v from ebay_return_tasks where return_case_id=$1 and task_type=$2',[r.id,'return_intake']),1);
 const item=await scalar('select to_jsonb(i) v from ebay_return_items i where return_case_id=$1',[r.id]);
 assert.equal(item.received_quantity,0);assert.equal(item.internal_item_id,null);
 const match=(barcode='OGWATCH')=>scalar('select match_dispute_return_inventory($1,$2,$3) v',[item.id,id(20),barcode]);
 const balance=()=>scalar('select coalesce(sum(quantity),0)::int v from item_stock_locations');
 assert.equal(await balance(),0);await assert.rejects(match(),/Verify receipt/);
 const receive=key=>scalar('select receive_customer_return($1,$2,$3,$4) v',[id(key),r.id,JSON.stringify([{order_line_id:id(11),received_quantity:1,condition_received:'unknown',disposition:'quarantine'}]),'[{"path":"watch.jpg"}]']);
 assert.equal((await receive(890)).restocked_units,0);
 await assert.rejects(receive(891),/more than was shipped/);
 await assert.rejects(match('WRONG'),/unique active/);await match();await match();
 assert.equal(await balance(),0);
 assert.equal(await scalar('select internal_item_id v from ebay_order_lines where id=$1',[id(11)]),null);
 const inspect=key=>scalar("select inspect_customer_return($1,$2,'restock',$3,'Checked the serial number') v",[id(key),item.id,id(30)]);
 assert.equal((await inspect(892)).restocked_units,1);await inspect(892);await assert.rejects(inspect(893),/already restocked/);
 assert.equal(await balance(),1);assert.deepEqual(await original(),before);
 assert.deepEqual(await scalar('select array_agg(x) v from customer_issue_history_family($1) x',[r.id]),[r.id]);
 await db.query("update ebay_return_cases set status='closed' where id=$1",[r.id]);
 assert.deepEqual(await original(),before);
 assert.equal((await disputeReview()).classification,'fair');
});
test('dispute returns reject unrelated or unshipped lines, respect prior receipts and leave unrelated active returns alone',async()=>{
 await shippedDispute();
 await db.exec(`insert into ebay_order_lines(id,order_id,line_status,quantity,fulfilled_quantity,item_title)
 values('${id(12)}','${id(10)}','fulfilled',1,1,'Ring'),('${id(13)}','${id(10)}','pending',1,0,'Pendant');
 insert into ebay_return_cases(id,order_id,order_number,source_lane,issue_kind,status,ebay_return_id)
 values('${id(101)}','${id(10)}','01-12345-12345','return','return','open','R1');
 update ebay_return_cases set source_lane='case',raw_payload='{"automaticOrderMatch":{"line_ids":["${id(11)}","${id(13)}"]}}' where id='${id(100)}';`);
 assert.deepEqual((await physicalOptions()).available,{});await assert.rejects(startPhysical(),/already has a return/);
 await db.exec(`insert into ebay_return_items(return_case_id,order_id,order_line_id,item_title) values('${id(101)}','${id(10)}','${id(12)}','Ring');`);
 assert.deepEqual((await physicalOptions()).available,{[id(11)]:1});
 for(const ids of [[],[id(12)],[id(13)],[id(11),id(11)],[id(11),id(12)]])await assert.rejects(startPhysical(ids),/shipped items/);
 await assert.rejects(startPhysical([id(11)],id(99)),/correct order/);
 const r=await startPhysical();assert.notEqual(r.id,id(101));
 assert.deepEqual(await scalar('select customer_issue_order_line_ids($1) v',[r.id]),[id(11)]);
 await db.query("update ebay_return_cases set status='closed' where id=$1",[r.id]);
 await db.query("update ebay_return_items set received_quantity=1 where return_case_id=$1",[r.id]);
 await assert.rejects(startPhysical(),/has been received/);
 assert.equal(await scalar("select count(*)::int v from ebay_return_cases where source_lane='return'"),2);
});
test('dispute return permissions and existing eBay physical case are respected',async()=>{
 await shippedDispute();
 await db.exec(`update ebay_return_cases set source_lane='case',raw_payload=raw_payload||'{"ebayDetail":{"returnId":"R1"}}';
 insert into ebay_return_cases(id,order_id,order_number,source_lane,issue_kind,status,ebay_return_id,raw_payload)
 values('${id(101)}','${id(10)}','01-12345-12345','return','return','open','R1','{"manualOrderMatch":{"line_ids":["${id(11)}"]}}');`);
 assert.deepEqual(await startPhysical(),{id:id(101),created:false});
 await assert.rejects(scalar('select dispute_return_options($1) v',[id(101)]),/Choose a payment/);
 assert.equal(await scalar("select bool_or(has_function_privilege('anon',oid,'execute')) v from pg_proc where proname in ('create_dispute_return','dispute_return_options','match_dispute_return_inventory')"),false);
 await db.exec("select set_config('test.access','no',false);set role authenticated");
 await assert.rejects(physicalOptions(),/access required/);await assert.rejects(startPhysical(),/access required/);
 await assert.rejects(scalar("select match_dispute_return_inventory($1,$2,'OGWATCH') v",[id(11),id(20)]),/access required/);
});

test('fast reload preserves case rows, outcomes, counters, sorting, paging and History safeguards',async()=>{
 for(let n=200;n<236;n++)await db.query(`insert into ebay_return_cases(id,source_lane,issue_kind,ebay_return_id,status,ebay_status,synced_at,opened_at,raw_payload)
  values($1,'payment_dispute','dispute',$2,$3,'CLOSED',now(),now()-$4::int*interval '1 hour',$5)`,
  [id(n),'D'+n,n%4?'open':'closed',n,JSON.stringify({ebayDetail:{paymentDisputeId:'D'+n,resolution:{reasonForClosure:n%2?'SELLER_LOST':'SELLER_WON'}}})]);
 for(const [view,scope,offset,sort,focus] of [
  ['attention','all',0,'newest',null],['attention','all',7,'oldest',null],['history','all',0,'newest',null],
  ['dispute','all',0,'value_highest',null],['attention','mine',0,'newest',null],['attention','all',0,'newest',id(205)]
 ]){
  const args=[view,scope,'',offset,7,sort,'all',focus,'all','all','unreviewed'];
  const statement=name=>`select ${name}($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) v`;
  assert.deepEqual(await scalar(statement('list_customer_issues'),args),await scalar(statement('list_customer_issues_before_reload'),args));
 }
 assert.deepEqual(await preview(),await scalar('select customer_issue_history_preview_before_reload() v'));
 const permissions=await scalar("select jsonb_build_object('definer',prosecdef,'authenticated',has_function_privilege('authenticated',oid,'execute'),'anonymous',has_function_privilege('anon',oid,'execute')) v from pg_proc where oid='list_customer_issues(text,text,text,integer,integer,text,text,uuid,text,text,text)'::regprocedure");
 assert.deepEqual(permissions,{definer:false,authenticated:true,anonymous:false});
});
test('dispute classification is signed, reversible and leaves provider facts and open tasks intact',async()=>{
 await monitor();const before=await scalar('select to_jsonb(c) v from ebay_return_cases c where id=$1',[id(100)]);
 await db.exec('set role authenticated');
 const mark=await classify('fair');assert.equal(mark.classification,'fair');assert.equal(mark.signer_name,'Operator');assert.ok(mark.version&&mark.recorded_at);
 assert.equal((await classify('fair')).version,mark.version,'retry is idempotent');
 assert.equal((await reviewQueue()).total,0);assert.equal((await reviewQueue('fair')).total,1);assert.equal((await reviewQueue('unfair')).total,0);
 assert.equal((await reviewQueue('all')).rows[0].dispute_review.version,mark.version);
 assert.deepEqual(await scalar('select to_jsonb(c) v from ebay_return_cases c where id=$1',[id(100)]),before);
 assert.equal(await scalar('select status v from ebay_return_tasks where id=$1',[id(200)]),'open');
 await assert.rejects(classify('unfair'),/Another worker classified/);
 const changed=await classify('unfair',mark.version);assert.equal((await reviewQueue('unfair')).total,1);
 await classify('unreviewed',changed.version);assert.equal((await reviewQueue()).total,1);
 assert.equal(await scalar('select count(*)::int v from customer_dispute_classifications'),3);
 await assert.rejects(db.exec('delete from customer_dispute_classifications'),/permission denied/);
});
test('classified linked request and case hide together, with correct counts before pagination',async()=>{
 await db.exec(`update ebay_return_cases set source_lane='case',ebay_return_id='C100';
 insert into ebay_return_cases(id,source_lane,issue_kind,ebay_return_id,status,ebay_status,order_id)
 values('${id(101)}','inquiry','request','C100','open','CLOSED','${id(10)}'),
 ('${id(102)}','payment_dispute','dispute','D102','open','OPEN','${id(10)}');`);
 const mark=await classify('unfair');assert.deepEqual(mark.family_ids,[id(100),id(101)]);
 assert.equal((await disputeReview(id(101))).version,mark.version);
 const queue=await reviewQueue('unreviewed','attention',1);assert.equal(queue.total,1);assert.equal(queue.rows[0].id,id(102));assert.equal(queue.counts.attention,1);assert.equal(queue.counts.request,0);
 assert.equal((await reviewQueue('unfair')).total,2);assert.equal((await reviewQueue('all')).total,3);
 assert.equal((await disputeReview(id(102))).classification,'unreviewed','same-order unrelated dispute stays independent');
 await classify('unreviewed',mark.version,id(101));assert.equal((await reviewQueue()).total,3);
});
test('dispute classification rejects unrelated returns, invalid choices and unauthorized access',async()=>{
 await assert.rejects(classify('approved'),/Choose Fair/);
 await db.exec("update ebay_return_cases set source_lane='return',issue_kind='return'");
 assert.equal((await disputeReview()).eligible,false);await assert.rejects(classify('fair'),/Select a dispute/);
 await db.exec("select set_config('test.access','no',false);set role authenticated");
 await assert.rejects(disputeReview(),/access required/);await assert.rejects(classify('unfair'),/access required/);
 assert.equal(await scalar('select count(*)::int v from customer_dispute_classifications'),0);
});
const manualArchive=async(accept=false,expected)=>scalar('select send_customer_issue_to_history($1,$2,$3) v',[id(100),JSON.stringify(expected||(await manualPlan()).cases),accept]);
async function monitor(extra=''){
 await db.exec(`insert into ebay_return_tasks(id,return_case_id,task_type,title,status,metadata)
 values('${id(200)}','${id(100)}','return_review','Check eBay','open','{"source":"ebay_return_api"}');${extra}`);
}
test('fully won case archives once, retires only its untouched monitor and preserves audit evidence',async()=>{
 await monitor();assert.equal((await preview()).ready,1);
 const result=await archive();assert.equal(result.archived,1);assert.equal(await status(),'closed');
 assert.equal(await scalar('select status v from ebay_return_tasks where id=$1',[id(200)]),'cancelled');
 assert.equal((await archive()).archived,0);
 assert.equal(await scalar("select count(*)::int v from ebay_return_events where payload->>'source'='customer_issue_finalized_history'"),1);
 const history=await scalar("select list_customer_issues('history','all','',0,30,'newest','all') v");assert.equal(history.total,1);
 assert.equal((await preview()).ready,0);
});
test('seller lost stays active even with full protection and paid reimbursement',async()=>{
 await db.exec(`update ebay_return_cases set raw_payload='{"ebayDetail":{"paymentDisputeId":"D100","resolution":{"reasonForClosure":"SELLER_LOST","protectionStatus":"FULLY_PROTECTED"}}}'`);
 assert.equal((await preview()).against_us,1);assert.equal((await archive()).archived,0);assert.equal(await status(),'open');
});
test('human follow-ups, employee completions awaiting review, deadlines and signed notes remain active',async()=>{
 await monitor();
 for(const change of ["assigned_to_user_id='"+id(1)+"'","status='completed_by_employee'","due_at=now()","latest_note='Needs further review'"]){
  await db.exec(`update ebay_return_tasks set assigned_to_user_id=null,status='open',due_at=null,latest_note=null;update ebay_return_tasks set ${change};`);
  assert.equal((await preview()).ready,0,change);assert.equal((await archive()).archived,0);
 }
 await db.exec(`update ebay_return_tasks set latest_note=null;insert into ebay_return_task_events(task_id,return_case_id,action,signed_by,notes) values('${id(200)}','${id(100)}','commented','${id(1)}','Still checking');`);
 assert.equal((await preview()).ready,0);
});
test('unknown, mismatched, open and pending appeal outcomes cannot archive',async()=>{
 for(const [s,raw] of [['CLOSED',{ebayDetail:{paymentDisputeId:'different',resolution:{reasonForClosure:'SELLER_WON'}}}],['CLOSED',{}],['OPEN',{ebayDetail:{paymentDisputeId:'D100',resolution:{reasonForClosure:'SELLER_WON'}}}],['CLOSED',{ebayDetail:{paymentDisputeId:'D100',resolution:{reasonForClosure:'SELLER_WON'},appealDetails:{appealStatus:'PENDING'}}}]]){
  await db.query('update ebay_return_cases set ebay_status=$1,raw_payload=$2',[s,JSON.stringify(raw)]);
  assert.equal((await archive()).archived,0);
 }
});
test('final review, stale sync and sync errors block the bulk action',async()=>{
 await db.exec(`insert into customer_return_reviews(return_case_id,status,reviewer_id,submitted_by,submission_note) values('${id(100)}','pending','${id(2)}','${id(1)}','Please review')`);
 assert.equal((await archive()).archived,0);
 await db.exec(`delete from customer_return_reviews;alter table ebay_return_cases disable trigger customer_issue_after_sync;update ebay_return_cases set synced_at=now()-interval '2 days';alter table ebay_return_cases enable trigger customer_issue_after_sync;`);
 assert.equal((await archive()).archived,0);
 await db.exec(`update ebay_return_cases set sync_error='Could not refresh'`);assert.equal((await archive()).archived,0);
});
test('returned packages require receipt and inspection; pending refunds and escalations are not final',async()=>{
 const raw={ebayReturnId:'D100',physicalReturnExpected:true,ebayDetail:{closeInfo:{returnCloseReason:'FULL_REFUNDED'}}};
 await db.query("update ebay_return_cases set source_lane='return',issue_kind='return',raw_payload=$1",[JSON.stringify(raw)]);
 await db.exec(`insert into ebay_return_items(return_case_id,order_id,order_line_id,item_title,expected_quantity,received_quantity,disposition) values('${id(100)}','${id(10)}','${id(11)}','Watch',1,0,'quarantine')`);
 assert.equal((await preview()).ready,0);
 await db.exec('update ebay_return_items set received_quantity=1');assert.equal((await archive()).archived,0);
 await db.exec("update ebay_return_items set disposition='received_no_restock'");assert.equal((await preview()).ready,1);
 raw.ebayDetail.refundInfo={actualRefundDetail:{refundStatus:'PENDING'}};
 await db.query('update ebay_return_cases set raw_payload=$1',[JSON.stringify(raw)]);assert.equal((await archive()).archived,0);
 delete raw.ebayDetail.refundInfo;raw.ebayDetail.closeInfo.returnCloseReason='ESCALATED';
 await db.query('update ebay_return_cases set raw_payload=$1',[JSON.stringify(raw)]);assert.equal((await archive()).archived,0);
});
test('buyer-closed inquiry can finish, but its escalated case loss blocks it',async()=>{
 await db.query("update ebay_return_cases set source_lane='inquiry',issue_kind='request',raw_payload=$1",[JSON.stringify({ebayDetail:{inquiryId:'D100',state:'CLOSED'}})]);
 assert.equal((await preview()).ready,1);
 await db.exec(`insert into ebay_return_cases(source_lane,issue_kind,ebay_return_id,status,ebay_status,synced_at,raw_payload) values('case','dispute','D100','open','CLOSED',now(),'{"ebayDetail":{"caseId":"D100","sellerOutcome":"LOSE"}}')`);
 assert.equal((await archive()).archived,0);
});
test('a successful sync archives eligible work and restores visibility when outcome changes',async()=>{
 await db.exec('update ebay_return_cases set synced_at=now()');assert.equal(await status(),'closed');
 await db.exec(`update ebay_return_cases set raw_payload='{"ebayDetail":{"paymentDisputeId":"D100","resolution":{"reasonForClosure":"SELLER_LOST"}}}',synced_at=now()`);
 assert.equal(await status(),'open');assert.equal((await preview()).against_us,1);
});
test('new closed imports with unfinished outcomes become active; old history is preserved',async()=>{
 await db.exec(`update ebay_return_cases set status='closed',raw_payload='{}',synced_at=now()`);assert.equal(await status(),'open');
 await db.exec(`update ebay_return_cases set history_managed=false,status='closed',raw_payload='{}',synced_at=now()`);assert.equal(await status(),'closed');
});
test('preview is not authority: new work added before clicking prevents archive',async()=>{
 assert.equal((await preview()).ready,1);await monitor("update ebay_return_tasks set assigned_to_user_id='"+id(1)+"';");
 assert.equal((await archive()).archived,0);assert.equal(await status(),'open');
});
test('older manual close APIs cannot bypass unfinished-work and adverse-outcome guards',async()=>{
 await monitor("update ebay_return_tasks set assigned_to_user_id='"+id(1)+"';");
 const version=await scalar('select updated_at v from ebay_return_cases where id=$1',[id(100)]);
 await assert.rejects(scalar('select close_resolved_customer_issue($1,$2,$3,true,null) v',[id(100),version,'[]']),/Internal work is unfinished/);
 await db.exec(`update ebay_return_cases set raw_payload='{"ebayDetail":{"paymentDisputeId":"D100","resolution":{"reasonForClosure":"SELLER_LOST"}}}'`);
 await assert.rejects(scalar('select finish_customer_issue($1,$2) v',[id(100),'No more work']),/Decided against us/);
});
test('only administrators can use bulk preview/archive; internal helpers are not callable',async()=>{
 await db.exec("select set_config('test.admin','no',false);set role authenticated");
 await assert.rejects(preview(),/Administrator/);await assert.rejects(archive(),/Administrator/);
 await assert.rejects(scalar('select send_customer_issue_to_history($1,$2,true) v',[id(100),'[]']),/Administrator/);
 await assert.rejects(scalar('select archive_finalized_customer_issue_internal($1,true) v',[id(100)]),/permission denied/);
});
test('a decision against us can be explicitly accepted as fair without automatic bulk archiving',async()=>{
 await monitor();await db.exec(`update ebay_return_cases set raw_payload='{"ebayDetail":{"paymentDisputeId":"D100","resolution":{"reasonForClosure":"SELLER_LOST"}}}'`);
 assert.equal((await preview()).ready,0);assert.equal((await manualPlan()).allowed,true);assert.equal((await manualPlan()).accept_decision,true);
 await assert.rejects(manualArchive(false),/Review and accept/);assert.equal(await status(),'open');
 assert.equal((await manualArchive(true)).archived,1);assert.equal(await status(),'closed');
 assert.equal(await scalar("select payload->>'decision_accepted_as_fair' v from ebay_return_events where payload->>'source'='customer_issue_manual_history'"),'true');
 await db.exec('update ebay_return_cases set synced_at=now()');assert.equal(await status(),'closed','unchanged lost outcome stays in History after explicit acceptance');
});
test('one click archives the entire linked issue; an unrelated issue on the same order remains active',async()=>{
 await db.exec(`update ebay_return_cases set source_lane='inquiry',issue_kind='request',raw_payload='{"ebayDetail":{"inquiryId":"D100","state":"CLOSED","inquiryDetails":{"escalationDate":{"value":"2026-10-29"}}}}';
 insert into ebay_return_cases(id,source_lane,issue_kind,ebay_return_id,status,ebay_status,synced_at,raw_payload) values
 ('${id(101)}','case','dispute','D100','open','CLOSED',now(),'{"ebayDetail":{"caseId":"D100","sellerOutcome":"LOSE"}}'),
 ('${id(102)}','case','dispute','OTHER','open','CLOSED',now(),'{"ebayDetail":{"caseId":"OTHER","sellerOutcome":"LOSE"}}');`);
 await db.exec(`update ebay_return_cases set order_id='${id(10)}'`);
 const plan=await manualPlan();assert.equal(plan.case_count,2);assert.equal(plan.accept_decision,true);assert.equal(plan.allowed,true);
 assert.equal((await manualArchive(true)).archived,2);assert.equal(await status(),'closed');
 assert.equal(await scalar('select status v from ebay_return_cases where id=$1',[id(101)]),'closed');
 assert.equal(await scalar('select status v from ebay_return_cases where id=$1',[id(102)]),'open');
 await db.exec('update ebay_return_cases set synced_at=now()');assert.equal(await status(),'closed');
});
test('new information returns an archived closed case and remains visible until reviewed again',async()=>{
 await manualArchive();await db.exec("update ebay_return_cases set raw_payload=raw_payload||'{\"syncedAt\":\"poll time changed\"}',synced_at=now()");
 assert.equal(await status(),'closed','poll time alone is not new activity');
 await db.exec(`update ebay_return_cases set raw_payload=jsonb_set(raw_payload,'{ebayDetail,note}','"New evidence received"'),synced_at=now()`);
 assert.equal(await status(),'open');assert.equal((await preview()).checks[id(100)].update_pending,true);
 await db.exec('update ebay_return_cases set synced_at=now()');assert.equal(await status(),'open','automatic cleanup must not hide the new update');
 await manualArchive();assert.equal(await status(),'closed');assert.equal(await scalar('select history_update_pending v from ebay_return_cases where id=$1',[id(100)]),false);
});
test('new case message returns the record immediately; historical message imports do not',async()=>{
 await manualArchive();await db.exec(`insert into ebay_return_messages(return_case_id,direction,message_body,sent_at) values('${id(100)}','inbound','Old message',now()-interval '1 day')`);
 assert.equal(await status(),'closed');
 await db.exec(`insert into ebay_return_messages(return_case_id,direction,message_body,sent_at) values('${id(100)}','inbound','New buyer update',now()+interval '1 second')`);
 assert.equal(await status(),'open');assert.equal(await scalar('select history_update_pending v from ebay_return_cases where id=$1',[id(100)]),true);
});
test('manual acceptance requires a fresh case and task snapshot',async()=>{
 const plan=await manualPlan();await monitor("update ebay_return_tasks set assigned_to_user_id='"+id(1)+"';");
 await assert.rejects(manualArchive(true,plan.cases),/issue or its tasks changed/);
 const withTasks=await manualPlan();await db.exec("update ebay_return_tasks set latest_note='New employee information'");
 await assert.rejects(manualArchive(true,withTasks.cases),/issue or its tasks changed/);
 const fresh=await manualPlan();await db.exec("update ebay_return_cases set item_title='Changed since preview'");
 await assert.rejects(manualArchive(true,fresh.cases),/issue or its tasks changed/);assert.equal(await status(),'open');
});

test('accepting a fair decision resolves every linked task with actor, time, reason and preserved notes',async()=>{
 await db.exec(`update ebay_return_cases set source_lane='inquiry',issue_kind='request',raw_payload='{"ebayDetail":{"inquiryId":"D100","state":"CLOSED","inquiryDetails":{"escalationDate":{"value":"2026-10-29"}}}}';
 insert into ebay_return_cases(id,source_lane,issue_kind,ebay_return_id,status,ebay_status,synced_at,raw_payload) values
 ('${id(101)}','case','dispute','D100','open','CLOSED',now(),'{"ebayDetail":{"caseId":"D100","sellerOutcome":"LOSE"}}'),
 ('${id(102)}','case','dispute','OTHER','open','CLOSED',now(),'{"ebayDetail":{"caseId":"OTHER","sellerOutcome":"LOSE"}}');
 update ebay_return_cases set order_id='${id(10)}';
 insert into ebay_return_tasks(id,return_case_id,task_type,title,status,assigned_to_user_id,created_by,resolution_notes,latest_note) values
 ('${id(200)}','${id(100)}','follow_up','Call eBay','assigned','${id(2)}','${id(1)}','Earlier resolution note','Keep employee note'),
 ('${id(201)}','${id(101)}','question','Review escalation','completed_by_employee','${id(2)}','${id(1)}',null,null),
 ('${id(202)}','${id(102)}','follow_up','Unrelated issue','assigned','${id(2)}','${id(1)}',null,null),
 ('${id(203)}','${id(100)}','follow_up','Already done','resolved','${id(2)}','${id(1)}','Already resolved',null);`);
 const plan=await manualPlan();assert.equal(plan.allowed,true);assert.equal(plan.task_count,2);assert.equal(plan.accept_decision,true);
 assert.equal((await archive()).archived,0,'automatic cleanup cannot close employee tasks');
 await assert.rejects(manualArchive(false),/Review and accept/);
 const result=await manualArchive(true);assert.equal(result.archived,2);assert.equal(result.closed_tasks,2);
 assert.deepEqual(result.closed_task_ids,[id(200),id(201)]);
 const tasks=(await db.query('select * from ebay_return_tasks order by id')).rows;
 for(const t of tasks.slice(0,2)){
  assert.equal(t.status,'resolved');assert.equal(t.resolved_by,id(1));assert.equal(t.resolved_by_email,'operator@example.test');assert.ok(t.resolved_at);
  assert.match(t.resolution_notes,/Decision reviewed and accepted as fair/);assert.equal(t.metadata.decision_accepted_as_fair,true);
 }
 assert.match(tasks[0].resolution_notes,/Earlier resolution note/);assert.equal(tasks[0].latest_note,'Keep employee note');
 assert.equal(tasks[2].status,'assigned');assert.equal(tasks[3].resolution_notes,'Already resolved');
 const events=(await db.query("select * from ebay_return_task_events where payload->>'source'='customer_issue_manual_history' order by task_id")).rows;
 assert.equal(events.length,2);for(const e of events){assert.equal(e.action,'resolved');assert.equal(e.signed_by,id(1));assert.ok(e.created_at);assert.equal(e.payload.decision_accepted_as_fair,true);assert.deepEqual(e.payload.issue_case_ids,[id(100),id(101)]);}
 assert.equal(events[0].payload.previous_task.status,'assigned');assert.equal(events[0].payload.previous_task.resolution_notes,'Earlier resolution note');
 await db.exec('update ebay_return_cases set synced_at=now()');assert.equal(await status(),'closed','task closeout belongs to the saved snapshot');
 await assert.rejects(manualArchive(true,plan.cases),/issue or its tasks changed/);
 const archivedPlan=await scalar('select customer_issue_manual_history_check(c) v from ebay_return_cases c where id=$1',[id(100)]);
 assert.equal((await manualArchive(true,archivedPlan.cases)).archived,0);
 assert.equal(await scalar("select count(*)::int v from ebay_return_task_events where payload->>'source'='customer_issue_manual_history'"),2);
 await db.exec(`insert into ebay_return_messages(return_case_id,direction,message_body,sent_at) values('${id(100)}','inbound','New buyer update',now()+interval '1 second')`);
 assert.equal(await status(),'open');assert.equal(await scalar('select status v from ebay_return_tasks where id=$1',[id(200)]),'resolved','new information does not silently undo signed task closures');
});

test('a finalized favorable decision with employee tasks requires explicit acceptance too',async()=>{
 await monitor("update ebay_return_tasks set assigned_to_user_id='"+id(1)+"';");
 const plan=await manualPlan();assert.equal(plan.allowed,true);assert.equal(plan.against_us,false);assert.equal(plan.accept_decision,true);
 await assert.rejects(manualArchive(false),/Review and accept/);assert.equal((await archive()).archived,0);
 assert.equal((await manualArchive(true)).closed_tasks,1);
 assert.doesNotMatch(await scalar('select resolution_notes v from ebay_return_tasks where id=$1',[id(200)]),/accepted as fair/);
 assert.equal(await scalar("select metadata->>'decision_accepted_as_fair' v from ebay_return_tasks where id=$1",[id(200)]),'false');
});

test('successful appeal supersedes the original buyer win and is shared with its exact inquiry',async()=>{
 const raw={ebayDetail:{caseId:'D100',sellerOutcome:'WIN',buyerOutcome:'WIN',caseContentOnHold:false,
  appealDetails:{appealStatus:'GRANTED',appealStatusEnum:'SELLER_RECOUPED_BUYER_APPEALED',appealDate:{value:'2026-10-31T19:34:23Z'},appealRefundAmount:{value:480,currency:'USD'}},
  caseHistoryDetails:{history:[{actor:'CSR',action:'Claim was resolved.',date:{value:'2026-10-23T17:37:07Z'}},{actor:'CSR',action:'Appeal has been closed.',date:{value:'2026-10-31T20:36:27Z'}}]}}};
 await db.query("update ebay_return_cases set source_lane='case',issue_kind='request',raw_payload=$1 where id=$2",[JSON.stringify(raw),id(100)]);
 await db.query("insert into ebay_return_cases(id,source_lane,issue_kind,ebay_return_id,status,ebay_status,synced_at,raw_payload) values($1,'inquiry','request','D100','open','CLOSED',now(),$2)",[id(101),JSON.stringify({ebayDetail:{inquiryId:'D100',state:'CLOSED',inquiryDetails:{escalationDate:{value:'2026-10-23'}}}})]);
 const summary=()=>scalar('select customer_issue_outcome_summary($1) v',[id(100)]);
 const result=await summary();assert.equal(result.label,'Appeal won');assert.equal(result.outcome,'final');
 assert.equal(result.appeal.reimbursed_amount,480);assert.equal(result.appeal.closed_at,'2026-10-31T20:36:27Z');
 assert.equal((await scalar('select customer_issue_outcome_summary($1) v',[id(101)])).case_id,id(100));
 assert.equal((await manualPlan()).against_us,false);
 await markReview();const packet=await scalar('select customer_issue_ebay_review_packet($1) v',[id(100)]);
 assert.equal(packet.members.find(m=>m.case.id===id(100)).provider_outcome.appeal.reimbursed_amount,480);
 await monitor("update ebay_return_tasks set assigned_to_user_id='"+id(1)+"';");
 assert.equal((await archive()).archived,0,'winning an appeal must not silently close employee work');
 for(const patch of [{appealStatus:'PENDING'},{appealStatus:'OTHER',appealStatusEnum:'SELLER_APPEALED',appealRefundAmount:null}]){
  const pending=structuredClone(raw);pending.ebayDetail.appealDetails={...raw.ebayDetail.appealDetails,...patch};pending.ebayDetail.caseHistoryDetails.history=[];
  await db.query('update ebay_return_cases set raw_payload=$1 where id=$2',[JSON.stringify(pending),id(100)]);
  assert.equal((await summary()).outcome,'unfinished');assert.equal((await manualPlan()).allowed,false);
 }
 const wrong=structuredClone(raw);wrong.ebayDetail.caseId='another-case';
 await db.query('update ebay_return_cases set raw_payload=$1 where id=$2',[JSON.stringify(wrong),id(100)]);
 assert.equal((await summary()).outcome,'unknown');assert.equal((await summary()).appeal,null);
 const buyer=structuredClone(raw);buyer.ebayDetail.sellerOutcome='LOSE';buyer.ebayDetail.appealDetails.appealRefundAmount={value:0,currency:'USD'};
 await db.query('update ebay_return_cases set raw_payload=$1 where id=$2',[JSON.stringify(buyer),id(100)]);
 assert.equal((await summary()).outcome,'against_us','GRANTED alone may be a buyer appeal');
 assert.equal((await summary()).appeal.reimbursed_amount,null);
});

test('accepting a decision closes tasks only after eBay and receiving work is finalized',async()=>{
 await monitor("update ebay_return_tasks set assigned_to_user_id='"+id(1)+"';");
 await db.exec(`insert into customer_return_reviews(return_case_id,status,reviewer_id,submitted_by,submission_note) values('${id(100)}','pending','${id(2)}','${id(1)}','Please review')`);
 await assert.rejects(manualArchive(true),/Final review is unfinished/);
 await db.exec(`delete from customer_return_reviews;update ebay_return_cases set ebay_status='OPEN'`);
 await assert.rejects(manualArchive(true),/Still open on eBay/);
 await db.exec(`update ebay_return_cases set ebay_status='CLOSED',status='needs_review'`);
 await assert.rejects(manualArchive(true),/Return inspection is unfinished/);
 assert.equal(await scalar('select status v from ebay_return_tasks where id=$1',[id(200)]),'open');
 assert.equal(await scalar('select count(*)::int v from ebay_return_task_events'),0);
});

const markReview=(caseId=id(100))=>scalar('select save_customer_issue_ebay_review($1,$2) v',[caseId,'mark']);
test('review packet retains carrier history with author and exact-order label evidence',async()=>{
 await markReview();await db.exec(`update ebay_return_cases set order_id='${id(10)}';insert into ebay_order_label_events(order_ids,order_line_ids,action,label_metadata) values(array['${id(10)}'::uuid],array['${id(11)}'::uuid],'attached','{"trackingNumber":"940001234567890"}')`);
 const args=[id(100),'940001234567890','outbound','USPS','Delivered\nOctober 5, 2026 11:44 AM','https://tools.usps.com/tracking/940001234567890'];
 const save=()=>scalar('select save_customer_issue_tracking_history($1,$2,$3,$4,$5,$6) v',args);
 const saved=await save();assert.equal(saved.captured_by,id(1));assert.equal(saved.captured_by_name,'Operator');
 const packet=await scalar('select customer_issue_ebay_review_packet($1) v',[id(100)]);assert.equal(packet.tracking_history[0].history_text,args[4]);assert.equal(packet.members[0].label_events[0].label_metadata.trackingNumber,args[1]);assert.equal(packet.members[0].order_line_count,1);
 args[5]='https://example.com/not-the-carrier';await assert.rejects(save(),/official tracking link/);args[5]='https://tools.usps.com/tracking/940001234567890';
 await db.exec("select set_config('test.access','no',false);set role authenticated");await assert.rejects(save(),/Customer issues access/);await assert.rejects(db.exec('delete from customer_issue_tracking_history'),/permission denied/);
});
test('review pile persists one linked issue, does not change case/task state, and preserves positions on removal',async()=>{
 await db.exec(`update ebay_return_cases set source_lane='inquiry',issue_kind='request',raw_payload='{"ebayDetail":{"inquiryId":"D100","state":"CLOSED"}}';
 insert into ebay_return_cases(id,source_lane,issue_kind,ebay_return_id,status,ebay_status,synced_at,raw_payload) values('${id(101)}','case','dispute','D100','open','CLOSED',now(),'{"ebayDetail":{"caseId":"D100","sellerOutcome":"LOSE"}}')`);
 await monitor();const first=await markReview();const again=await markReview(id(101));assert.equal(first.case_id,id(101));assert.equal(first.version,again.version);
 const listed=await scalar('select list_customer_issue_ebay_reviews() v');assert.equal(listed.length,1);assert.deepEqual(listed[0].case_ids.sort(),[id(100),id(101)]);assert.equal(await status(),'open');
 assert.equal(await scalar('select status v from ebay_return_tasks where id=$1',[id(200)]),'open');
 const saved=await scalar('select save_customer_issue_ebay_review($1,$2,$3,$4,$5) v',[id(100),'save','Our evidence supports delivery.','Reconsider the decision.',first.version]);
 assert.equal(saved.position,'Our evidence supports delivery.');assert.equal(saved.position_updated_by,id(1));assert.ok(saved.position_updated_at);
 await assert.rejects(scalar('select save_customer_issue_ebay_review($1,$2,$3,$4,$5) v',[id(100),'save','Overwrite','',first.version]),/changed by someone else/);
 await scalar('select save_customer_issue_ebay_review($1,$2,null,null,$3) v',[id(101),'remove',saved.version]);assert.equal((await scalar('select list_customer_issue_ebay_reviews() v')).length,0);
 const restored=await markReview();assert.equal(restored.position,saved.position);assert.equal(restored.position_updated_at,saved.position_updated_at);
 assert.equal(await scalar('select count(*)::int v from customer_issue_ebay_review_events'),4);
});
test('later eBay escalation keeps an existing review entry and position',async()=>{
 await db.exec(`update ebay_return_cases set source_lane='inquiry',issue_kind='request',raw_payload='{"ebayDetail":{"inquiryId":"D100","state":"CLOSED"}}'`);
 const first=await markReview();assert.equal(first.case_id,id(100));
 await db.exec(`insert into ebay_return_cases(id,source_lane,issue_kind,ebay_return_id,status,ebay_status,synced_at,raw_payload) values('${id(101)}','case','dispute','D100','open','CLOSED',now(),'{"ebayDetail":{"caseId":"D100","sellerOutcome":"LOSE"}}')`);
 assert.equal((await markReview(id(101))).case_id,id(100));assert.equal((await scalar('select list_customer_issue_ebay_reviews() v')).length,1);
});
test('review packet contains all saved messages beyond the panel limit and no other buyer conversation',async()=>{
 await markReview();await db.exec(`update ebay_return_cases set buyer_username='buyer-a',order_number='01-ORDER',order_id='${id(10)}';
 insert into ebay_return_messages(return_case_id,direction,message_body,sent_at,message_status) select '${id(100)}','inbound','Message '||g,now()-g*interval '1 minute','imported' from generate_series(1,620) g;
 insert into ebay_return_messages(return_case_id,direction,message_body,sent_at,message_status) values('${id(100)}','internal','Private internal message',now(),'sent');
 insert into ebay_conversations(id,other_party_username,conversation_type,reference_id) values('${id(700)}','buyer-a','FROM_MEMBERS','01-ORDER'),('${id(701)}','buyer-b','FROM_MEMBERS','OTHER');
 insert into ebay_conversation_messages(id,conversation_id,direction,message_body,created_at_ebay) values('${id(710)}','${id(700)}','outbound','Our order response',now()),('${id(711)}','${id(701)}','inbound','Unrelated',now());`);
 const packet=await scalar('select customer_issue_ebay_review_packet($1) v',[id(100)]);assert.equal(packet.members.length,1);assert.equal(packet.members[0].case_messages.length,620);assert.equal(packet.members[0].buyer_messages.length,1);assert.equal(packet.members[0].buyer_messages[0].message_body,'Our order response');
});
test('review writes and report reads require an authenticated staff session',async()=>{
 await markReview();await assert.rejects(scalar('select save_customer_issue_ebay_review($1,null,$2,$3,null) v',[id(100),'Overwrite without version','Request']),/valid review action/);
 await db.exec("select set_config('test.access','no',false);set role authenticated");
 await assert.rejects(markReview(),/Customer issues access/);await assert.rejects(scalar('select list_customer_issue_ebay_reviews() v'),/Customer issues access/);await assert.rejects(scalar('select customer_issue_ebay_review_packet($1) v',[id(100)]),/Customer issues access/);
 await assert.rejects(db.exec(`insert into customer_issue_ebay_reviews(case_id) values('${id(100)}')`),/permission denied/);
});

test('administrator review override is audited and remains in History after provider updates',async()=>{
 const raw={ebayReturnId:'D100',ebayDetail:{returnId:'D100',refundInfo:{actualRefundDetail:{refundStatus:'SUCCESS',actualRefund:{totalAmount:{value:'100.00'}}}}}};
 await db.query("update ebay_return_cases set source_lane='return',issue_kind='return',raw_payload=$1,status='needs_review'",[JSON.stringify(raw)]);
 await db.exec(`insert into customer_return_reviews(return_case_id,status,reviewer_id,submitted_by,submission_note) values('${id(100)}','pending','${id(2)}','${id(1)}','Please review')`);
 const args=()=>db.query('select c.updated_at::text as updated_at,r.version from ebay_return_cases c join customer_return_reviews r on r.return_case_id=c.id where c.id=$1',[id(100)]).then(x=>[id(100),x.rows[0].updated_at,'[]',x.rows[0].version,true]);
 const call=async()=>scalar('select override_customer_issue_review($1,$2,$3,$4,$5) v',await args());
 await assert.rejects(call(),/Only an authorized administrator/);
 await db.exec(`select set_config('test.actor','${id(2)}',false);select set_config('test.email','yairensoto@gmail.com',false);`);
 const previous=await args();
 await db.exec('set role authenticated');
 await assert.rejects(()=>scalar('select override_customer_issue_review($1,$2,$3,$4,$5) v',[...previous.slice(0,4),false]),/Confirm/);
 const result=await scalar('select override_customer_issue_review($1,$2,$3,$4,$5) v',previous);
 assert.equal(result.status,'closed');
 await db.exec('reset role');
 const stamp=await scalar('select review_override_at::text v from ebay_return_cases where id=$1',[id(100)]);
 assert.ok(stamp);
 assert.equal(await scalar('select status v from customer_return_reviews where return_case_id=$1',[id(100)]),'approved');
 assert.equal(await scalar("select payload->>'previous_status' v from ebay_return_events where action='review_override_archive'"),'needs_review');
 assert.equal(await scalar("select signed_by_email v from ebay_return_events where action='review_override_archive'"),'yairensoto@gmail.com');
 assert.deepEqual(await scalar('select raw_payload v from ebay_return_cases where id=$1',[id(100)]),raw);
 await db.exec("update ebay_return_cases set status='open',closed_at=null,history_update_pending=true,ebay_status='OPEN',provider_action_required=true,synced_at=now()");
 await db.exec(`select reconcile_customer_issue_action('${id(100)}');select reopen_customer_issue_for_update('${id(100)}','provider update');`);
 assert.equal(await status(),'closed');
 assert.equal(await scalar('select review_override_at::text v from ebay_return_cases where id=$1',[id(100)]),stamp);
 assert.equal(await scalar('select history_update_pending v from ebay_return_cases where id=$1',[id(100)]),false);
 assert.equal(await scalar("select count(*)::int v from ebay_return_tasks where status not in ('resolved','cancelled','closed','approved_by_admin')"),0);
 assert.equal(await scalar("select count(*)::int v from ebay_return_events where action='review_override_archive'"),1);
});
