import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test,before,after} from 'node:test';
import {chromium,webkit,expect} from '@playwright/test';
let server,browser,origin;
const root=new URL('../../',import.meta.url);
const notePdf = {name:'Delivery confirmation.pdf',mimeType:'application/pdf',buffer:await readFile(new URL('tests/fixtures/shipping-pdf/letter-cropped.pdf',root))};
before(async()=>{
 server=createServer(async(req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname.slice(1);
  if(!/^[\w./-]+$/.test(name)||name.includes('..'))return res.writeHead(404).end();
  try{let body=await readFile(new URL(name,root));if(name.endsWith('.html'))body=body.toString().replace(/<script\b[\s\S]*?<\/script>/gi,'');
   res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html');res.end(body);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;
 browser=await(process.env.INVSTO_ITEM_BROWSER==='webkit'?webkit:chromium).launch();
 await mkdir(new URL('test-results/',root),{recursive:true});
});
after(async()=>{await browser?.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});});
async function open(t,width=390,{linked=true,orderChoices=false,orderEntry=false,sendReply=false,sourceEntry=false,improveFailure=false,watchContext=false,photoReply=false}={}){
 const context=await browser.newContext({viewport:{width,height:844},hasTouch:width<1021});t.after(()=>context.close());
 await context.route('**/*',route=>{
  const url=route.request().url();
  return url.startsWith(origin)||url.startsWith('blob:'+origin+'/')?route.continue():route.abort();
 });
 const page=await context.newPage();page.setDefaultTimeout(6500);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
 await page.goto(`${origin}/email-triage.html${sourceEntry?'?ebayConversationDbId=chat-0&ebayMessageDbId=message-chat-0':orderEntry?'?orderLineId=11111111-1111-4111-8111-111111111111&from=pending':''}`);
 for(const file of ['task-workflow.js','email-triage.api.js','email-triage.state.js','email-triage.render-utils.js','email-triage.classifications.js','email-triage.diagnostics.js','email-triage.operations.js','email-triage.workspace.js','email-triage.read-tracking.js'])await page.addScriptTag({url:origin+'/'+file});
 await page.addScriptTag({url:origin+'/email-triage.notes.js'});
 await page.evaluate(({linked,orderChoices,orderEntry,sendReply,improveFailure,watchContext,photoReply})=>{
  window.fixtureWrites=[];window.fixtureReads=[];window.fixtureTasks=[];window.fixtureFailSave=false;window.fixtureDelaySave=false;
  window.fixtureReadReceipts={};window.fixtureReadEvents=[];window.fixtureReadFail=false;
  window.fixtureNotes=[];
  window.noteStorage=new Map();
  window.noteUploads=[];
  window.noteDownloads=[];
  window.fixtureTriageEvents=[];
  const now=new Date().toISOString();
  window.fixtureConversations=Array.from({length:32},(_,i)=>({id:`chat-${i}`,ebay_conversation_id:`ebay-${i}`,conversation_type:'FROM_MEMBERS',other_party_username:i===0?'jewelrybuyer':`buyer_${i}`,conversation_title:'Shipping update',latest_message_preview:'Could you check the certificate and let me know when my order will ship?',latest_message_created_at:now,unread_count:1,summary:{order_numbers:['12-34567-89012']}}));
  const session={access_token:'fixture-only',user:{id:'me',email:'manager@example.test'}};
  window.fixtureRealtime={};
  const teamStatus=id=>{const messageIds=[`message-${id}`,...(id==='chat-0'?(window.fixtureExtraMessages||[]).filter(m=>m.direction!=='outbound').map(m=>m.id):[])];const message_states=messageIds.map(message_id=>({message_id,...(fixtureReadReceipts[message_id]||{is_read:false})}));const last=message_states.find(m=>m.read_at);return {conversation_id:id,is_read:message_states.every(m=>m.is_read),read_by:last?.read_by||null,read_at:last?.read_at||null,message_states};};
  const channel={on:(_kind,filter,callback)=>{fixtureRealtime[filter.table]=callback;return channel;},subscribe:callback=>{window.fixtureSubscribe=callback;callback('SUBSCRIBED');return channel;}};
  const client={channel:()=>channel,removeChannel:()=>{},auth:{getSession:async()=>({data:{session}})},rpc:async(name,args)=>{
   if(name==='set_ebay_triage_importance'){
    const c=fixtureConversations.find(c=>c.id===args._conversation_id);
    if(window.fixtureTriageFail)return {error:{message:'Unable to save priority'}};
    c.triage={...c.triage,important:args._important??false,manual:args._important};
    fixtureTriageEvents.unshift({conversation_id:c.id,action:'manual',detail:args._important?'Marked important':'Removed importance',created_at:now});
    fixtureWrites.push({name,args});
    return {data:null};
   }
   if(name==='add_ebay_conversation_note'){
    fixtureWrites.push({name,args});
    const attachments=(args._files||[]).map(({id,name,size})=>{
     const path=['me',args._conversation_id,args._request_id,id].join('/');
     return {path,name,size,type:noteStorage.get(path).type};
    });
    const data=fixtureNotes.find(n=>n.id===args._request_id)||{id:args._request_id,conversation_id:args._conversation_id,body:args._body,attachments,author_name:'Jose',created_at:now};
    if(!fixtureNotes.includes(data))fixtureNotes.unshift(data);
    if(window.fixtureLostNote){window.fixtureLostNote=false;return {error:{message:'Response interrupted'}};}
    return {data};
   }
   if(name==='list_team_task_assignees')return {data:[{user_id:'me',display_name:'Jose',email:'manager@example.test'}]};
   if(name==='get_ebay_team_read_status')return {data:args._conversation_ids.map(teamStatus)};
   if(name==='get_ebay_daily_read_activity'){
    const rows=fixtureConversations.filter(c=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(c.latest_message_created_at))===args._date).map(c=>({...c,...teamStatus(c.id),activity_at:c.latest_message_created_at}));
    const found=rows.filter(r=>args._state==='all'||r.is_read===(args._state==='read'));
    return {data:{counts:{all:rows.length,read:rows.filter(r=>r.is_read).length,unread:rows.filter(r=>!r.is_read).length},total:found.length,rows:found.slice(args._offset,args._offset+args._limit)}};
   }
   if(name==='get_ebay_read_history')return {data:fixtureReadEvents};
   if(name==='set_ebay_team_read_state'){
    fixtureWrites.push({name,args});if(fixtureReadFail)return {error:{message:'Read status could not be saved. Try again.'}};
    for(const m of teamStatus(args._conversation_id).message_states.filter(m=>!args._message_id||m.message_id===args._message_id)){
     fixtureReadReceipts[m.message_id]={...m,is_read:args._read_state==='read',...(args._read_state==='read'?{read_by:'Sandra',read_at:now}:{})};
     fixtureReadEvents.push({actor_name:'Sandra',is_read:args._read_state==='read',created_at:now});
    }
    return {data:teamStatus(args._conversation_id)};
   }
   if(name==='get_ebay_message_recovery_health')return {data:null,error:null};
   if(name==='list_ebay_conversation_task_workspace'){fixtureReads.push({name,args});return {data:fixtureTasks.filter(t=>args._conversation_ids.includes(t.conversation_id)),error:null};}
   fixtureWrites.push({name,args});
   if(fixtureDelaySave)await new Promise(r=>window.finishFixtureSave=r);
   if(fixtureFailSave)return {data:null,error:{code:'fixture_save_failed',message:'Network unavailable — try again'}};
   fixtureTasks=[{task_id:'new-task',conversation_id:args._details._conversation_id,message_id:args._details._message_id,title:args._details._title,status:'assigned',source:args._source==='message'?'team':'order',metadata:{request_kind:args._request_kind},next_actor_label:`${args._request_kind==='decision'?'Decision':'Next'}: Sandra`,created_at:now,events:[]}];
   return {data:{id:'new-task'},error:null};
  }};
  client.storage={from(bucket){
   if(bucket!=='triage-note-files')throw Error('Unexpected storage bucket');
   return {
    async upload(path,file,options){
     noteUploads.push({path,options});
     if(window.failNoteUpload===noteUploads.length)return {error:{message:'Upload failed'}};
     if(noteStorage.has(path))return {error:{statusCode:'409',message:'Already exists'}};
     noteStorage.set(path,new Blob([await file.arrayBuffer()],{type:file.type}));
     if(window.loseNoteUpload===noteUploads.length)return {error:{message:'Network failure'}};
     return {data:{path}};
    },
    async download(path){
     noteDownloads.push(path);
     return window.failNoteDownload?{error:{message:'Offline'}}:{data:noteStorage.get(path)};
    },
    async remove(paths){
     for(const path of paths)if(!fixtureNotes.some(n=>n.attachments?.some(a=>a.path===path)))noteStorage.delete(path);
     return {error:null};
    },
   };
  }};
  client.from=table=>({
   select(){return this;},order(){return this;},
   eq(field,id){this.id=id;this.rows=fixtureNotes.filter(n=>n[field]===id);return this;},
   async range(start,end){
    if(table==='ebay_triage_actions')return {data:fixtureTriageEvents.filter(e=>e.conversation_id===this.id).slice(start,end+1)};
    if(table!=='ebay_conversation_notes'||window.fixtureNoteReadError)return {error:{message:'Read failed'}};
    if(window.fixtureDelayedNotes===this.id)await new Promise(r=>window.finishNotes=r);
    return {data:this.rows.slice(start,end+1),count:this.rows.length};
   },
  });
  const api=window.EmailTriageApi;
  fixtureConversations.forEach(c=>c.last_detail_synced_at=now);
  api.requireAdmin=async()=>({client,session});
  api.fetchEbayConversations=async(_context,request)=>{
   fixtureReads.push({name:'mailbox',request});
   if(window.fixtureFailMailbox){fixtureFailMailbox=false;throw Error('Mailbox connection interrupted');}
   if(window.fixtureDelayMailbox)await new Promise(r=>window.finishMailboxReload=r);
   const search=(request.searchTerms||[]).join(' ');
   if(search==='slow')await new Promise(r=>window.finishSlowSearch=r);
   const date=request.structuredFilters?.activityDate,readState=request.structuredFilters?.teamReadState||'all';
   const sources=new Set([...(request.structuredFilters?.sourceTypes||[]),...(request.classificationFilters?.sourceTypes||[])]);
   const matching=fixtureConversations.filter(c=>{
    const platform=c.conversation_type==='FROM_EBAY';
    if(request.systemFilter==='members'&&platform||request.systemFilter==='ebay_notifications'&&!platform)return false;
    if(request.systemFilter==='unread'&&teamStatus(c.id).is_read)return false;
    if(sources.size&&!sources.has(platform?'platform_notification':'member_message'))return false;
    return (!search||c.other_party_username.includes(search))&&(!date||new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(c.latest_message_created_at))===date);
   });
   const filtered=matching.filter(c=>(!request.structuredFilters?.importantOnly||c.triage?.important)&&(readState==='all'||teamStatus(c.id).is_read===(readState==='read')));
   const start=request.offset||0,size=request.limit||100;
   const conversations=filtered.slice(start,start+size).map(c=>({...c,team_read:teamStatus(c.id)}));
   return {conversations,canonical_total:fixtureConversations.length,matching_total:filtered.length,read_counts:{all:matching.length,important:matching.filter(c=>c.triage?.important&&!teamStatus(c.id).is_read).length,read:matching.filter(c=>teamStatus(c.id).is_read).length,unread:matching.filter(c=>!teamStatus(c.id).is_read).length},loaded_at:now,mailbox_mode:'rpc',rpc_version:'v2',has_more:start+size<filtered.length,page_size:size,next_offset:start+size<filtered.length?start+size:null,smart_folder_counts:{all:32,unread:28,needs_reply_today:8,pending_tasks:3}};
  };
  api.fetchEbayConversationSavedViews=async()=>({views:[]});
  api.fetchEbayConversationById=async(_ctx,id)=>{fixtureReads.push({name:'by-id',id});return {conversation:fixtureConversations.find(c=>c.id===id)};};
  api.fetchEbayConversationUserReadStates=async()=>({read_states:[]});
  api.runEbayMessageSync=async(_context,values)=>{fixtureReads.push({name:'provider-sync',values});return {ok:true};};
  api.fetchEbayConversationMessages=async(_context,id)=>{
   fixtureReads.push({name:'messages',id});
   const messages=[{id:`message-${id}`,conversation_id:id,direction:'inbound',sender_username:id==='chat-0'?'jewelrybuyer':id.replace('chat-','buyer_'),recipient_username:'ogjewelers',body:'Could you check the certificate and let me know when my order will ship?',created_at:now},...(window.fixtureExtraMessages||[])];
   if(window.fixtureDelayMessages)await new Promise(r=>window.finishMessageFetch=r);
   return {messages};
  };
  api.fetchEbayConversationContext=async()=>({context:{buyer:{username:'jewelrybuyer'},matched_orders:[{id:'order-1',order_number:'12-34567-89012',status:'pending',total_price:305}],matched_order_lines:[{id:'line-1',order_id:'order-1',order_number:'12-34567-89012',line_status:'pending',item_title:'#008 — 10K solid gold chain',quantity:1,total_price:305}],links:[{ebay_order_id:'order-1',ebay_order_line_id:'line-1',status:'confirmed'}]}});
  if(!linked)api.fetchEbayConversationContext=async()=>({context:{buyer:{username:'jewelrybuyer'},matched_orders:[],matched_order_lines:[]}});
  if(watchContext){
   fixtureConversations[0].other_party_username='pirelli0425';
   api.fetchEbayConversationContext=async()=>({context:{buyer:{username:'pirelli0425'},
    matched_orders:[{id:'necklace',order_number:'18-15441-13719',status:'fulfilled',total_price:36},{id:'watch',order_number:'16-15429-83826',status:'fulfilled',total_price:420}],
    matched_order_lines:[{id:'necklace-line',order_id:'necklace',order_number:'18-15441-13719',item_title:'#022 - 925 SILVER NECKLACE - AS SEEN ON SCREEN'},
     {id:'sibling-line',order_id:'watch',order_number:'16-15429-83826',item_title:'Another item in the same order'},
     {id:'watch-line',order_id:'watch',order_number:'16-15429-83826',item_title:'SOLD - #007 - WATCH AUCTION AS SEEN ON SCREEN'}],
    links:[{ebay_order_id:'watch',ebay_order_line_id:'watch-line',status:'confirmed',match_method:'listing_buyer_unique_order_line'}]}});
  }
  if(orderChoices){
   window.fixtureSelectedOrder=null;window.fixtureOrderLinkFail=false;
   const orders=[{id:'choice-1',order_number:'01-11111-11111',buyer_username:'jewelrybuyer',status:'fulfilled',sale_date:'2026-10-01T12:00:00Z',total_price:200,lines:[{id:'choice-line-1',order_id:'choice-1',line_status:'fulfilled',item_title:'Gold watch',quantity:1}]},{id:'choice-2',order_number:'02-22222-22222',buyer_username:'jewelrybuyer',status:'pending',sale_date:'2026-10-06T12:00:00Z',total_price:300,lines:[{id:'choice-line-2',order_id:'choice-2',line_status:'pending',item_title:'Diamond chain',quantity:1}]}];
   api.fetchEbayConversationContext=async()=>{
    const order=orders.find(o=>o.id===fixtureSelectedOrder);
    return {context:{buyer:{username:'jewelrybuyer'},buyer_orders_available:true,buyer_order_options:orders,
     matched_orders:order?[order]:[],matched_order_lines:order?order.lines:[],links:order?[{ebay_order_id:order.id,status:'confirmed',match_method:'operator_selected_order'}]:[]}};
   };
   api.selectEbayConversationOrder=async(_context,id,orderId)=>{
    fixtureWrites.push({name:'select-order',id,orderId});if(fixtureOrderLinkFail)throw Error('Could not save. Try again.');
    fixtureSelectedOrder=orderId;return api.fetchEbayConversationContext();
   };
  }
  api.fetchEbayConversationDrafts=async()=>({drafts:[]});
  api.fetchTeamTaskAssignees=async()=>({assignees:[{user_id:'me',display_name:'Jose',email:'manager@example.test',role:'admin'},{user_id:'worker',display_name:'Sandra',email:'worker@example.test',role:'worker'}]});
  api.fetchOperationalDashboard=async()=>{fixtureReads.push({name:'dashboard'});return {};};
  api.requestEbayConversationDraftAction=async(_ctx,args)=>{fixtureWrites.push({name:'unexpected-draft-action',args});throw Error('Sending is outside these tests');};
  if(improveFailure)api.requestEbayConversationDraftAction=async(_ctx,args)=>{
   fixtureWrites.push({name:'draft-action',args});
   throw Object.assign(new Error('openai_quota_exceeded'),{code:'openai_quota_exceeded',detail:'The AI account has reached its credit or spending limit. An administrator needs to check its billing. Your message is unchanged.'});
  };
  if(sendReply){
   window.fixtureSendOutcome='failed';
   api.requestEbayConversationDraftAction=async(_ctx,args)=>{
    fixtureWrites.push({name:'reply',args});
    if(args.mode!=='send')throw Error('Unexpected draft action');
    if(fixtureSendOutcome==='failed')throw Error('Send failed. Please retry.');
    const stamp=new Date().toISOString();
    fixtureReadReceipts[`message-${args.conversationId}`]={is_read:true,read_by:'Sandra',read_at:stamp};
    fixtureReadEvents.push({actor_name:'Sandra',is_read:true,created_at:stamp});
    const message={id:'sent-reply',conversation_id:args.conversationId,direction:'outbound',message_body:args.draftText,created_at_ebay:stamp};
    fixtureExtraMessages=[message];
    fixtureConversations.find(c=>c.id===args.conversationId).latest_message_created_at=stamp;
    return {mode:'send',send_attempt:{id:'send-1',attempt_status:'succeeded',sent_at:stamp},local_outbound_message:message};
   };
  }
  if(photoReply){
   window.fixturePhotoDraft=null;window.fixturePhotoUploadFail=false;window.fixturePhotoSendFail=false;
   api.uploadEbayReplyPhoto=async(_context,conversationId,file)=>{
    fixtureWrites.push({name:'upload-photo',conversationId,file:file.name});
    if(fixturePhotoUploadFail)throw Error('Photo upload interrupted. Try again.');
    return {photo:{mediaName:file.name,mediaType:'IMAGE',mediaUrl:'https://i.ebayimg.com/'+encodeURIComponent(file.name),conversationId,signature:'fixture'}};
   };
   api.fetchEbayConversationDrafts=async()=>({drafts:fixturePhotoDraft?[fixturePhotoDraft]:[],current_draft:fixturePhotoDraft});
   api.requestEbayConversationDraftAction=async(_context,args)=>{
    fixtureWrites.push({name:'photo-reply-action',args});
    if(args.mode==='send'&&fixturePhotoSendFail)throw Error('Send failed. Please retry.');
    fixturePhotoDraft={id:'photo-draft',conversation_id:args.conversationId,target_message_id:'message-chat-0',is_current:true,
     final_text:args.mode==='improve'?'Here is the requested packing photo.':args.draftText,reply_photos:args.replyPhotos,
     source_mode:'operator_edit',manual_send_bypass:true,validation_status:'valid',draft_status:args.mode==='send'?'sent':'saved',
     send_state:args.mode==='send'?{is_sent:true}: {}};
    const message={id:'sent-photo-reply',conversation_id:args.conversationId,direction:'outbound',message_body:args.draftText,
     created_at_ebay:new Date().toISOString(),has_media:true,message_media:args.replyPhotos,media_count:args.replyPhotos.length};
    if(args.mode==='send')fixtureExtraMessages=[message];
    return {ok:true,current_draft:fixturePhotoDraft,...(args.mode==='send'?{send_attempt:{id:'photo-send',attempt_status:'succeeded'},local_outbound_message:message}:{})};
   };
  }
  if(orderEntry){
   api.fetchEbayConversationById=async(_ctx,id)=>({conversation:fixtureConversations.find(c=>c.id===id)});
   api.requestEbayConversationDraftAction=async(_ctx,args)=>{if(args.mode!=='order_chat_context')throw Error('No live sends');return {ok:true,line:{id:'11111111-1111-4111-8111-111111111111',item_title:'Gold chain',item_number:'287123456789',quantity:1},order:{id:'order-1',order_number:'12-34567-89012',buyer_username:'jewelrybuyer'},conversations:[{...fixtureConversations[0],match:'item'}],preferred_conversation_id:'chat-0'};};
  }
 },{linked,orderChoices,orderEntry,sendReply,improveFailure,watchContext,photoReply});
 await page.addScriptTag({url:origin+'/email-triage.order-chat.js'});
 await page.addScriptTag({url:origin+'/buyer-tasks.js'});
 await page.addScriptTag({url:origin+'/email-triage.js'});
 await expect(page.locator('.ebay-conversation-row')).toHaveCount(orderEntry?1:32);
 await expect(page.locator('[data-ebay-detail-action="reply"]')).toHaveCount(1);
 return page;
}
const noOverflow=async page=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
for(const width of [390,1366])test(`Team notes stay in the correct chat and out of the buyer reply at ${width}px`,async t=>{
 const page=await open(t,width);
 const select=async index=>{
  if(width<1021)await page.locator('[data-ebay-mobile-view="inbox"]').click();
  await page.locator('.ebay-conversation-row').nth(index).click();
 };
 if(width<1021)await page.locator('.ebay-conversation-row').first().click();
 const reply=page.locator('[name="draftText"]'),dialog=page.locator('#triage-notes');
 const preview=page.locator('[data-notes-preview]'),input=dialog.locator('textarea'),save=dialog.getByRole('button',{name:'Save note'});
 await reply.fill('Hi, I’ll check.');
 await page.locator('[data-notes-add]').click();
 await expect(dialog).toContainText('jewelrybuyer');
 await expect(input).toBeFocused();
 await input.fill('   ');
 await expect(save).toBeDisabled();
 const note='Check this first\n<img src=x onerror="alert(1)"> & confirm.';
 await input.fill(note);
 await page.evaluate(()=>window.fixtureLostNote=true);
 await save.click();
 await expect(dialog.getByRole('alert')).toContainText('Try again');
 await expect(input).toHaveValue(note);
 await save.click();
 await expect(dialog).toBeHidden();
 await expect(preview).toContainText('Team notes (1)');
 await expect(preview).toContainText('Jose');
 await expect(preview.locator('p')).toHaveText(note);
 await expect(preview.locator('img')).toHaveCount(0);
 await expect(reply).toHaveValue('Hi, I’ll check.');
 await select(1);
 await expect(preview).toBeHidden();
 await select(0);
 await expect(preview.locator('p')).toHaveText(note);
 await page.locator('[data-notes-view]').click();
 await input.fill('Unsaved team note');
 await page.evaluate(()=>{
  const row={id:'other',conversation_id:'chat-0',author_name:'Sandra',body:'I checked.',created_at:new Date().toISOString()};
  fixtureNotes.unshift(row);
  fixtureRealtime.ebay_conversation_notes({new:row});
 });
 await expect(dialog.locator('article')).toHaveCount(2);
 await expect(dialog.locator('article').first()).toContainText('Sandra');
 await expect(input).toHaveValue('Unsaved team note');
 await page.locator('[data-notes-close]').click();
 await expect(preview).toContainText('I checked.');
 const writes=await page.evaluate(()=>fixtureWrites);
 assert.deepEqual(writes.map(w=>w.name),['add_ebay_conversation_note','add_ebay_conversation_note']);
 assert.equal(writes[0].args._request_id,writes[1].args._request_id);
 assert.equal(writes[0].args._conversation_id,'chat-0');
 await noOverflow(page);
});

