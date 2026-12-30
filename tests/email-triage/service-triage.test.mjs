import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {test, before, beforeEach, after} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {runServiceTriage} from '../../supabase/functions/_shared/ebay-service-triage.ts';

const db = new PGlite();
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const chat = id(1), seller = id(2), staff = id(3);
const migration = file => readFile(new URL('../../supabase/migrations/' + file + '.sql',import.meta.url),'utf8');
const rows = async (sql,args=[]) => (await db.query(sql,args)).rows;
const first = async (sql,args) => (await rows(sql,args))[0];
const mailbox = async (importantOnly=false,teamReadState='all',limit=10) =>
  (await first("select get_ebay_canonical_mailbox_v2($1,0,'all','{}',$2,'{}') as inbox",[limit,{importantOnly,teamReadState}])).inbox;
const state = () => first('select * from ebay_triage_state where conversation_id=$1',[chat]);
const logs = () => rows('select * from ebay_triage_actions order by id');
const receipts = () => rows('select * from ebay_triage_receipts order by started_at');
const client = {async rpc(name,args){
  const params=Object.keys(args).map((key,i)=>key+' => $'+(i+1));
  const result=await first('select '+name+'('+params.join(',')+') as result',Object.values(args));
  return {data:result.result};
}};
const run = () => runServiceTriage(client,'thread');
const env = { EBAY_CLIENT_ID:'fixture', EBAY_CLIENT_SECRET:'fixture', EBAY_REFRESH_TOKEN:'fixture',
  EBAY_ENV:'sandbox', EBAY_SELLER_USERNAME:'seller', OPENAI_API_KEY:'fixture' };
const originals={fetch:globalThis.fetch,Deno:globalThis.Deno,now:Date.now};
const friday='2026-03-07T00:00:00Z'; // Friday 19:00 EST
let now, sends, inputs, verdict, sendResponse, onModel, oauthOk, modelOk, nextId;
async function clock(iso){
  now=Date.parse(iso);
  await db.query("select set_config('fixture.stamp',$1,false)",[iso]);
}
async function message(body,{at=new Date(now).toISOString(),from='buyer',direction='inbound',meta={},conversation=chat,provider='m'+nextId}={}){
  const key=id(nextId++);
  await db.query(`insert into ebay_conversation_messages(id,conversation_id,ebay_conversation_id,conversation_type,
    seller_account_id,ebay_message_id,direction,direction_confidence,sender_username,recipient_username,
    message_body,message_body_preview,created_at_ebay,created_at,raw_message_metadata,is_read)
    values($1,$2,'thread','FROM_MEMBERS',$3,$4,$5,'strong',$6,$7,$8,left($8,240),$9,fixture_now(),$10,false)`,
    [key,conversation,seller,provider,direction,from,direction==='inbound'?'seller':'buyer',body,at,meta]);
  return key;
}

