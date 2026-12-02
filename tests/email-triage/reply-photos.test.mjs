import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {test} from 'node:test';

const source = await readFile(new URL('../../supabase/functions/ebay-conversation-draft/index.ts', import.meta.url), 'utf8');
function app() {
  const scope = vm.createContext({console, crypto, TextEncoder, TextDecoder, Request, Response, File, FormData,
    AbortSignal, URLSearchParams, btoa, setTimeout, clearTimeout,
    Deno:{env:{get:name=>name==='SUPABASE_SERVICE_ROLE_KEY'?'test-signing-key':undefined}}});
  const body=source.replace(/^import[\s\S]*?from\s+"[^"]+";\s*/gm,'');
  vm.runInContext(stripTypeScriptTypes(body.slice(0,body.lastIndexOf('serve(async')), {mode:'transform'}),scope);
  const run=code=>vm.runInContext(code,scope);
  return {scope,run};
}
async function photoFixture() {
  const a=app();
  await a.run(`var photo={mediaName:'packing.jpg',mediaType:'IMAGE',mediaUrl:'https://i.ebayimg.com/images/packing.jpg',
    conversationId:'conversation-one',expiresAt:new Date(Date.now()+86400000).toISOString()};
    replyPhotoSignature(photo).then(signature=>photo.signature=signature);`);
  return a;
}

test('only server-uploaded photos for the selected conversation may be attached',async()=>{
  const a=await photoFixture();
  assert.equal((await a.run(`validateReplyPhotos([photo],'conversation-one')`)).length,1);
  for(const expression of [
    `validateReplyPhotos([photo],'conversation-two')`,
    `validateReplyPhotos([{...photo,mediaUrl:'https://example.test/private.jpg'}],'conversation-one')`,
    `validateReplyPhotos([{...photo,mediaName:'changed.jpg'}],'conversation-one')`,
    `validateReplyPhotos([{...photo,signature:'forged'}],'conversation-one')`,
    `validateReplyPhotos(Array(6).fill(photo),'conversation-one')`,
    `validateReplyPhotos({},'conversation-one')`,
  ]) await assert.rejects(a.run(expression),error=>error.phase==='photos');
});

test('expired photos require replacement before sending',async()=>{
  const a=await photoFixture();
  await a.run(`photo.expiresAt='2000-01-01T00:00:00Z';replyPhotoSignature(photo).then(signature=>photo.signature=signature)`);
  await assert.rejects(a.run(`validateReplyPhotos([photo],'conversation-one')`),error=>error.code==='reply_photo_expired');
});

test('eBay request contains native image attachments without internal signatures',async()=>{
  const a=await photoFixture();
  const result=JSON.parse(a.run(`JSON.stringify(ebaySendRequestBody({ebay_conversation_id:'ebay-one'},'Packing photo',[photo]))`));
  assert.deepEqual(result,{conversationId:'ebay-one',messageText:'Packing photo',emailCopyToSender:false,
    messageMedia:[{mediaName:'packing.jpg',mediaType:'IMAGE',mediaUrl:'https://i.ebayimg.com/images/packing.jpg'}]});
  assert.equal(a.run(`'messageMedia' in ebaySendRequestBody({ebay_conversation_id:'ebay-one'},'Text only')`),false);
});

test('photo-only edits persist and remove the previous approval',async()=>{
  const a=await photoFixture();
  a.run(`var saved,removed=0;var draft={id:'draft',conversation_id:'conversation-one',final_text:'Packing photo',input_snapshot:{draft_request:{manual_send_bypass:true}}};
    var db={from(){const q={update(value){saved=value;return q;},eq(){return q;},select(){return q;},async single(){return {data:{...draft,...saved}};}};return q;}};
    insertApprovalRemoval=async()=>{removed++;};`);
  const result=await a.run(`saveDraftTextIfChanged(db,draft,'Packing photo',{userId:'admin'},null,[photo])`);
  assert.equal(result.input_snapshot.reply_photos.length,1);
  assert.equal(result.input_snapshot.draft_request.manual_send_bypass,true);
  assert.equal(a.run('removed'),1);
  a.scope.draft=result;
  await a.run(`saveDraftTextIfChanged(db,draft,'Packing photo',{userId:'admin'},null,[])`);
  assert.equal(a.run('saved.input_snapshot.reply_photos.length'),0);
  assert.equal(a.run('removed'),2);
});

test('sent timeline messages preserve their photo attachments',async()=>{
  const a=await photoFixture();
  a.run(`var saved;var db={from(){const q={update(){return q;},eq(){return q;},upsert(row){saved=row;return q;},select(){return q;},async single(){return {data:{id:'sent',...saved}};}};return q;}};`);
  await a.run(`persistLocalOutboundMessage(db,{conversation:{id:'conversation-one',ebay_conversation_id:'ebay-one'},targetMessage:{},
    draft:{id:'draft',reply_photos:[photo]},attempt:{id:'attempt'},messageText:'Packing photo',providerId:'provider',
    sentAt:new Date().toISOString(),admin:{userId:'admin',email:'admin@example.test'},providerCorrelation:null})`);
  assert.equal(a.run('saved.has_media'),true);
  assert.equal(a.run('saved.media_count'),1);
  assert.equal(a.run('saved.message_media[0].mediaType'),'IMAGE');
  assert.equal(a.run('publicDraft({input_snapshot:{reply_photos:[photo]}}).reply_photos.length'),1);
});