test('Team notes handle late reads, retry and older history without mixing conversations',async t=>{
 const page=await open(t,1366);
 await page.evaluate(()=>{
  window.fixtureDelayedNotes='chat-1';
  fixtureNotes=[{id:'old',conversation_id:'chat-1',body:'Wrong chat',author_name:'Jose',created_at:new Date().toISOString()},
   ...Array.from({length:21},(_,i)=>({id:String(i),conversation_id:'chat-2',body:'Note '+i,author_name:'Sandra',created_at:new Date().toISOString()}))];
 });
 const rows=page.locator('.ebay-conversation-row'),preview=page.locator('[data-notes-preview]');
 await rows.nth(1).click();
 await page.waitForFunction(()=>!!window.finishNotes);
 await page.evaluate(()=>window.fixtureNoteReadError=true);
 await rows.nth(2).click();
 await expect(preview).toContainText('Retry');
 await page.evaluate(()=>{window.fixtureNoteReadError=false;finishNotes();});
 await preview.getByRole('button',{name:'Retry'}).click();
 await expect(preview).toContainText('Team notes (21)');
 await preview.getByRole('button',{name:'View notes'}).click();
 await page.getByRole('button',{name:'Show older notes'}).click();
 await expect(page.locator('#triage-notes article')).toHaveCount(21);
 await expect(page.locator('#triage-notes article').last()).toContainText('Note 20');
 await expect(page.locator('#triage-notes')).not.toContainText('Wrong chat');
});
for(const width of [390,1366])test(`Reply template ${width}px creates an editable draft without sending and keeps it with its buyer`,async t=>{
 const page=await open(t,width);
 if(width<1021)await page.locator('.ebay-conversation-row').first().click();
 const input=page.locator('[name="draftText"]');
 await page.getByRole('button',{name:'All sales are final',exact:true}).click();
 const text=await input.inputValue();
 assert.match(text,/All sales are final/);assert.match(text,/change of mind/);assert.match(text,/eBay's Money Back Guarantee/);
 assert.ok(text.length<2000);await expect(input).toBeFocused();
 await page.getByRole('button',{name:'All sales are final',exact:true}).click();
 await expect(input).toHaveValue(text);
 if(width<1021)await page.locator('[data-ebay-mobile-view="inbox"]').click();
 await page.locator('#ebay-conversation-refresh').click();
 await expect(page.locator('#ebay-conversation-status')).toContainText('Inbox loaded');
 if(width<1021)await page.locator('.ebay-conversation-row').first().click();
 await expect(input).toHaveValue(text);
 if(width<1021)await page.locator('[data-ebay-mobile-view="inbox"]').click();
 await page.locator('.ebay-conversation-row').nth(1).click();await expect(input).toHaveValue('');
 if(width<1021)await page.locator('[data-ebay-mobile-view="inbox"]').click();
 await page.locator('.ebay-conversation-row').first().click();await expect(input).toHaveValue(text);
 assert.equal(await page.evaluate(()=>fixtureWrites.filter(w=>w.name==='unexpected-draft-action'||w.name==='set_ebay_team_read_state').length),0);
 await noOverflow(page);await page.locator('.ebay-reply-composer').screenshot({path:`test-results/triage-reply-template-${width}.png`});
});
test('Reply template preserves existing text unless replacement is confirmed, then saves through the normal draft action',async t=>{
 const page=await open(t,1366,{photoReply:true}),input=page.locator('[name="draftText"]');
 await input.fill('I am checking your shipment.');
 page.once('dialog',dialog=>dialog.dismiss());
 await page.getByRole('button',{name:'All sales are final',exact:true}).click();
 await expect(input).toHaveValue('I am checking your shipment.');
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'All sales are final',exact:true}).click();
 const text=await input.inputValue();assert.match(text,/All sales are final/);
 assert.equal(await page.evaluate(()=>fixtureWrites.filter(w=>w.name==='photo-reply-action').length),0);
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>fixtureWrites.filter(w=>w.name==='photo-reply-action').length)).toBe(1);
 const writes=await page.evaluate(()=>fixtureWrites.filter(w=>w.name==='photo-reply-action'));
 assert.equal(writes[0].args.mode,'save_edit');assert.equal(writes[0].args.draftText,text);
 await expect(input).toHaveValue(text);
});
test('Reply template can be sent with the existing Send button without a separate save or AI action',async t=>{
 const page=await open(t,1366,{photoReply:true});
 await page.getByRole('button',{name:'All sales are final',exact:true}).click();
 const text=await page.locator('[name="draftText"]').inputValue();
 assert.equal(await page.evaluate(()=>fixtureWrites.filter(w=>w.name==='photo-reply-action').length),0);
 await page.getByRole('button',{name:'Send',exact:true}).click();
 await expect(page.locator('.ebay-message-row.is-outbound')).toContainText(text);
 const writes=await page.evaluate(()=>fixtureWrites.filter(w=>w.name==='photo-reply-action'));
 assert.deepEqual(writes.map(w=>w.args.mode),['send']);
 assert.equal(writes[0].args.draftText,text);assert.equal(writes[0].args.conversationId,'chat-0');
 assert.equal(writes[0].args.targetMessageId,'message-chat-0');
});
for(const width of [390,1366])test(`eBay purchase context ${width}px shows the referenced watch and order, not the first history row`,async t=>{
 const page=await open(t,width,{watchContext:true});
 if(width<1021)await page.locator('.ebay-conversation-row').first().click();
 const card=page.locator('.ebay-purchase-context-header');
 await expect(card).toContainText('SOLD - #007 - WATCH AUCTION AS SEEN ON SCREEN');
 await expect(card).toContainText('16-15429-83826');await expect(card).toContainText('$420.00');
 await expect(card).not.toContainText('NECKLACE');await expect(card).not.toContainText('18-15441-13719');
 await expect(card).not.toContainText('Possible order');
 await expect(card.getByRole('link',{name:'eBay order',exact:true})).toHaveAttribute('href',/16-15429-83826/);
 await noOverflow(page);await page.screenshot({path:`test-results/triage-watch-order-${width}.png`});
});
for(const width of [390,1366])test(`AI credit failure ${width}px explains recovery and preserves the unsent message`,async t=>{
 const page=await open(t,width,{improveFailure:true});
 await page.locator('.ebay-conversation-row').first().click();
 await page.getByRole('button',{name:'Reply',exact:true}).click();
 await page.locator('[name="draftText"]').fill('Hello, thanks for your message.');
 await page.getByRole('button',{name:'Improve Text',exact:true}).click();
 await expect(page.locator('.ebay-conversation-detail')).toContainText('The AI account has reached its credit or spending limit.');
 await expect(page.locator('[name="draftText"]')).toHaveValue('Hello, thanks for your message.');
 await expect(page.getByRole('button',{name:'Improve Text',exact:true})).toBeEnabled();
 assert.deepEqual(await page.evaluate(()=>fixtureWrites.filter(w=>w.name==='draft-action').map(w=>w.args.mode)),['improve']);
 await noOverflow(page);
 await page.screenshot({path:`test-results/triage-ai-credit-error-${width}.png`});
});
test('original task conversation link opens the message pane directly on a phone',async t=>{
 const page=await open(t,390,{sourceEntry:true});
 await expect(page.getByRole('button',{name:'Message',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('region',{name:'Selected eBay conversation'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Customer task',exact:true})).toBeVisible();
 assert.equal(await page.evaluate(()=>fixtureWrites.length),0,'Opening a source message must not mark it read');
});
for(const width of [390,1366])test(`customer promise starts from message with exact username at ${width}px`,async t=>{
 const page=await open(t,width);
 await page.locator('.ebay-conversation-row').first().click();
 await page.getByRole('button',{name:'Customer task',exact:true}).click();
 await expect(page.getByRole('dialog').getByLabel('eBay username')).toHaveValue('jewelrybuyer');
 await expect(page.getByRole('dialog').getByLabel('Responsible person')).toHaveValue('me');
 await expect(page.getByRole('dialog').getByLabel('Task title')).toBeFocused();
 await expect(page.getByRole('dialog')).toContainText('original conversation and message');
 await page.getByRole('dialog').getByLabel('Task title').fill('Include the certificate');
 await page.getByRole('dialog').getByLabel('Promise / instructions').fill('Include the certificate with the next order');
 await page.getByRole('dialog').getByRole('button',{name:'Save customer task',exact:true}).click();
 await expect(page.getByRole('dialog')).toContainText('Customer task saved');
 const saved=await page.evaluate(()=>fixtureWrites[0]);
 assert.equal(saved.name,'create_buyer_followup_task');assert.equal(saved.args._details._conversation_id,'chat-0');assert.equal(saved.args._details._message_id,'message-chat-0');
});
for(const width of [390,1366])test(`Reply read receipts ${width}px refresh after successful sends without requiring realtime`,async t=>{
 const page=await open(t,width,{sendReply:true});
 await page.locator('.ebay-conversation-row').first().click();
 await expect(page.locator('[data-read-filter="read"]')).toHaveText('Read 0');
 await page.getByRole('button',{name:'Reply',exact:true}).click();
 await page.locator('[name="draftText"]').fill('Your order will ship tomorrow.');
 const control=page.locator('.triage-read-summary [data-team-read]');
 await expect(control).toHaveText('Mark read','writing a draft is not a read');
 await page.locator('[data-ebay-draft-action="send"]').click();
 await expect(page.locator('.ebay-conversation-detail')).toContainText('Send failed');
 await expect(control).toHaveText('Mark read');
 await expect(page.locator('[data-read-filter="read"]')).toHaveText('Read 0');
 await page.evaluate(()=>fixtureSendOutcome='succeeded');
 await page.locator('[data-ebay-draft-action="send"]').click();
 await expect(control).toHaveText('Mark unread');
 await expect(page.locator('.triage-read-summary')).toContainText('Read by Sandra');
 await expect(page.locator('[data-read-filter="read"]')).toHaveText('Read 1');
 assert.equal((await page.evaluate(()=>fixtureWrites)).filter(w=>w.name==='set_ebay_team_read_state').length,0,'the browser uses the persisted server receipt');
});
for(const width of [320,1366])test(`Important tab, manual priority and automated receipt at ${width}px`,async t=>{
 const page=await open(t,width);
 const tab=page.locator('[data-read-filter="important"]');
 await expect(tab).toBeVisible();
 await expect(tab).toHaveText('Important 0');
 assert.equal(await tab.evaluate(el=>el.previousElementSibling.dataset.readFilter),'unread');
 assert.ok(await tab.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth));
 await page.locator('.ebay-conversation-row').first().click();
 const control=page.locator('[data-importance="chat-0"]');
 await page.evaluate(()=>{fixtureTriageFail=true;});
 await control.click();await expect(page.locator('[data-priority-error]')).toHaveText('Unable to save priority');
 await page.evaluate(()=>{fixtureTriageFail=false;});
 await control.click();
 await expect(control).toHaveText(/Unmark important/);
 await page.getByRole('button',{name:'Triage history'}).click();
 await expect(page.getByRole('dialog')).toContainText('Marked important');
 await page.getByRole('button',{name:'Close history'}).click();
 await page.evaluate(()=>{
  fixtureConversations[0].triage.ack_pending=true;
  const ack={id:'receipt',ebay_message_id:'ack1',conversation_id:'chat-0',direction:'outbound',sender_username:'ogjewelers',recipient_username:'jewelrybuyer',
   message_body:'Thank you for reaching out to OG Jewelers!',is_automated_ack:true,created_at:new Date(Date.now()+2000).toISOString()};
  window.fixtureExtraMessages=[ack];fixtureRealtime.ebay_conversation_messages({new:ack});
 });
 await expect(page.locator('#ebay-message-receipt')).toContainText('Automated acknowledgment');
 await expect(page.locator('#ebay-message-receipt')).not.toContainText('Replied by');
 await expect(page.locator('.triage-service-summary')).toContainText('Awaiting staff review');
 await expect(page.locator('.triage-read-summary [data-team-read]')).toHaveText('Mark read');
 if(width<1021)await page.locator('[data-ebay-mobile-view="inbox"]').click();
 await expect(tab).toHaveText('Important 1');
 await page.locator('[data-read-filter="unread"]').click();
 await expect(page.locator('[data-ebay-conversation-id="chat-0"].ebay-conversation-row')).toBeVisible();
 await tab.click();await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);
 await page.locator('.ebay-conversation-row').first().click();
 await page.locator('.triage-read-summary [data-team-read]').click();
 await expect(tab).toHaveText('Important 0');
 await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);
 await control.click();
 await expect(page.locator('.ebay-conversation-row')).toHaveCount(0);
 assert.deepEqual(await page.evaluate(()=>fixtureWrites.filter(r=>r.name==='set_ebay_triage_importance').map(r=>r.args._important)),[true,false]);
});
for(const width of [390,1366])test(`Team read tracking ${width}px requires an explicit click and supports dates, read filters and history`,async t=>{
 const page=await open(t,width);
 await page.locator('.ebay-conversation-row').first().click();
 await expect(page.locator('.ebay-message-bubble')).toBeVisible();
 assert.equal(await page.evaluate(()=>fixtureWrites.length),0,'opening never marks read');
 const mark=page.locator('.ebay-message-actions [data-team-read]').first();
 await expect(mark).toHaveText('Mark read');await mark.click();
 await expect(mark).toHaveText('Mark unread');
 await expect(page.locator('.ebay-message-actions')).toContainText('Read by Sandra');
 assert.equal((await page.evaluate(()=>fixtureWrites))[0].args._message_id,'message-chat-0');
 if(width<1021)await page.locator('[data-ebay-mobile-view="inbox"]').click();
 await expect(page.locator('[data-read-filter="read"]')).toContainText('1');
 await expect(page.locator('[data-read-filter="unread"]')).toContainText('31');
 await page.locator('[data-read-filter="read"]').click();await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);
 await page.locator('[data-read-date]').fill('2020-01-01');await page.locator('[data-read-date]').press('Tab');await expect(page.locator('#ebay-conversation-list')).toContainText('No messages');
 await expect(page.locator('[data-read-filter="all"] b')).toHaveText('0');
 await page.locator('[data-read-all-dates]').click();await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);
 await page.locator('.ebay-conversation-row').click();
 await page.locator('[data-read-history]').click();await expect(page.getByRole('dialog',{name:'Read history',exact:true})).toContainText('Sandra');
 await page.getByRole('button',{name:'Close read history'}).click();
 await page.evaluate(()=>fixtureReadFail=true);await mark.click();
 await expect(page.locator('[data-read-error]').first()).toContainText('could not be saved');await expect(mark).toHaveText('Mark unread');
 const laterDay=await page.evaluate(()=>{
  fixtureReadFail=false;const timestamp=new Date(Date.now()+86400000).toISOString();
  fixtureConversations[0].latest_message_created_at=timestamp;fixtureConversations[0].latest_message_id='new-provider-message';
  fixtureExtraMessages=[{id:'new-incoming',conversation_id:'chat-0',direction:'inbound',message_body:'One more question',created_at_ebay:timestamp}];
  fixtureRealtime.ebay_conversation_messages({new:fixtureExtraMessages[0]});
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(timestamp));
 });
 // The new unread reply leaves the active Read filter and returns the phone to
 // the inbox. Wait for that refresh before choosing another date.
 await expect(page.locator('[data-read-filter="read"] b')).toHaveText('0');
 await expect(page.locator('.ebay-conversation-row')).toHaveCount(0);
 await expect(page.locator('[data-read-date]')).toBeVisible();
 await page.locator('[data-read-date]').fill(laterDay);await page.locator('[data-read-date]').press('Tab');
 await page.locator('[data-read-filter="unread"]').click();
 await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);await expect(page.locator('[data-read-filter="read"]')).toContainText('0');
 assert.equal(await page.evaluate(()=>fixtureWrites.length),2,'new replies and date navigation never mark read');
 await page.screenshot({path:`test-results/triage-${width}-read-tracking.png`});
 await noOverflow(page);
});
test('phone task typing preserves the live field, spaces and caret during background updates and keyboard resize',async t=>{
 const page=await open(t,390);await page.locator('.ebay-conversation-row').first().click();
 await page.locator('[data-ebay-message-task-action="create"]').first().click();
 const instructions=page.locator('[name="taskDescription"]');await instructions.fill('Check the clasp  \n');
 await instructions.evaluate(el=>{window.originalTaskField=el;el.focus();el.setSelectionRange(6,6);});
 await page.evaluate(()=>EmailTriageReadTracking.invalidate());
 await expect.poll(()=>page.evaluate(()=>document.querySelector('[name="taskDescription"]')===originalTaskField)).toBe(true);
 await expect(instructions).toBeFocused();await expect(instructions).toHaveValue('Check the clasp  \n');
 assert.equal(await instructions.evaluate(el=>el.selectionStart),6);
 await page.setViewportSize({width:390,height:420});await expect(instructions).toBeFocused();
 await page.keyboard.type('carefully ');await expect(instructions).toHaveValue('Check carefully the clasp  \n');
 await page.locator('[name="assignedToUserId"]').selectOption('worker');
 await page.locator('[data-ebay-message-task-form] button[type="submit"]').click();
 await expect(page.getByRole('dialog',{name:'Create task'})).toBeHidden();
 assert.equal((await page.evaluate(()=>fixtureWrites)).filter(w=>w.name==='create_task_request').length,1);
});