before(async()=>{
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select '${staff}'::uuid$$;
    create function auth.role() returns text language sql stable as $$select 'authenticated'::text$$;
    create function can_access_email_triage() returns boolean language sql stable as $$select current_setting('fixture.access',true)='yes'$$;
    create function can_manage_inventory() returns boolean language sql stable as $$select true$$;
    create function fixture_now() returns timestamptz language sql stable as $$select current_setting('fixture.stamp')::timestamptz$$;
    create table team_tasks(id uuid default gen_random_uuid(),metadata jsonb,status text,priority text,title text,due_at timestamptz);
    create table ebay_order_tasks(like team_tasks including defaults);
    create table ebay_message_sync_runs(id uuid primary key,run_type text);
    create table customer_followups(kind text,source_context jsonb,channel text,status text,priority text,title text,due_at timestamptz);
    create table ebay_message_send_attempts(id uuid primary key,conversation_id uuid,target_message_id uuid,attempt_status text,created_at timestamptz);
  `);
  await db.exec(await readFile(new URL('../fixtures/mailbox-date-filter-schema.sql',import.meta.url),'utf8'));
  await db.exec(`alter table ebay_conversations add primary key(id);
    alter table ebay_conversation_messages add primary key(id), alter column id set default gen_random_uuid(),
      alter column created_at set default fixture_now(),
      add unique(seller_account_id,conversation_type,ebay_conversation_id,ebay_message_id);
    alter table ebay_message_team_reads add primary key(message_id);
    grant select on all tables in schema public to authenticated;
    grant usage on schema auth to authenticated;`);
  const counts=await migration('20261008012000_email_triage_bulk_task_counts');
  await db.exec(counts.slice(counts.indexOf('create function'),counts.indexOf('do $migration$')));
  await db.exec(await migration('20261013190000_mailbox_date_read_filters'));
  await clock(friday);
  // Freeze the database and Edge clocks together. The production RPCs accept no time parameter.
  await db.exec((await migration('20261221120000_ebay_service_triage')).replace(/\b(?:clock_timestamp|now)\(\)/g,'public.fixture_now()'));
  await db.exec(await migration('20261221121000_ebay_triage_important_mailbox'));
  globalThis.Deno={env:{get:key=>env[key]}};
  Date.now=()=>now;
  globalThis.fetch=async(url,options)=>{
    if(url==='https://api.openai.com/v1/responses'){
      const body=JSON.parse(options.body);
      inputs.push(JSON.parse(body.input[1].content[0].text));
      assert.equal(body.text.format.strict,true);
      if(onModel)await onModel();
      return Response.json({output_text:JSON.stringify(verdict)},{status:modelOk?200:429});
    }
    if(url==='https://api.sandbox.ebay.com/identity/v1/oauth2/token')return Response.json({access_token:'fixture'},{status:oauthOk?200:503});
    assert.equal(url,'https://api.sandbox.ebay.com/commerce/message/v1/send_message');
    sends.push(JSON.parse(options.body));
    return sendResponse();
  };
});
after(async()=>{
  Date.now=originals.now;globalThis.fetch=originals.fetch;globalThis.Deno=originals.Deno;
  await db.close();
});
beforeEach(async()=>{
  await clock(friday);
  sends=[];inputs=[];nextId=100;onModel=null;oauthOk=true;modelOk=true;
  verdict={sender:'customer',category:'routine',actionRequired:false,urgent:false,reason:'Simple product question'};
  sendResponse=()=>Response.json({messageId:'ack'+sends.length,createdDate:new Date(now).toISOString()},{status:201});
  await db.exec(`reset role;set fixture.access='yes';
    truncate ebay_triage_actions,ebay_triage_receipts,ebay_triage_state,ebay_conversations,ebay_seller_accounts,ebay_conversation_messages,
      ebay_conversation_classifications,ebay_message_team_reads,ebay_message_send_attempts,team_tasks,ebay_order_tasks,customer_followups;
    insert into ebay_seller_accounts (id,seller_username,account_key,environment,status) values('${seller}','seller','sandbox:seller','sandbox','active');
    insert into ebay_conversations(id,seller_account_id,ebay_conversation_id,conversation_type,other_party_username,unread_count,local_read_state)
      values('${chat}','${seller}','thread','FROM_MEMBERS','buyer',1,'unread');`);
});

test('Eastern boundaries and one continuous weekend in both daylight-saving transitions',async()=>{
  for(const [at,opening] of [
    ['2026-01-05T14:59:59Z','2026-01-05T15:00Z'],['2026-01-05T15:00Z',null],
    ['2026-01-05T23:59:59Z',null],['2026-01-06T00:00Z','2026-01-06T15:00Z'],
    ['2026-06-01T13:59:59Z','2026-06-01T14:00Z'],['2026-06-01T14:00Z',null],
    ['2026-06-01T22:59:59Z',null],['2026-06-01T23:00Z','2026-06-02T14:00Z'],
    ...[friday,'2026-03-07T17:00Z','2026-03-08T06:59Z','2026-03-08T07:01Z','2026-03-09T13:59Z'].map(t=>[t,'2026-03-09T14:00Z']),
    ...['2026-10-30T23:00Z','2026-11-01T05:30Z','2026-11-01T06:30Z','2026-11-02T14:59Z'].map(t=>[t,'2026-11-02T15:00Z']),
  ]){
    const row=await first('select ebay_triage_reopens_at($1) as at',[at]);
    assert.equal(row.at?.toISOString()??null,opening?new Date(opening).toISOString():null,at);
  }
});

test('sender scope uses the eBay thread type before calculating read and Important counts across pages',async()=>{
  await message('eBay sent me this. Can you help?');
  await message('Thanks for reaching out',{direction:'outbound',from:'seller'});
  for(const n of [4,5,6]){
    await db.query(`insert into ebay_conversations(id,seller_account_id,ebay_conversation_id,conversation_type,other_party_username)
      values($1,$2,$3,'FROM_EBAY','eBay')`,[id(n),seller,'notice'+n]);
    await db.query(`insert into ebay_conversation_messages(id,conversation_id,seller_account_id,conversation_type,ebay_message_id,
      ebay_conversation_id,direction,sender_username,message_body_preview,created_at_ebay)
      values($1,$2,$3,'FROM_EBAY',$4,$5,'platform','eBay','Customer order update',fixture_now())`,
      [id(n+10),id(n),seller,'p'+n,'notice'+n]);
    await db.query('select set_ebay_triage_importance($1,true)',[id(n)]);
  }
  await db.query('insert into ebay_message_team_reads(message_id,is_read) values($1,true)',[id(14)]);
  const list=async(source,teamReadState,importantOnly=false,offset=0)=>
    (await first("select get_ebay_canonical_mailbox_v2(1,$1,'all','{}',$2,$3) inbox",
      [offset,{teamReadState,importantOnly,activityDate:'2026-03-06'},{sourceTypes:[source]}])).inbox;
  const notices=await list('platform_notification','unread');
  assert.deepEqual(notices.read_counts,{all:3,unread:2,read:1,important:2});
  assert.equal(notices.matching_total,2);
  const next=await list('platform_notification','unread',false,notices.next_offset);
  assert.deepEqual([notices.conversations[0].id,next.conversations[0].id].sort(),[id(5),id(6)]);
  assert.equal((await list('platform_notification','read')).conversations[0].id,id(4));
  assert.equal((await list('platform_notification','all',true)).matching_total,3);
  const customers=await list('member_message','unread');
  assert.deepEqual(customers.read_counts,{all:1,unread:1,read:0,important:0});
  assert.equal(customers.conversations[0].id,chat);
  assert.equal((await list('member_message','read')).matching_total,0);
});

test('a verified buyer gets only the fixed receipt, preserving unread state, the task and inbox preview across sync',async()=>{
  const inbound=await message('Can you check my tracking?');
  await db.query("insert into team_tasks(metadata,status,priority,title) values($1,'assigned','normal','Check shipment')",[{source:'ebay_conversation_message',conversation_id:chat}]);
  await Promise.all([run(),run(),run()]);
  assert.deepEqual(sends,[{conversationId:'thread',messageText:'Thank you for reaching out to OG Jewelers! Our customer service team is available Monday through Friday, from 10:00 AM to 7:00 PM Eastern Time. We have received your message and will get back to you as soon as possible during our regular business hours. We appreciate your patience and look forward to assisting you.',emailCopyToSender:false}]);
  assert.equal(inputs.length,1);
  assert.equal(inputs[0].tasks[0].open,true);
  assert.equal((await receipts())[0].status,'sent');
  assert.equal((await first('select status from team_tasks')).status,'assigned');
  assert.deepEqual(await rows('select * from ebay_message_send_attempts'),[]);
  assert.deepEqual(await rows('select * from ebay_message_team_reads'),[]);
  assert.equal((await first('select is_read from ebay_conversation_messages where id=$1',[inbound])).is_read,false);
  await db.exec("update ebay_conversation_messages set raw_message_metadata='{}'; update ebay_conversations set latest_message_id='ack1',provider_read_state='read',unread_count=0,local_read_state='read'");
  assert.equal((await first("select is_automated_ack from ebay_conversation_messages where ebay_message_id='ack1'")).is_automated_ack,true);
  const inbox=await mailbox(true);
  assert.equal(inbox.matching_total,1);
  assert.equal(inbox.conversations[0].triage.ack_pending,true);
  assert.equal(inbox.conversations[0].local_read_state,'unread');
  assert.equal(inbox.conversations[0].unread_count,1);
  assert.equal(inbox.conversations[0].latest_message_preview,'Can you check my tracking?');
  assert.deepEqual(inbox.read_counts,{all:1,important:1,read:0,unread:1});
  assert.equal((await mailbox(false,'unread')).matching_total,1);
  assert.deepEqual((await logs()).map(e=>e.action),['classified','sending','sent']);
  await run();assert.equal(sends.length,1);assert.equal(inputs.length,1);
});

test('one receipt across a DST weekend, new receipt only after the next business day',async()=>{
  await message('Which sizes do you have?');await run();
  for(const time of ['2026-03-07T18:15Z','2026-03-08T07:30Z','2026-03-09T13:59Z']){
    await clock(time);await message('Another question');await run();
  }
  assert.equal(sends.length,1);
  assert.equal(inputs.at(-1).thread.length,4,'automated responses do not become staff messages');
  await clock('2026-03-09T14:00Z');await message('What about this one?');await run();
  assert.equal(sends.length,1);
  await clock('2026-03-09T23:00Z');await message('Did you get it?');await run();
  assert.equal(sends.length,2);
  assert.deepEqual((await receipts()).map(r=>r.reopens_at.toISOString()),['2026-03-09T14:00:00.000Z','2026-03-10T14:00:00.000Z']);
});

test('no delayed daytime sends, no sends at opening, even between classification, reservation and POST',async()=>{
  await message('daytime',{at:'2026-03-06T23:59:59Z'});await run();
  assert.equal(sends.length,0);
  await message('Friday night');onModel=()=>clock('2026-03-09T14:00Z');await run();
  assert.equal(sends.length,0);
  await clock('2026-03-09T23:00Z');onModel=null;await message('Monday night');
  await runServiceTriage({async rpc(name,args){
    const result=await client.rpc(name,args);
    if(name==='apply_ebay_service_triage')await clock('2026-03-10T14:00Z');
    return result;
  }},'thread');
  assert.equal(sends.length,0);assert.equal((await receipts())[0].status,'failed');
  await clock('2026-03-10T23:00Z');await run();assert.equal(sends.length,0);
});

test('staff read, staff send and a newer urgent inbound each prevent a pending automatic send',async()=>{
  const firstId=await message('Sizing question');
  onModel=()=>db.query('insert into ebay_message_team_reads(message_id,is_read) values($1,true)',[firstId]);
  await run();assert.equal(sends.length,0);
  await clock('2026-03-07T00:01Z');
  const second=await message('Check my order?');
  onModel=()=>db.query("insert into ebay_message_send_attempts(conversation_id,target_message_id,attempt_status) values($1,$2,'sending')",[chat,second]);
  await run();assert.equal(sends.length,0);
  await clock('2026-03-07T00:02Z');await message('Can you help?');
  onModel=async()=>{await clock('2026-03-07T00:03Z');await message('Please stop shipment immediately');};
  await run();onModel=null;await run();assert.equal(sends.length,0);
  assert.equal((await state()).urgent,true);assert.equal((await mailbox(true)).matching_total,1);
  await clock('2026-03-07T00:04Z');await message('Hi again');await run();assert.equal(sends.length,0);
});

test('a long thread, customer follow-up, buyer and order tasks outweigh a short last message',async()=>{
  const texts=['The clasp arrived broken',...Array.from({length:50},(_,i)=>'Detail '+i),'Thanks'];
  for(const body of texts) await message(body);
  const ref={conversation_id:chat,source:'buyer_followup'};
  await db.query("insert into team_tasks(metadata,priority,status,title) values($1,'normal','waiting_on_admin','Review claim')",[ref]);
  await db.query("insert into ebay_order_tasks(metadata,priority,status,title) values($1,'urgent','in_progress','Hold shipment')",[ref]);
  await db.query("insert into customer_followups(source_context,channel,kind,priority,status,title) values($1,'ebay','call','normal','waiting','Call buyer')",[ref]);
  await runServiceTriage(client);
  assert.deepEqual(inputs.at(-1).thread.map(m=>m.body),texts);
  assert.equal(inputs.at(-1).tasks.filter(t=>t.open).length,3);
  assert.equal((await state()).auto_important,true);assert.equal(sends.length,0);
  await db.exec("update team_tasks set status='resolved'; update ebay_order_tasks set status='closed'; update customer_followups set status='closed'");
  verdict.category='resolved';verdict.reason='Customer confirmed replacement received and all work is complete';
  await run();assert.equal((await state()).auto_important,false);assert.equal(sends.length,0,'task changes cannot send');
});

test('manual marks and removals survive rescans, team reads, human replies and resolutions until reset',async()=>{
  const manual=value=>db.query('select set_ebay_triage_importance($1,$2)',[chat,value]);
  await manual(false);
  const original=await message('My item arrived broken.');
  verdict.category='damaged';verdict.reason='Buyer reports damage';
  await run();assert.equal((await mailbox(true)).matching_total,0);
  assert.equal((await state()).auto_important,true);
  await manual(null);assert.equal((await mailbox(true)).read_counts.important,1);
  await db.query('insert into ebay_message_team_reads(message_id,is_read) values($1,true)',[original]);
  await message('We are checking it.',{direction:'outbound',from:'seller'});
  assert.equal((await mailbox(true)).matching_total,1);assert.equal((await mailbox(true)).read_counts.important,0);
  await clock('2026-03-07T01:00Z');await message('Thanks');verdict.category='routine';await run();
  assert.equal((await state()).auto_important,true);
  await manual(true);
  await db.query("insert into ebay_conversation_classifications(id,conversation_id,is_current,reviewed_by,operator_override_payload) values($1,$2,true,$3,'{}')",[id(700),chat,staff]);
  await db.exec(`update ebay_conversation_classifications set operator_override_payload='{"response_need":"resolved_closed"}'`);
  assert.equal((await state()).auto_important,false);assert.equal((await mailbox(true)).matching_total,1);
  await manual(null);assert.equal((await mailbox(true)).matching_total,0);
  const history=(await logs()).filter(r=>r.action==='manual');
  assert.deepEqual(history.map(r=>r.important),[false,null,true,null]);
  assert.ok(history.every(r=>r.actor_id===staff && r.created_at));
});

test('specific action, unresolved issue and escalation classifications override a routine priority',async()=>{
  await clock('2026-03-09T14:00Z');
  for(const category of ['action','follow_up','order_change','cancellation','shipping_issue','payment','dispute','refund','missing','damaged','wrong_item','other_unresolved','escalation']){
    await message('Customer question');verdict.category=category;
    await run();assert.equal((await state()).auto_important,true,category);
    assert.equal((await state()).urgent,category==='escalation',category);
    await message('All fixed.');verdict.category='resolved';await run();
    assert.equal((await state()).auto_important,false);
  }
  assert.equal(sends.length,0);
});

test('spam, bounces, auto-replies, platform mail, unknown identity and ambiguous classifications stay silent',async()=>{
  for(const [body,options] of [
    ['Newsletter — unsubscribe now'],['Delivery status notification'],['Out of office'],['Automatic reply'],
    ['System notice',{from:'noreply'}],['Reminder',{meta:{isAutomated:true}}],['Thank you for reaching out to OG Jewelers!'],
    ['Hi',{from:'ebay'}],['Hi',{from:'seller'}],
  ]){
    await message(body,options);await run();
  }
  assert.equal(inputs.length,0);
  await message('Hi',{from:'someone_else'});await run();
  for(const sender of ['uncertain','non_customer']){
    verdict.sender=sender;await message('Check out this offer');await run();
  }
  await db.exec("insert into ebay_conversation_messages(id,conversation_id,conversation_type,direction) values(gen_random_uuid(),'"+chat+"','FROM_EBAY','platform')");
  await run();
  assert.equal(inputs.length,3);assert.equal(sends.length,0);
});

test('classifier, credential and explicit rate-limit failures back off, retry and settle exactly once',async()=>{
  await message('Is this available?');
  modelOk=false;await run();
  assert.equal((await mailbox(true)).matching_total,1,'classifier failures surface for staff');
  await run();assert.equal(inputs.length,1);
  await clock('2026-03-07T00:02Z');modelOk=true;oauthOk=false;await run();
  await clock('2026-03-07T00:06Z');oauthOk=true;
  sendResponse=()=>new Response('',{status:429});await run();
  assert.equal((await receipts())[0].status,'failed');
  await run();assert.equal(sends.length,1);
  await clock('2026-03-07T00:14Z');
  sendResponse=()=>Response.json({messageId:'accepted'},{status:201});
  let confirmations=0;
  await runServiceTriage({async rpc(name,args){
    const result=await client.rpc(name,args);
    if(name==='finish_ebay_triage_ack' && ++confirmations===1)throw Error('simulated response loss');
    return result;
  }},'thread');
  await run();
  assert.equal(sends.length,2);assert.equal(confirmations,2);
  assert.equal((await receipts())[0].status,'sent');
  assert.equal((await mailbox(true)).matching_total,0);
  assert.deepEqual((await logs()).filter(e=>e.action==='retry').map(e=>e.attempt),[2,3,4]);
  assert.equal((await logs()).filter(e=>e.action==='sent').length,1);
});

test('ambiguous acceptance holds the period and reconciles by the outbound echo without a second POST',async()=>{
  await message('Is it sterling silver?');
  sendResponse=()=>{throw Error('response lost');};
  await run();
  assert.equal((await receipts())[0].status,'uncertain');
  await clock('2026-03-07T00:01Z');await message('And what size?');await run();
  assert.equal(sends.length,1);
  await message(sends[0].messageText,{from:'seller',direction:'outbound',provider:'actual-id'});
  assert.equal((await receipts())[0].status,'sent');
  assert.equal((await first("select is_automated_ack from ebay_conversation_messages where ebay_message_id='actual-id'")).is_automated_ack,true);
  assert.equal((await logs()).at(-1).action,'reconciled');
  assert.equal((await mailbox(false,'unread')).matching_total,1);
});

test('expired classification leases are recoverable, stale tokens cannot send and a crashed POST stays reserved',async()=>{
  await message('Can you tell me the size?');
  const claim=async()=>(await client.rpc('claim_ebay_service_triage',{})).data;
  const stale=await claim();assert.equal(await claim(),null);
  await clock('2026-03-07T00:03Z');const current=await claim();
  const apply=async work=>(await client.rpc('apply_ebay_service_triage',{_token:work.token,_decision:{
    acknowledge:true,account:work.account,environment:work.environment,important:false,urgent:false,resolved:false,reason:'Routine',
  }})).data;
  assert.equal(await apply(stale),null);assert.equal((await apply(current)).conversationId,'thread');
  assert.equal(await apply(current),null);
  await clock('2026-03-07T00:06Z');await claim();assert.equal((await receipts())[0].status,'uncertain');
  await message('One more question');await run();assert.equal(sends.length,0);
});

test('only authorized operators can read actions or change importance and only service workers can reserve',async()=>{
  await message('Help');await run();
  await db.exec('set role authenticated');
  assert.ok((await logs()).length>0);
  await assert.rejects(rows('select claim_ebay_service_triage()'),/permission denied/);
  await assert.rejects(rows('select * from ebay_triage_receipts'),/permission denied/);
  await assert.rejects(rows('select claim_token from ebay_triage_state'),/permission denied/);
  await db.query('select set_ebay_triage_importance($1,true)',[chat]);
  assert.equal((await mailbox(true)).matching_total,1);
  await db.exec("set fixture.access='no'");
  await assert.rejects(rows('select set_ebay_triage_importance($1,false)',[chat]),/access required/);
  assert.equal((await logs()).length,0);
  await assert.rejects(mailbox(),/not_authorized/);
});

test('new message event through canonical sync, queue, outbound echo and mailbox, with duplicate delivery',async()=>{
  const script=async name=>stripTypeScriptTypes((await readFile(new URL('../../supabase/functions/'+name+'/index.ts',import.meta.url),'utf8'))
    .replace(/^import .*;\r?\n/gm,''),{mode:'transform'});
  const provider=[{messageId:'in1',senderUserName:'buyer',recipientUserName:'seller',messageBody:'Please change my shipping address',
    createdDate:friday,readStatus:false}];
  const persist=async data=>{
    const saved=[];
    for(const record of data){
      const keys=Object.keys(record),columns=keys.join(','),params=keys.map((_,i)=>'$'+(i+1));
      const updates=keys.map(k=>k+'=excluded.'+k);
      saved.push(await first(`insert into ebay_conversation_messages(${columns}) values(${params})
        on conflict(seller_account_id,conversation_type,ebay_conversation_id,ebay_message_id)
        do update set ${updates.join(',')} returning *`,
        Object.values(record).map(value=>Array.isArray(value)?JSON.stringify(value):value)));
    }
    return {data:saved};
  };
  const sync=vm.createContext({console,crypto,TextEncoder,Date,Deno:{env:{get:()=>''}},serve:()=>{},
    options:{supabase:{from:()=>({select(){return this;},eq(){return this;},in:async()=>({data:await rows('select * from ebay_conversation_messages')}),
      upsert:data=>({select:()=>persist(data)})})},
      account:{id:seller,seller_username:'seller'},runId:id(803),conversationRowId:chat,ebayConversationId:'thread',
      conversationType:'FROM_MEMBERS',otherParty:'buyer',messages:provider,
      counters:{messagesInserted:0,messagesRechecked:0,messagesUpdated:0,mediaSeen:0}}});
  vm.runInContext(await script('ebay-message-sync'),sync);
  let handler,verified=false,background;
  const rpcClient={...client,from:table=>({
    select(){return this;},eq(){return this;},maybeSingle:async()=>({data:null}),
    limit:async()=>({data:table==='ebay_conversation_messages'?await rows('select id from ebay_conversation_messages'):[]}),
  })};
  const receiver=vm.createContext({console,Request,Response,URL,Date,TextEncoder,TextDecoder,AbortSignal,crypto,runServiceTriage,
    createClient:()=>rpcClient,verify:async()=>({verified}),EdgeRuntime:{waitUntil:job=>{background=job;}},
    Deno:{serve:fn=>{handler=fn;},env:{get:key=>({SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test'})[key]}},
    fetch:async()=>{await vm.runInContext('upsertMessages(options)',sync);return Response.json({ok:true});}});
  vm.runInContext(await script('ebay-message-notification'),receiver);
  // Signature verification and the provider ledger have separate native fixtures.
  vm.runInContext('verifyEbaySignature=verify;insertNotification=async()=>"event";updateNotification=recordActivity=async()=>{};',receiver);
  const notify=()=>handler(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify({
    metadata:{topic:'NEW_MESSAGE'},notification:{notificationId:'event',data:{conversationType:'FROM_MEMBERS',conversationId:'thread',messageId:'in1'}}})}));
  assert.equal((await notify()).status,412);assert.equal(background,undefined);
  verified=true;assert.equal((await notify()).status,200);await background;
  assert.equal(sends.length,1);
  provider.push({messageId:'ack1',senderUserName:'seller',recipientUserName:'buyer',createdDate:'2026-03-07T00:00:01Z',messageBody:sends[0].messageText});
  assert.equal((await notify()).status,200);await background;
  assert.equal(sends.length,1);assert.equal(inputs.length,1);
  const timeline=await rows('select direction,is_automated_ack from ebay_conversation_messages order by created_at_ebay');
  assert.deepEqual(timeline,[{direction:'inbound',is_automated_ack:false},{direction:'outbound',is_automated_ack:true}]);
  assert.equal((await mailbox(true)).read_counts.important,1);
});

test('only unanswered issues raise priority when the model misses a specific request',async()=>{
  for(const text of ['The clasp arrived broken','The package never arrived','Payment failed','I received the wrong item',
    'Please change my order','Can you cancel my order?','Can I get a refund?','An item is missing from my parcel']){
    await message(text);await message('Any news?');
    verdict.category='routine';await run();
    assert.equal((await state()).auto_important,true,text);
    await clock(new Date(now+1000).toISOString());
    await message('All resolved');verdict.category='resolved';await run();
    assert.equal((await state()).auto_important,false);
    await clock(new Date(now+1000).toISOString());
  }
  verdict.category='routine';await message('This is not urgent, what sizes are available?');await run();
  assert.equal((await state()).auto_important,false);
});

test('important unread message totals precede pagination, urgent sorts first and search remains scoped',async()=>{
  await message('First');await message('Second');verdict.urgent=true;await run();
  const other=id(6);
  await clock('2026-03-07T01:00Z');
  await db.query("insert into ebay_conversations(id,seller_account_id,ebay_conversation_id,conversation_type,other_party_username) values($1,$2,'other','FROM_MEMBERS','another_customer')",[other,seller]);
  await message('Newer',{conversation:other});await db.query('select set_ebay_triage_importance($1,true)',[other]);
  const page=await mailbox(true,'all',1);
  assert.equal(page.conversations[0].id,chat);assert.equal(page.read_counts.important,3);
  assert.equal(page.matching_total,2);assert.equal(page.has_more,true);
  const result=(await first("select get_ebay_canonical_mailbox_v2(1,0,'all',array['another_customer'],$1,'{}') as inbox",[{importantOnly:true}])).inbox;
  assert.equal(result.conversations[0].id,other);assert.equal(result.read_counts.important,1);
});

test('a malformed model result, unverified account or incomplete timeline never authorizes a send',async()=>{
  await message('Hello');verdict.urgent='false';await run();
  assert.equal((await logs()).at(-1).detail,'classifier_failure');
  await db.exec("update ebay_seller_accounts set account_key='other'");
  verdict.urgent=false;await message('Anything?');await run();
  assert.equal((await logs()).at(-1).detail,'seller_account_mismatch');
  await db.exec("update ebay_seller_accounts set account_key='sandbox:seller';update ebay_conversations set message_count=100");
  await message('Hello again');await run();
  assert.equal((await logs()).at(-1).detail,'incomplete_thread');
  assert.equal(sends.length,0);
});

test('an open task due before the next Eastern opening prevents the routine receipt',async()=>{
  await message('Any update?');
  await db.query("insert into ebay_order_tasks(metadata,status,priority,title,due_at) values($1,'assigned','normal','Fix shipping address','2026-03-09T13:59Z')",[{conversation_id:chat}]);
  await run();
  assert.equal(new Date(inputs[0].nextOpening).toISOString(),'2026-03-09T14:00:00.000Z');
  assert.equal((await state()).urgent,true);
  assert.equal(sends.length,0);
});

test('classification-only rollout does not submit receipts or replay skipped mail on resume',async()=>{
  env.EBAY_TRIAGE_ACKNOWLEDGMENTS_ENABLED='false';
  try{
    await message('Can you change my order?');await run();
    assert.equal((await logs()).at(-1).detail,'Acknowledgments disabled');
    assert.equal((await mailbox(true)).matching_total,1);
  }finally{delete env.EBAY_TRIAGE_ACKNOWLEDGMENTS_ENABLED;}
  await run();assert.equal(sends.length,0);
  await clock('2026-03-07T00:01Z');await message('Did my message come through?');await run();
  assert.equal(sends.length,1);
});