test('upload validates image bytes and only calls eBay media, never message send',async()=>{
  const a=app(), requests=[];
  a.scope.resolveEbayConversation=async()=>({id:'conversation-one'});
  a.scope.fetch=async(url,options)=>{requests.push({url,options});return new Response(JSON.stringify({imageUrl:'https://i.ebayimg.com/images/thumbnail.png',maxDimensionImageUrl:'https://i.ebayimg.com/images/upload.png',expirationDate:new Date(Date.now()+86400000).toISOString()}),{status:201});};
  a.run(`refreshEbayToken=async(scope)=>{if(!scope.endsWith('/sell.inventory'))throw Error('Wrong scope');return 'fixture';};`);
  const request=file=>{const form=new FormData();form.set('conversationId','conversation-one');form.set('photo',file);return new Request('https://example.test',{method:'POST',body:form});};
  a.scope.req=request(new File(['not an image'],'wrong.png',{type:'image/png'}));
  await assert.rejects(a.run('uploadReplyPhoto(req,{})'),error=>error.code==='invalid_reply_photo_format');
  assert.equal(requests.length,0);
  a.scope.req=request(new File([Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0])],'photo.png',{type:'image/png'}));
  const result=await a.run('uploadReplyPhoto(req,{})');
  assert.equal(result.photo.mediaType,'IMAGE');
  assert.equal(result.photo.mediaUrl,'https://i.ebayimg.com/images/upload.png');
  assert.equal(result.safety.messagesSent,0);
  assert.equal(requests.length,1);
  assert.match(requests[0].url,/\/image\/create_image_from_file$/);
  assert.equal(requests[0].options.body.get('image').name,'photo.png');
  assert.equal(requests[0].options.headers['Content-Type'],undefined,'multipart boundary is generated by fetch');
});


test('send pipeline passes photos to eBay once and rejects duplicate delivery',async()=>{
 const a=await photoFixture();
 a.run(`var providerCalls=[],attempts=[],draft={id:'draft',conversation_id:'conversation-one',target_message_id:'target',
   draft_status:'saved',source_mode:'operator_edit',validation_status:'valid',is_current:true,final_text:'Packing photo',
   input_snapshot:{reply_photos:[photo]}};
  loadDraftById=async()=>draft;
  loadCurrentLatestMessage=async()=>null;staleStatus=()=>({is_stale:false});
  loadTargetMessage=async()=>({id:'target',direction:'inbound',ebay_message_id:'buyer-message'});
  resolveEbayConversation=async()=>({id:'conversation-one',ebay_conversation_id:'ebay-one'});
  loadSendAttemptsForKey=async()=>attempts;
  insertInitialSendAttempt=async(_,row)=>{const saved={id:'attempt',...row};attempts.push(saved);return saved;};
  updateSendAttempt=async(_,id,row)=>Object.assign(attempts.find(a=>a.id===id),row);
  refreshEbayToken=async()=> 'fixture-token';
  ebayPost=async(_,path,body)=>{providerCalls.push({path,body});return {ok:true,status:201,payload:{messageId:'provider-one'},headers:{}};};
  persistLocalOutboundMessage=async()=>({id:'outbound'});
  markDraftSent=async()=>{draft.draft_status='sent';};
  markConversationWaitingOnBuyerAfterSend=async()=>({});
  viewDrafts=async()=>({ok:true,current_draft:publicDraft(draft)});
  latestApprovalForDraft=async()=>null;
  insertDuplicateSendAttempt=async()=>({id:'duplicate',attempt_status:'duplicate'});`);
 const result=await a.run(`sendDraft({}, {draftId:'draft',conversationId:'conversation-one',sendConfirmed:true}, {userId:'admin',email:'admin@example.test'})`);
 assert.equal(result.safety.messagesSent,1);
 assert.equal(a.run('providerCalls.length'),1);
 assert.equal(a.run('providerCalls[0].body.messageMedia[0].mediaUrl'),'https://i.ebayimg.com/images/packing.jpg');
 const duplicate=await a.run(`sendDraft({}, {draftId:'draft',conversationId:'conversation-one',sendConfirmed:true}, {userId:'admin',email:'admin@example.test'})`);
 assert.equal(duplicate.duplicate_prevented,true);
 assert.equal(a.run('providerCalls.length'),1);
});


test('browser API uploads multipart files and passes photos through draft actions',async()=>{
 const apiSource=await readFile(new URL('../../email-triage.api.js',import.meta.url),'utf8');
 const requests=[];
 const scope=vm.createContext({console,FormData,File,AbortController,setTimeout,clearTimeout,
  window:{SUPABASE_URL:'https://project.example.test',SUPABASE_ANON_KEY:'anon',setTimeout,clearTimeout},
  fetch:async(url,options)=>{requests.push({url,options});return {ok:true,json:async()=>({ok:true})};}});
 vm.runInContext(apiSource,scope);
 const context={client:{auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})}}};
 const file=new File(['fixture'],'packing.png',{type:'image/png'});
 await scope.window.EmailTriageApi.uploadEbayReplyPhoto(context,'conversation-one',file);
 assert.equal(requests[0].options.headers['Content-Type'],undefined);
 assert.equal(requests[0].options.body.get('photo').name,'packing.png');
 assert.equal(requests[0].options.body.get('conversationId'),'conversation-one');
 await scope.window.EmailTriageApi.requestEbayConversationDraftAction(context,{mode:'save_edit',conversationId:'conversation-one',draftText:'Photo',replyPhotos:[{mediaName:'packing.png'}]});
 assert.equal(requests[1].options.headers['Content-Type'],'application/json');
 assert.equal(JSON.parse(requests[1].options.body).replyPhotos[0].mediaName,'packing.png');
});