for(const width of [320,390,1366])test(`Date filter ${width}px replaces the main inbox, preserves filters when returning from a message, and supports day navigation`,async t=>{
 const page=await open(t,width);
 await page.evaluate(()=>{fixtureConversations[0].latest_message_created_at='2026-10-01T16:00:00Z';fixtureConversations[1].latest_message_created_at='2026-10-02T16:00:00Z';fixtureReadReceipts['message-chat-0']={is_read:true,read_by:'Sandra',read_at:'2026-10-01T17:00:00Z'};});
 const date=page.locator('[data-read-date]');await date.fill('2026-10-01');await date.press('Tab');
 await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);await expect(page.locator('[data-read-filter="all"] b')).toHaveText('1');await expect(page.locator('[data-read-filter="read"] b')).toHaveText('1');
 assert.equal(await page.locator('.triage-read-day-list').count(),0,'there is only the regular inbox');
 await page.screenshot({path:`test-results/triage-date-filter-${width}.png`});await noOverflow(page);
 await page.locator('.ebay-conversation-row').click();await expect(page.locator('.ebay-message-bubble')).toBeVisible();
 if(width<1021){await expect(page.locator('#triage-read-tracking')).not.toBeVisible();await page.locator('[data-ebay-mobile-view="inbox"]').click();}
 await expect(date).toHaveValue('2026-10-01');await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);
 await page.locator('[data-read-day="1"]').click();await expect(date).toHaveValue('2026-10-02');await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);await expect(page.locator('[data-read-filter="unread"] b')).toHaveText('1');
 await page.locator('[data-read-filter="read"]').click();await expect(page.locator('.ebay-conversation-row')).toHaveCount(0);await expect(page.locator('[data-read-filter="unread"] b')).toHaveText('1');
 await page.locator('[data-read-day="-1"]').click();await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);
 await page.locator('[data-read-all-dates]').click();await expect(date).toHaveValue('');await expect(page.locator('[data-read-filter="read"]')).toHaveAttribute('aria-pressed','true');
 await page.locator('[data-read-filter="all"]').click();await expect(page.locator('.ebay-conversation-row')).toHaveCount(32);
 assert.equal(await page.evaluate(()=>fixtureWrites.length),0,'date changes and opening a message are read-only');
});

for(const width of [320,390,1366])test(`Sender filter scopes Read, Unread and Important without changing receipts at ${width}px`,async t=>{
 const page=await open(t,width);
 await page.evaluate(()=>{
  fixtureConversations=fixtureConversations.slice(0,5);
  fixtureConversations.forEach((c,i)=>{
   c.conversation_type=i%2?'FROM_EBAY':'FROM_MEMBERS';
   c.other_party_username=i%2?'eBay':'ebay_buyer';
   c.latest_message_created_at=i===4?'2026-10-02T16:00:00Z':'2026-10-01T16:00:00Z';
   c.triage={important:i===1||i===2};
   if(i>=2)fixtureReadReceipts['message-'+c.id]={is_read:true,read_by:'Sandra'};
  });
 });
 const senders=page.getByRole('group',{name:'Message sender'});
 const sender=name=>senders.getByRole('button',{name,exact:true});
 const tab=name=>page.locator('[data-read-filter="'+name+'"]');
 const rows=page.locator('.ebay-conversation-row');
 await expect(sender('All senders')).toHaveAttribute('aria-pressed','true');
 const date=page.locator('[data-read-date]');
 await date.fill('2026-10-01');await date.press('Tab');
 await tab('unread').click();await expect(rows).toHaveCount(2);
 await sender('eBay').click();
 await expect(rows).toHaveCount(1);
 await expect(rows).toHaveAttribute('data-ebay-conversation-id','chat-1');
 await expect(sender('eBay')).toHaveAttribute('aria-pressed','true');
 await expect(tab('unread')).toHaveAttribute('aria-pressed','true');
 await expect(tab('all').locator('b')).toHaveText('2');
 for(const key of ['unread','important','read'])await expect(tab(key).locator('b')).toHaveText('1');
 await expect(page.locator('[data-ebay-detail-action="reply"]')).toHaveCount(0);
 await noOverflow(page);
 await page.screenshot({path:'test-results/triage-sender-'+width+'.png'});
 await tab('read').click();await expect(rows).toHaveAttribute('data-ebay-conversation-id','chat-3');
 await sender('Customers').click();await expect(rows).toHaveAttribute('data-ebay-conversation-id','chat-2');
 await expect(tab('read')).toHaveAttribute('aria-pressed','true');
 await expect(tab('important').locator('b')).toHaveText('0');
 await tab('important').click();await expect(rows).toHaveAttribute('data-ebay-conversation-id','chat-2');
 await sender('eBay').click();await expect(rows).toHaveAttribute('data-ebay-conversation-id','chat-1');
 await sender('All senders').click();await expect(rows).toHaveCount(2);
 await expect(date).toHaveValue('2026-10-01');
 assert.equal(await page.evaluate(()=>fixtureWrites.length),0);
});
test('Sender selection replaces a conflicting folder or source token, retains search and clears cleanly',async t=>{
 const page=await open(t,390);
 await page.evaluate(()=>{fixtureConversations[1].conversation_type='FROM_EBAY';});
 const group=page.locator('#triage-sender-filter');
 const rows=page.locator('.ebay-conversation-row');
 await page.locator('#triage-folder-select').selectOption('ebay_notifications');
 await expect(rows).toHaveCount(1);
 await expect(group.getByText('eBay',{exact:true})).toHaveAttribute('aria-pressed','true');
 await group.getByText('Customers').click();await expect(rows).toHaveCount(31);
 await group.getByText('All senders').click();await expect(rows).toHaveCount(32);
 const search=page.locator('#ebay-conversation-search');
 await search.fill('buyer source:member_message');await expect(rows).toHaveCount(31);
 await group.getByText('eBay',{exact:true}).click();
 await expect(search).toHaveValue('buyer');await expect(rows).toHaveAttribute('data-ebay-conversation-id','chat-1');
 await page.locator('#ebay-conversation-clear-filters').click();await expect(rows).toHaveCount(32);
 await expect(group.getByText('All senders')).toHaveAttribute('aria-pressed','true');
});
test('Sender stays in sync with the Source options and switching from the old Unread folder',async t=>{
 const page=await open(t,390);
 await page.evaluate(()=>{
  fixtureConversations[1].conversation_type='FROM_EBAY';
  fixtureReadReceipts['message-chat-1']={is_read:true,read_by:'Sandra'};
 });
 await page.locator('#triage-folder-select').selectOption('unread');
 await page.locator('[data-triage-sender="platform_notification"]').click();
 await expect(page.locator('[data-read-filter="all"] b')).toHaveText('0');
 await page.locator('[data-read-filter="read"]').click();
 await expect(page.locator('.ebay-conversation-row')).toHaveAttribute('data-ebay-conversation-id','chat-1');
 await page.locator('#ebay-conversation-filter-toggle').click();
 const modal=page.getByRole('dialog',{name:'Find the exact chats you need'});
 await expect(modal.locator('[data-ebay-filter-group="sourceTypes"][value="platform_notification"]')).toBeChecked();
 await modal.locator('label:has([data-ebay-filter-group="sourceTypes"][value="member_message"])').click();
 await expect(modal.locator('[data-ebay-filter-group="sourceTypes"][value="platform_notification"]')).not.toBeChecked();
 await modal.getByRole('button',{name:'Close filters'}).click();
 await expect(page.locator('[data-triage-sender="member_message"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('[data-read-filter="read"] b')).toHaveText('0');
 await expect(page.locator('[data-read-filter="unread"] b')).toHaveText('31');
});
test('Sender totals include later pages, reset paging and cannot reinsert an unrelated deep link',async t=>{
 const page=await open(t,1366,{sourceEntry:true});
 await page.evaluate(()=>{
  const sample=fixtureConversations[0];
  fixtureConversations=Array.from({length:203},(_,n)=>({...sample,id:'chat-'+n,conversation_type:n<100?'FROM_MEMBERS':'FROM_EBAY'}));
  fixtureReads.length=0;
 });
 const group=page.locator('#triage-sender-filter');
 const rows=page.locator('.ebay-conversation-row');
 await group.getByText('eBay',{exact:true}).click();
 await expect(page.locator('[data-read-filter="unread"] b')).toHaveText('103');
 await expect(rows).toHaveCount(100);await expect(rows.first()).toHaveAttribute('data-ebay-conversation-id','chat-100');
 await page.locator('#ebay-conversation-load-more').click();await expect(rows).toHaveCount(103);
 assert.equal(await page.evaluate(()=>fixtureReads.some(r=>r.name==='by-id')),false);
 await group.getByText('Customers').click();await expect(rows).toHaveCount(100);
 await expect(page.locator('#ebay-conversation-load-more')).toBeHidden();
 assert.equal(await page.evaluate(()=>fixtureReads.filter(r=>r.name==='mailbox').at(-1).request.offset),0);
});
test('daily counts cover later pages and a stale date response cannot replace a newer selection',async t=>{
 const page=await open(t,390);
 await page.evaluate(()=>{
  const sample=fixtureConversations[0];fixtureConversations=Array.from({length:135},(_,n)=>({...sample,id:`chat-${n}`,other_party_username:`buyer_${n}`,latest_message_created_at:'2026-10-01T16:00:00Z'}));
 });
 const date=page.locator('[data-read-date]');await date.fill('2026-10-01');await date.press('Tab');await expect(page.locator('.ebay-conversation-row')).toHaveCount(100);await expect(page.locator('[data-read-filter="all"] b')).toHaveText('135');
 await page.locator('#ebay-conversation-load-more').click();await expect(page.locator('.ebay-conversation-row')).toHaveCount(135);await expect(page.locator('[data-read-filter="all"] b')).toHaveText('135');
 await page.evaluate(()=>fixtureDelayMailbox=true);await date.fill('2026-10-02');await date.press('Tab');await page.waitForFunction(()=>typeof finishMailboxReload==='function');
 await page.evaluate(()=>{window.oldDayRequest=finishMailboxReload;fixtureDelayMailbox=false;});await date.fill('2026-10-01');await date.press('Tab');await expect(page.locator('.ebay-conversation-row')).toHaveCount(100);
 await page.evaluate(()=>oldDayRequest());await expect(page.locator('[data-read-filter="all"] b')).toHaveText('135');await expect(date).toHaveValue('2026-10-01');
 await page.evaluate(()=>fixtureFailMailbox=true);await date.fill('2026-10-03');await date.press('Tab');await expect(page.locator('[data-read-results]')).toContainText('Could not load');await expect(page.locator('.ebay-conversation-row')).toHaveCount(0);await expect(page.locator('[data-read-filter="all"] b')).toHaveText('—');
 await page.locator('#ebay-conversation-refresh').click();await expect(page.locator('[data-read-filter="all"] b')).toHaveText('0');await expect(page.locator('[data-read-results]')).toBeHidden();
});
for(const width of [390,1366])test(`Order entry ${width}px opens the correct chat inside the actual triage workspace`,async t=>{
 const page=await open(t,width,{orderEntry:true});await expect(page.locator('#order-chat-entry')).toContainText('Gold chain');await expect(page.locator('.ebay-message-bubble')).toBeVisible();await expect(page.getByRole('button',{name:'Reply',exact:true})).toBeVisible();await noOverflow(page);
 assert.ok(new URL(page.url()).searchParams.get('ebayConversationDbId')==='chat-0');assert.equal(await page.evaluate(()=>fixtureWrites.length),0);
 await page.screenshot({path:`test-results/order-chat-${width}-integrated.png`});
});
for(const width of [320,390,768,1024,1366,1920])test(`Messaging ${width}px: inbox first, conversation, task and filters remain usable`,async t=>{
 const page=await open(t,width);await noOverflow(page);
 await page.screenshot({path:`test-results/triage-${width}-inbox-local.png`});
 const first=page.locator('.ebay-conversation-row').first();assert.ok((await first.boundingBox()).y<580,`inbox must be visible without scrolling past tools: ${(await first.boundingBox()).y}`);
 assert.equal(await page.evaluate(()=>fixtureReads.some(r=>r.name==='dashboard')),false,'collapsed operations dashboard must not load');
 await page.screenshot({path:`test-results/triage-${width}-inbox-local.png`});
 await first.click();
 await expect(page.locator('.ebay-message-bubble')).toBeVisible();
 if(width<1021)await expect(page.locator('.ebay-conversation-list-panel')).toBeHidden();
 await noOverflow(page);
 await page.getByRole('button',{name:'Reply',exact:true}).click();
 await expect(page.locator('[name="draftText"]')).toBeFocused();
 await page.locator('[name="draftText"]').fill('I will check the certificate.');
 await page.locator('[data-ebay-message-task-action="create"]').first().click();
 await expect(page.getByRole('dialog',{name:'Create task'})).toBeVisible();
 await page.locator('[name="taskDescription"]').fill('Find the certificate before shipping.');
 await page.locator('[name="assignedToUserId"]').selectOption('worker');
 await noOverflow(page);
 await page.screenshot({path:`test-results/triage-${width}-task-local.png`});
 await page.getByRole('button',{name:'Close task creator'}).click();
 await expect(page.locator('[name="draftText"]')).toHaveValue('I will check the certificate.');
 if(width<1021)await page.locator('[data-ebay-mobile-view="inbox"]').click();
 await page.getByRole('button',{name:'Filters',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Find the exact chats you need'})).toBeVisible();await noOverflow(page);
 await page.getByRole('button',{name:'Done',exact:true}).click();
 assert.equal(await page.evaluate(()=>fixtureWrites.length),0,'UI inspection must not submit messages or tasks');
});
for(const kind of ['work','decision'])for(const linked of [false,true])test(`${kind} task, ${linked?'order line':'message'}: draft survives failure and routes once`,async t=>{
 const page=await open(t,390,{linked});
 await page.locator('.ebay-conversation-row').first().click();
 await page.locator('[data-ebay-message-task-action="create"]').first().click();
 await page.locator(`[name="message-task-request-kind"][value="${kind}"]`).check();
 if(!linked)await page.locator('[name="taskTargetKey"][value="chat"]').check();
 await page.locator('[name="taskDescription"]').fill('Please confirm this certificate.');
 await page.locator('[name="assignedToUserId"]').selectOption('worker');
 await page.evaluate(()=>fixtureFailSave=true);
 const submit=page.locator('[data-ebay-message-task-form] button[type="submit"]');await submit.click();
 await expect(page.getByText('Network unavailable — try again',{exact:true})).toBeVisible();
 await expect(page.locator('[name="taskDescription"]')).toHaveValue('Please confirm this certificate.');
 await expect(page.locator(`[name="message-task-request-kind"][value="${kind}"]`)).toBeChecked();
 await page.evaluate(()=>{fixtureFailSave=false;fixtureDelaySave=true;});await submit.click();
 await expect(submit).toBeDisabled();await expect(page.getByRole('button',{name:'Close task creator'})).toBeDisabled();
 await page.evaluate(()=>finishFixtureSave());
 await expect(page.getByRole('dialog',{name:'Create task'})).toBeHidden();
 const writes=await page.evaluate(()=>fixtureWrites);assert.equal(writes.length,2);const write=writes[1];
 assert.equal(write.name,'create_task_request');assert.equal(write.args._source,linked?'linked_message':'message');assert.equal(write.args._request_kind,kind);assert.equal(write.args._details._assigned_to_user_id,'worker');
 if(linked)assert.deepEqual(write.args._details._order_line_ids,['line-1']);
 await expect(page.locator('.triage-task-strip')).toContainText(kind==='decision'?'Decision: Sandra':'Next: Sandra');
 await page.getByRole('button',{name:'View updates',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'jewelrybuyer',exact:true})).toBeVisible();
 assert.equal(await page.evaluate(()=>fixtureReads.some(r=>r.name==='list_ebay_conversation_task_workspace'&&r.args._include_events)),true);
});
test('unrelated redraw keeps saved reply and expanded details; unchanged markup keeps DOM',async t=>{
 const page=await open(t,1366);const input=page.locator('[name="draftText"]');await input.fill('Please check this');
 await page.evaluate(()=>{const input=document.querySelector('[name="draftText"]');input.focus();input.setSelectionRange(4,4);window.oldInput=input;});
 await page.locator('.triage-conversation-more > summary').click();await input.focus();
 await page.locator('[data-ebay-panel-toggle="folders"]').click();
 assert.equal(await page.evaluate(()=>oldInput===document.querySelector('[name="draftText"]')),false,'first render incorporates draft text');
 await input.focus();await page.evaluate(()=>{document.querySelector('[name="draftText"]').setSelectionRange(4,4);window.oldInput=document.querySelector('[name="draftText"]');});
 await page.locator('[data-ebay-panel-toggle="folders"]').click();
 assert.equal(await page.evaluate(()=>oldInput===document.querySelector('[name="draftText"]')),true,'unrelated changes do not replace composer');
 await expect(page.locator('.triage-conversation-more')).toHaveAttribute('open','');
 await expect(input).toHaveValue('Please check this');
});

test('refresh finishing while writing preserves the latest conversation, draft and caret',async t=>{
 const page=await open(t,1366);
 await page.evaluate(()=>fixtureDelayMailbox=true);
 await page.locator('#ebay-conversation-refresh').click();
 await page.waitForFunction(()=>typeof finishMailboxReload==='function');
 await page.locator('.ebay-conversation-row').nth(1).click();
 const input=page.locator('[name="draftText"]');await input.fill('I will check your order.');
 await page.evaluate(()=>document.querySelector('[name="draftText"]').setSelectionRange(7,7));
 await page.evaluate(()=>{fixtureDelayMailbox=false;finishMailboxReload();});
 await expect(page.locator('#ebay-conversation-status')).toContainText('Inbox loaded');
 await expect(page.locator('[data-triage-selected]')).toHaveAttribute('data-triage-selected','chat-1');
 await expect(input).toHaveValue('I will check your order.');await expect(input).toBeFocused();
 assert.equal(await input.evaluate(el=>el.selectionStart),7);
});
test('a slow earlier search cannot overwrite the latest search results',async t=>{
 const page=await open(t,390);const search=page.getByRole('searchbox',{name:'Search eBay conversations'});
 await search.fill('slow');await page.waitForFunction(()=>typeof finishSlowSearch==='function');
 await search.fill('jewelrybuyer');await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);
 await expect(page.locator('#ebay-conversation-status')).toContainText('Inbox loaded');
 await page.evaluate(()=>finishSlowSearch());
 await expect(page.locator('.ebay-conversation-row')).toHaveCount(1);await expect(search).toHaveValue('jewelrybuyer');
});
test('phone can return to the same inbox row and use all folders',async t=>{
 const page=await open(t);const row=page.locator('.ebay-conversation-row').nth(12);
 await row.scrollIntoViewIfNeeded();const before=(await row.boundingBox()).y;
 await row.click();await expect(page.locator('.ebay-conversation-detail-panel')).toBeVisible();
 await page.locator('[data-ebay-mobile-view="inbox"]').click();
 await expect.poll(async()=>Math.abs((await row.boundingBox()).y-before)).toBeLessThan(80);
 const select=page.getByRole('combobox',{name:'Message folder'});assert.ok(await select.locator('option').count()>4);
 await select.selectOption({label:'Unread (28)'});
 await expect(page.locator('#ebay-conversation-status')).toContainText('Inbox loaded');
 assert.equal(await page.evaluate(()=>fixtureReads.filter(r=>r.name==='mailbox').at(-1).request.systemFilter),'unread');
});

test('reconnected mailbox catches replies without losing the composed draft',async t=>{
 const page=await open(t,1366);const input=page.locator('[name="draftText"]');await input.fill('Unsent reply remains here');
 await page.evaluate(()=>{
  fixtureSubscribe('CHANNEL_ERROR');
  fixtureExtraMessages=[{id:'new-reply',conversation_id:'chat-0',direction:'inbound',body:'A reply sent while disconnected',created_at:new Date().toISOString()}];
  fixtureSubscribe('SUBSCRIBED');
 });
 await expect(page.locator('#ebay-conversation-detail')).toContainText('A reply sent while disconnected');
 await expect(input).toHaveValue('Unsent reply remains here');
});

test('late HTTP response cannot erase a newer realtime reply',async t=>{
 const page=await open(t,1366);
 await page.evaluate(()=>{fixtureDelayMessages=true;window.dispatchEvent(new Event('online'));});
 await page.waitForFunction(()=>typeof finishMessageFetch==='function');
 await page.evaluate(()=>{
  window.finishOldMessageFetch=finishMessageFetch;fixtureDelayMessages=false;
  fixtureExtraMessages=[{id:'live-reply',conversation_id:'chat-0',direction:'inbound',message_body:'New reply wins the race',created_at_ebay:new Date().toISOString()}];
  fixtureRealtime.ebay_conversation_messages({new:fixtureExtraMessages[0]});
 });
 await expect(page.locator('#ebay-conversation-detail')).toContainText('New reply wins the race');
 await page.evaluate(()=>finishOldMessageFetch());
 await expect(page.locator('#ebay-conversation-detail')).toContainText('New reply wins the race');
});

test('Refresh checks eBay as well as saved data; repeated selection uses fresh cache',async t=>{
 const page=await open(t,1366);
 const before=await page.evaluate(()=>fixtureReads.filter(r=>r.name==='messages').length);
 await page.locator('.ebay-conversation-row').first().click();await page.locator('.ebay-conversation-row').first().click();
 assert.equal(await page.evaluate(()=>fixtureReads.filter(r=>r.name==='messages').length),before);
 await page.locator('#ebay-conversation-refresh').click();
 await expect.poll(()=>page.evaluate(()=>fixtureReads.filter(r=>r.name==='provider-sync').length)).toBe(1);
 assert.equal(await page.evaluate(()=>fixtureReads.find(r=>r.name==='provider-sync').values.syncRecentOrdersBeforeMessages),false);
});

for(const width of [390,1366])test(`Buyer order choices ${width}px: review, link, task target and undo`,async t=>{
 const page=await open(t,width,{linked:false,orderChoices:true});
 if(width<1021)await page.locator('.ebay-conversation-row').first().click();
 await expect(page.getByRole('button',{name:'View buyer orders',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'View buyer orders',exact:true}).click();
 await expect(page.getByRole('region',{name:'Buyer orders'})).toBeVisible();await noOverflow(page);
 const card=page.locator('.triage-buyer-order').filter({hasText:'Diamond chain'});
 await expect(card).toContainText('Oct 06, 2026');
 await card.getByRole('button',{name:'Link this order'}).click();
 await expect(card.getByRole('button',{name:'Remove selection'})).toBeVisible();
 await expect(page.locator('.ebay-context-compact-summary')).toContainText('Order linked');
 assert.deepEqual(await page.evaluate(()=>fixtureWrites.filter(w=>w.name==='select-order').map(w=>w.orderId)),['choice-2']);
 await page.screenshot({path:`test-results/triage-order-links-${width}.png`});
 if(width<1021)await page.locator('[data-ebay-mobile-view="message"]').click();
 await page.locator('[data-ebay-message-task-action="create"]').first().click();
 const taskDialog=page.getByRole('dialog',{name:'Create task'});
 await expect(taskDialog).toContainText('Entire pending order 02-22222-22222');await expect(taskDialog).not.toContainText('01-11111-11111');
 await page.getByRole('button',{name:'Close task creator'}).click();
 if(width<1021)await page.locator('[data-ebay-mobile-view="context"]').click();

 await card.getByRole('button',{name:'Remove selection'}).click();
 await expect(page.getByRole('button',{name:'Remove selection'})).toHaveCount(0);
 await expect(page.locator('.ebay-context-compact-summary')).toContainText('2 buyer orders available');
 await page.evaluate(()=>fixtureOrderLinkFail=true);
 await card.getByRole('button',{name:'Link this order'}).click();
 await expect(page.getByRole('alert')).toContainText('Could not save');
 await expect(card.getByRole('button',{name:'Link this order'})).toBeEnabled();
});

const replyPhotoFile = name => ({name,mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=','base64')});
for(const width of [390,1366])test(`Team notes at ${width}px save and reopen private photos and documents from the chat and history`,async t=>{
 const page=await open(t,width);
 if(width<1021)await page.locator('.ebay-conversation-row').first().click();
 const notes=page.locator('#triage-notes'),viewer=page.locator('#triage-note-viewer');
 const picker=notes.locator('[data-notes-files]'),preview=page.locator('[data-notes-preview]');
 const save=notes.getByRole('button',{name:'Save note'}),reply=page.locator('[name="draftText"]');
 const closeViewer=()=>viewer.getByRole('button',{name:'Close'}).click();
 await reply.fill('Buyer reply draft');
 await page.locator('[data-notes-add]').click();
 const choose=page.waitForEvent('filechooser');
 await notes.getByRole('button',{name:'Attach photos or documents'}).click();
 await (await choose).setFiles([replyPhotoFile('Bracelet.png'),notePdf,replyPhotoFile('Unrelated.png')]);
 await expect(notes.locator('[data-notes-selected] img')).toHaveCount(2);
 await notes.getByRole('button',{name:'Remove Unrelated.png'}).click();
 await expect(notes.locator('[data-note-file]')).toHaveCount(2);
 await expect(save).toBeEnabled();
 await notes.getByRole('button',{name:'Open Bracelet.png'}).click();
 await expect(viewer.locator('img')).toHaveJSProperty('naturalWidth',1);
 await closeViewer();
 assert.deepEqual(await page.evaluate(()=>[noteStorage.size,noteDownloads.length]),[0,0]);
 await noOverflow(page);
 assert.equal(await notes.evaluate(el=>el.scrollWidth>el.clientWidth),false);
 await page.screenshot({path:`test-results/triage-note-files-${width}.png`});
 await save.click();
 await expect(notes).toBeHidden();
 await expect(preview.locator('[data-note-file]')).toHaveCount(2);
 await expect(reply).toHaveValue('Buyer reply draft');
 await preview.getByRole('button',{name:'Open Bracelet.png'}).click();
 await expect(viewer.locator('img')).toHaveJSProperty('naturalWidth',1);
 await expect(viewer.getByText('Try again')).toBeHidden();
 await expect(viewer.locator('[data-file-tab]')).toHaveAttribute('href',/^blob:/);
 const download=page.waitForEvent('download');
 await viewer.getByText('Download',{exact:true}).click();
 assert.equal((await download).suggestedFilename(),'Bracelet.png');
 await closeViewer();
 await page.locator('[data-notes-add]').click();
 await expect(notes.locator('[data-notes-selected]')).toBeEmpty();
 await notes.locator('textarea').fill('Newer note about shipping');
 await save.click();
 await expect(preview).toContainText('Newer note');
 if(width<1021)await page.locator('[data-ebay-mobile-view="inbox"]').click();
 await page.locator('.ebay-conversation-row').nth(1).click();
 await expect(preview).toBeHidden();
 if(width<1021)await page.locator('[data-ebay-mobile-view="inbox"]').click();
 await page.locator('.ebay-conversation-row').first().click();
 await preview.locator('[data-notes-view]').click();
 await expect(notes.locator('article')).toHaveCount(2);
 await notes.locator('textarea').fill('Still writing another note');
 await page.screenshot({path:`test-results/triage-note-history-${width}.png`});
 await page.evaluate(()=>window.failNoteDownload=true);
 await notes.getByRole('button',{name:'Open Delivery confirmation.pdf'}).click();
 await expect(viewer).toContainText('Couldn’t open');
 await page.evaluate(()=>window.failNoteDownload=false);
 await viewer.getByRole('button',{name:'Try again'}).click();
 await expect(viewer.locator('iframe')).toHaveAttribute('src',/^blob:/);
 await expect(viewer.locator('[data-file-download]')).toHaveAttribute('download',notePdf.name);
 const pdfDownload=page.waitForEvent('download');
 await viewer.locator('[data-file-download]').click();
 assert.deepEqual(await readFile(await (await pdfDownload).path()),notePdf.buffer);
 await closeViewer();
 await expect(notes.locator('textarea')).toHaveValue('Still writing another note');
 await expect(picker).toBeEnabled();
 const state=await page.evaluate(()=>({uploads:noteUploads,notes:fixtureNotes,writes:fixtureWrites,downloads:noteDownloads}));
 assert.equal(state.notes[1].body,'');
 assert.equal(state.notes[1].attachments.length,2);
 assert.equal(state.uploads.length,2);
 assert.ok(state.uploads.every(u=>u.path.startsWith('me/chat-0/'+state.notes[1].id+'/')&&!u.options.upsert));
 assert.deepEqual(state.writes.map(w=>w.name),['add_ebay_conversation_note','add_ebay_conversation_note']);
 assert.deepEqual(state.downloads,[0,1,1].map(i=>state.notes[1].attachments[i].path));
 assert.doesNotMatch(JSON.stringify(state.writes),/blob:|data:|https?:/);
 await noOverflow(page);
});

test('Team notes preserve the draft and safely retry partial uploads and lost save responses',async t=>{
 const page=await open(t,1366);
 await page.locator('[data-notes-add]').click();
 const notes=page.locator('#triage-notes'),save=notes.locator('[type=submit]');
 await notes.locator('textarea').fill('Check delivery');
 await notes.locator('[data-notes-files]').setInputFiles([replyPhotoFile('box.png'),notePdf]);
 await page.evaluate(()=>{window.loseNoteUpload=2;window.fixtureLostNote=true;});
 await save.click();
 await expect(notes.getByRole('alert')).toContainText('Couldn’t upload');
 await expect(notes.locator('textarea')).toHaveValue('Check delivery');
 await expect(notes.locator('[data-note-file]')).toHaveCount(2);
 assert.deepEqual(await page.evaluate(()=>[fixtureWrites.length,noteUploads.length]),[0,2]);
 await save.click();
 await expect(notes.getByRole('alert')).toContainText('confirm the save');
 await save.click();
 await expect(notes).toBeHidden();
 await expect(page.locator('[data-notes-preview] [data-note-file]')).toHaveCount(2);
 const data=await page.evaluate(()=>({uploads:noteUploads,writes:fixtureWrites,notes:fixtureNotes.length,files:noteStorage.size}));
 assert.equal(data.uploads.length,3);
 assert.equal(data.uploads[1].path,data.uploads[2].path);
 assert.equal(data.writes.length,2);
 assert.deepEqual(data.writes[0],data.writes[1]);
 assert.equal(data.notes,1);
 assert.equal(data.files,2);
});

test('Team notes reject unsupported or oversized selections and discard abandoned uploads',async t=>{
 const page=await open(t,1366);
 await page.locator('[data-notes-add]').click();
 const notes=page.locator('#triage-notes'),picker=notes.locator('[data-notes-files]'),save=notes.locator('[type=submit]');
 await picker.setInputFiles([notePdf,{name:'unsafe.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')}]);
 await expect(notes.getByRole('alert')).toContainText('Choose a photo');
 await expect(save).toBeDisabled();
 await picker.setInputFiles({name:'unsafe.png',mimeType:'text/html',buffer:Buffer.from('<html/>')});
 await expect(notes.getByRole('alert')).toContainText('file type does not match');
 await expect(save).toBeDisabled();
 await picker.setInputFiles(Array(11).fill(notePdf));
 await expect(notes.getByRole('alert')).toContainText('up to 10 files');
 await picker.evaluate(input=>{
  const dt=new DataTransfer();
  dt.items.add(new File([new ArrayBuffer(15*1024*1024+1)],'oversize.pdf',{type:'application/pdf'}));
  input.files=dt.files;input.dispatchEvent(new Event('change'));
 });
 await expect(notes.getByRole('alert')).toContainText('15 MB');
 await expect(save).toBeDisabled();
 assert.equal(await page.evaluate(()=>noteUploads.length),0);
 await picker.setInputFiles([notePdf,replyPhotoFile('photo.png')]);
 await page.evaluate(()=>window.failNoteUpload=2);
 await save.click();
 await expect(notes.getByRole('alert')).toContainText('Couldn’t upload');
 assert.equal(await page.evaluate(()=>noteStorage.size),1);
 await notes.locator('[data-notes-close]').click();
 await page.waitForFunction(()=>noteStorage.size===0);
 await page.locator('[data-notes-add]').click();
 await expect(save).toBeDisabled();
 await expect(notes.locator('[data-note-file]')).toHaveCount(0);
});

test('Team notes allow paste and drop, render text as text and download Office files privately',async t=>{
 const page=await open(t,1366);
 await page.locator('[data-notes-add]').click();
 const notes=page.locator('#triage-notes'),viewer=page.locator('#triage-note-viewer');
 await notes.locator('textarea').evaluate(input=>{
  const paste=new DataTransfer(),drop=new DataTransfer();
  paste.items.add(new File(['screenshot'],'clipboard.png',{type:'image/png'}));
  drop.items.add(new File(['<img src=x onerror=alert()>'],'delivery & tracking.txt',{type:'text/plain'}));
  drop.items.add(new File(['Office document'],'report.docx',{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));
  input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:paste,bubbles:true,cancelable:true}));
  input.dispatchEvent(new DragEvent('drop',{dataTransfer:drop,bubbles:true,cancelable:true}));
 });
 await expect(notes.locator('[data-note-file]')).toHaveCount(3);
 await notes.locator('[type=submit]').click();
 await expect(notes).toBeHidden();
 await page.getByRole('button',{name:'Open delivery & tracking.txt'}).click();
 await expect(viewer.locator('pre')).toHaveText('<img src=x onerror=alert()>');
 await expect(viewer.locator('img')).toHaveCount(0);
 await expect(viewer.locator('[data-file-tab]')).toBeHidden();
 await viewer.locator('[data-file-close]').click();
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download report.docx'}).click();
 assert.equal((await download).suggestedFilename(),'report.docx');
 await expect(viewer.locator('iframe')).toHaveCount(0);
});

for(const width of [390,1366])test(`Photo replies ${width}px preview, save, improve and send the selected photos`,async t=>{
 const page=await open(t,width,{photoReply:true});
 await page.route('https://i.ebayimg.com/**',route=>route.fulfill({contentType:'image/png',body:replyPhotoFile('photo.png').buffer}));
 await page.locator('.ebay-conversation-row').first().click();
 await page.getByRole('button',{name:'Reply',exact:true}).click();
 await page.locator('[name="draftText"]').fill('Here is a photo of your order.');
 await page.locator('[data-ebay-reply-photos]').setInputFiles([replyPhotoFile('packing.png'),replyPhotoFile('receipt.png')]);
 await expect(page.locator('.triage-reply-photo-grid img')).toHaveCount(2);
 await expect(page.locator('[name="draftText"]')).toHaveValue('Here is a photo of your order.');
 await page.getByRole('button',{name:'Remove receipt.png',exact:true}).click();
 await expect(page.locator('.triage-reply-photo-grid img')).toHaveCount(1);
 await noOverflow(page);
 await page.locator('.triage-reply-photos').scrollIntoViewIfNeeded();
 await page.screenshot({path:`test-results/triage-reply-photos-${width}.png`});
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect(page.locator('[data-ebay-draft-action="send"]')).toBeEnabled();
 await expect(page.locator('.triage-reply-photo-grid img')).toHaveCount(1);
 await page.getByRole('button',{name:'Improve Text',exact:true}).click();
 await expect(page.locator('[name="draftText"]')).toHaveValue('Here is the requested packing photo.');
 await expect(page.locator('.triage-reply-photo-grid img')).toHaveCount(1);
 await page.evaluate(()=>fixturePhotoSendFail=true);
 await page.locator('[data-ebay-draft-action="send"]').click();
 await expect(page.locator('.ebay-conversation-detail')).toContainText('Send failed');
 await expect(page.locator('.triage-reply-photo-grid img')).toHaveCount(1);
 await page.evaluate(()=>fixturePhotoSendFail=false);
 await page.locator('[data-ebay-draft-action="send"]').click();
 await expect(page.locator('.ebay-message-row.is-outbound .ebay-message-media-grid img')).toHaveCount(1);
 const actions=await page.evaluate(()=>fixtureWrites.filter(w=>w.name==='photo-reply-action'));
 assert.deepEqual(actions.map(w=>w.args.mode),['save_edit','improve','send','send']);
 assert.ok(actions.every(w=>w.args.replyPhotos.length===1&&w.args.replyPhotos[0].mediaName==='packing.png'));
});

test('Photo replies validate selection and keep the message after upload failure',async t=>{
 const page=await open(t,390,{photoReply:true});
 await page.locator('.ebay-conversation-row').first().click();
 await page.getByRole('button',{name:'Reply',exact:true}).click();
 await page.locator('[name="draftText"]').fill('Please see the photo.');
 await page.locator('[data-ebay-reply-photos]').setInputFiles(Array.from({length:6},(_,i)=>replyPhotoFile(`photo-${i}.png`)));
 await expect(page.locator('.triage-reply-photos [role="alert"]')).toContainText('up to five');
 await page.locator('[data-ebay-reply-photos]').setInputFiles({name:'unsafe.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')});
 await expect(page.locator('.triage-reply-photos [role="alert"]')).toContainText('JPG, PNG, or WebP');
 assert.equal(await page.evaluate(()=>fixtureWrites.filter(w=>w.name==='upload-photo').length),0);
 await page.evaluate(()=>fixturePhotoUploadFail=true);
 await page.locator('[data-ebay-reply-photos]').setInputFiles(replyPhotoFile('packing.png'));
 await expect(page.locator('.triage-reply-photos [role="alert"]')).toContainText('upload interrupted');
 await expect(page.locator('[name="draftText"]')).toHaveValue('Please see the photo.');
 assert.equal(await page.evaluate(()=>fixtureWrites.filter(w=>w.name==='photo-reply-action').length),0);
 await expect(page.locator('[data-ebay-draft-action="send"]')).toBeEnabled();
});


test('Photo replies stay with their own conversation when switching buyers',async t=>{
 const page=await open(t,1366,{photoReply:true});
 await page.locator('.ebay-conversation-row').first().click();
 await page.getByRole('button',{name:'Reply',exact:true}).click();
 await page.locator('[name="draftText"]').fill('Photo for the first buyer.');
 await page.locator('[data-ebay-reply-photos]').setInputFiles(replyPhotoFile('first-buyer.png'));
 await expect(page.locator('.triage-reply-photo-grid img')).toHaveCount(1);
 await page.locator('.ebay-conversation-row').nth(1).click();
 await page.getByRole('button',{name:'Reply',exact:true}).click();
 await expect(page.locator('.triage-reply-photo-grid img')).toHaveCount(0);
 await page.locator('.ebay-conversation-row').first().click();
 await page.getByRole('button',{name:'Reply',exact:true}).click();
 await expect(page.locator('.triage-reply-photo-grid img')).toHaveCount(1);
 await expect(page.locator('[name="draftText"]')).toHaveValue('Photo for the first buyer.');
});
