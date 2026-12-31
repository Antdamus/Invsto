(async()=>{
 const now=new Date().toISOString(),future=new Date(Date.now()+86400000).toISOString();
 const people=[{user_id:'otello',display_name:'Otello Guillen',email:'otello@example.test',role:'admin',active:true},{user_id:'me',display_name:'Jose',email:'jose@example.test',role:'admin',active:true},{user_id:'staff',display_name:'Sandra',email:'sandra@example.test',role:'employee',active:true}];
 const rows=Array.from({length:36},(_,i)=>({id:`case-${i}`,source_lane:i%3===0?'return':i%3===1?'inquiry':'payment_dispute',issue_kind:i%3===0?'return':i%3===1?'request':'dispute',ebay_return_id:`5400123${i}`,order_id:'order-1',order_number:'01-12345-12345',buyer_username:i===0?'alex.watches':`buyer.${i}`,item_title:i===0?'Cartier Panthère · certificate and bracelet inspection':'Jewelry item from the live sale',return_reason:'Item not as described',status:'open',ebay_status:'OPEN',synced_at:now,ebay_due_at:future,open_tasks:1,next_user:'me',opened_at:new Date(Date.now()-i*86400000).toISOString(),order_placed_at:new Date(Date.now()-(40-i)*86400000).toISOString(),item_value:150+i*100,item_currency:'USD',linked_line_count:1,updated_at:now,raw_payload:{},mine:i%2===0,following:i%2!==0}));
 if(location.search.includes('disputeFixture'))rows[2].raw_payload={ebayDetail:{paymentDisputeId:rows[2].ebay_return_id,paymentDisputeStatus:'OPEN',sellerResponse:'SELLER_CONTEST',note:'We reviewed the original order and supporting delivery documentation. The item was delivered as described. The attached receipt supports our response.\nPlease review the full supporting document.',evidence:[{evidenceId:'set-1',evidenceType:'PROOF_OF_AUTHENTICITY',providedDate:'2026-10-10T04:41:01Z',files:[{fileId:'file-1',name:'Supporting receipt.jpg',fileType:'image/jpeg'}]}]}};
 if(location.search.includes('returnStageFixture'))for(const [i,r] of rows.filter(r=>r.issue_kind==='return').entries())r.return_stage=['delivered','awaiting_shipment','in_transit','requested','received','partially_received','needs_review','unknown'][i%8];
 if(location.search.includes('refundFixture')){rows[0].return_stage='delivered';rows[0].return_refund='refunded';rows[0].return_refunded_at='2026-09-01T20:07:01.000Z';for(const [i,r] of rows.filter(r=>r.issue_kind==='return').slice(1).entries())r.return_refund=['partial','pending','failed'][i%3];}
 if(location.search.includes('outcomeFixture')){rows[2].ebay_status='CLOSED';rows[2].resolution_reason='SELLER_WON';rows[2].raw_payload={ebayDetail:{paymentDisputeId:rows[2].ebay_return_id,paymentDisputeStatus:'CLOSED',resolution:{reasonForClosure:'SELLER_WON'}}};}
 if(location.search.includes('outcomeFixture')){
  for(const i of [5,8,11]){rows[i].dispute_no_response_needed=true;rows[i].raw_payload={ebayDetail:{paymentDisputeId:rows[i].ebay_return_id,paymentDisputeStatus:'OPEN',availableChoices:[],sellerResponseDue:{}}};}
  rows[5].protection_status='FULLY_PROTECTED';rows[5].raw_payload.ebayDetail.resolution={protectionStatus:'FULLY_PROTECTED'};
  rows[11].protection_status='FULLY_PROTECTED';rows[11].ebay_status='ACTION_NEEDED';
 }
 if(location.search.includes('escalatedFixture')){
  const r=rows[2];r.source_lane='case';r.ebay_return_id='5388233234';r.ebay_due_at=null;r.buyer_username='return.case.preview';r.customer_name='Example Customer';
  r.provider_case={caseId:r.ebay_return_id,caseType:'RETURN',nextSteps:[],sellerResponseDue:{},caseContentOnHold:false};r.raw_payload={ebayDetail:r.provider_case};
 }
 const caseNotes=JSON.parse(sessionStorage.getItem('fixtureCaseNotes')||'[]');
 if(location.search.includes('contactFixture'))for(const r of rows){r.customer_name='Alexandra Taylor';if(r.issue_kind==='return'){r.shipping_name='Alexandra Taylor';r.shipping_address={line1:'123 Example Avenue',line2:'Building B · Apartment 204',city:'Boston',state:'MA',postal_code:'02108',country:'US'};}}
 if(location.search.includes('disputeFixture')){rows[2].seller_response='SELLER_CONTEST';rows[5].seller_response='SELLER_CONTEST';rows[5].ebay_status='ACTION_NEEDED';}
 let tasks=[{id:'task-1',return_case_id:'case-0',order_line_ids:['line-1'],title:'Inspect the returned watch',question:'Compare the watch, serial number and certificate with the original item photos. Record the condition before restocking.',status:'assigned',assigned_to_user_id:'me',assigned_by:'staff',created_by:'staff',metadata:{request_kind:'work'},created_at:now,updated_at:now,attachment_count:2}];
 if(location.search.includes('taskNotesFixture'))caseNotes.push({id:'fixture-note',return_case_id:'case-0',notes:'Package received. Keep the watch on hold until inspection is complete.',signed_by:'staff',created_at:now});
 if(location.search.includes('closeFixture')){rows[0].ebay_status='CLOSED';tasks[0].assigned_to_user_id=null;tasks[0].status='open';}
 if(location.search.includes('bulkFixture'))for(const i of [0,1,2,30,31])rows[i].ebay_status='CLOSED';
 const historyFixture=location.search.includes('historyFixture');
 const savedHistory=[{actor:'BUYER',action:'A CPS case was created.',description:'The item shows delivered but I did not receive it.',date:'2026-10-01T03:16:26Z'},
 {actor:'SYSTEM',action:'Reminder sent',date:'2026-10-03T07:00:54Z'},
 {actor:'BUYER',action:'A message was sent.',description:'Please follow up on my necklace.',date:'2026-10-04T17:00:49Z'},
 {actor:'SELLER',action:'Seller offered another solution.',description:'Please double-check your mailbox and ask your neighbors. We will review the delivery details.',date:'2026-10-04T17:57:18Z'},
 {actor:'SELLER',action:'Seller provided tracking information for shipment.',date:'2026-10-04T18:52:52Z'}];
 if(historyFixture){rows[0].source_lane='inquiry';rows[0].issue_kind='request';rows[0].raw_payload={ebayDetail:{inquiryId:rows[0].ebay_return_id,claimAmount:{value:97,currency:'USD'},inquiryHistoryDetails:{additionalInfo:savedHistory[0].description}}};}
 const line={id:'line-1',item_title:'Cartier Panthère',item_number:'287000000001',quantity:1,fulfilled_quantity:1,line_status:'fulfilled'};
 window.fixtureCalls=[];window.fixtureWrites=[];window.fixtureHealth=null;window.SUPABASE_URL='https://project.supabase.co';
 window.fixtureUpdateCase=(changes,index=0)=>{rows[index]={...rows[index],...changes,updated_at:new Date(Date.now()+1000).toISOString()};};
 window.fixtureSetTasks=value=>{tasks=value;};window.fixtureEvidence=null;window.fixtureLookup={matches:[]};window.fixtureItems=[];
 if(location.search.includes('bulkFixture'))window.fixtureItems=[{return_case_id:'case-2',received_quantity:1,restocked_quantity:0,disposition:'quarantine'}];
 function query(table){let filters=[],one=false,lim=999;const q={select(){return q;},eq(k,v){filters.push([k,v]);return q;},in(){return q;},order(){return q;},overlaps(){return q;},contains(){return q;},or(){return q;},not(){return q;},range(){return q;},limit(n){lim=n;return q;},single(){one=true;return q;},maybeSingle(){one=true;return q;},then(resolve){
  fixtureCalls.push({table});let data=table==='employees'?people:table==='ebay_return_cases'?rows:table==='ebay_return_tasks'?tasks:table==='ebay_order_lines'?[line]:table==='ebay_return_items'?window.fixtureItems:table==='ebay_return_events'?[{id:'event-1',return_case_id:'case-0',action:'updated',notes:'The customer included the certificate. Inspect the clasp and compare with the original photos.',created_at:now,signed_by_email:'sandra@example.test',evidence_photos:[{bucket:'evidence',path:'watch.svg'}]}]:[];
  if(table==='customer_return_money_marks')data=rows.map(r=>r.money_mark).filter(Boolean).filter(r=>filters.every(([k,v])=>r[k]===v));
  if(table==='employees'||table==='ebay_return_cases'||table==='ebay_return_tasks'||(table==='ebay_return_items'&&location.search.includes('bulkFixture')))data=data.filter(r=>filters.every(([k,v])=>r[k]===v));
  return Promise.resolve({data:one?data[0]:data.slice(0,lim),error:null}).then(resolve);
 }};return q;}
 const db={storage:{from:()=>({upload:async()=>({error:null}),download:async()=>({data:new Blob(['test evidence bytes'],{type:'image/png'})})})},auth:{getSession:async()=>({data:{session:{user:{id:'me'}}}})},from:query,functions:{invoke:async(name,args)=>{fixtureCalls.push({invoke:name,args});if(args?.body?.action==='dispute_evidence')return {data:{url:'https://antdamus.github.io/Invsto/StoreWebsite/OG_Logo.png',mime_type:'image/png',archived:true}};return {data:{message:'Refresh queued. You can keep working.'}};}},rpc:async(name,args={})=>{
  if(name==='dispute_return_options')return {data:window.fixturePhysical||{returns:[],available:{'line-1':1}}};
  if(name==='plan_customer_dropoff'&&!args._dispute_id){
   fixtureWrites.push({name,args});if(window.fixturePlanFailure)return {error:{message:'Recheck the return items.'}};
   const target=rows.find(r=>r.id===(args._case_id||'case-0'));
   target.dropoff_status='expected';
   return {data:{id:target.id,created:true}};
  }
  if(name==='receive_customer_return'){
   fixtureWrites.push({name,args});
   const target=rows.find(r=>r.id===args._case_id);
   Object.assign(target,{received_at:now,status:'needs_review',dropoff_status:args._items[0].return_method==='in_person'?'received':null});
   return {data:{restocked_units:0}};
  }
  if(name==='create_dispute_return'||name==='plan_customer_dropoff'){
   fixtureWrites.push({name,args});
   if(window.fixturePhysicalFailure)return {error:{message:'Check the tracking number or leave it blank'}};
   const source=rows.find(r=>r.id===(args._dispute_id||args._case_id));
   rows[0]={...rows[0],buyer_username:source.buyer_username,ebay_return_id:null,ebay_status:null,dropoff_status:args._dispute_id?'expected':null,return_tracking_number:args._tracking,
    raw_payload:{manualOrderMatch:{line_ids:args._line_ids},disputeOrigin:{case_id:source.id,reference:source.ebay_return_id}}};
   window.fixturePhysical={returns:[{id:rows[0].id,status:'open',line_ids:args._line_ids}],available:{}};
   window.fixtureItems=args._line_ids.map(order_line_id=>({id:'expected-'+order_line_id,return_case_id:rows[0].id,
    order_line_id,item_title:line.item_title,expected_quantity:1,received_quantity:0,restocked_quantity:0,internal_item_id:null,disposition:'admin_review'}));
   return {data:{id:rows[0].id,created:true}};
  }
  if(name==='send_customer_issue_to_history'){
   if(args._accept_decision!==true)return {error:{message:'Review and accept the decision'}};
   fixtureWrites.push({name,args});for(const i of [0,2]){rows[i].status='closed';rows[i].open_tasks=0;}
   const closedTasks=tasks.filter(t=>['case-0','case-2'].includes(t.return_case_id)&&!['resolved','cancelled','closed','approved_by_admin'].includes(t.status));
   closedTasks.forEach(t=>{t.status='resolved';t.resolution_notes='Decision reviewed and accepted as fair.';});return {data:{archived:2,archived_ids:['case-0','case-2'],closed_tasks:closedTasks.length}};
  }
  if(name==='customer_issue_history_preview'){
   if(window.fixtureHistoryFailure)return {error:{message:'Could not check eBay status'}};
   const checks={};if(location.search.includes('historyArchiveFixture'))for(const r of rows.filter(r=>r.status!=='closed'))checks[r.id]={ready:r.id==='case-1',reason:r.id==='case-1'?null:r.id==='case-2'?'Decided against us · keep for review':'Internal work is unfinished'};
   if(location.search.includes('historyManualFixture'))for(const r of rows.filter(r=>r.status!=='closed')){
    const allowed=['case-0','case-2'].includes(r.id);if(allowed)r.ebay_status='CLOSED';
    checks[r.id]={ready:false,reason:allowed?'Decided against us · keep for review':'Still open on eBay',manual:{allowed,reason:allowed?null:'Still open on eBay',accept_decision:allowed,against_us:allowed,task_count:allowed?tasks.filter(t=>['case-0','case-2'].includes(t.return_case_id)&&!['resolved','cancelled','closed','approved_by_admin'].includes(t.status)).length:0,case_count:allowed?2:1,cases:[{id:'case-0',updated_at:now,tasks_version:'task-snapshot-0'},{id:'case-2',updated_at:now,tasks_version:'task-snapshot-2'}]}};
   }
   if(location.search.includes('appealFixture'))for(const id of ['case-0','case-2'])if(checks[id]){checks[id].reason='Internal work is unfinished';checks[id].manual.against_us=false;}
   const ready_ids=Object.keys(checks).filter(id=>checks[id].ready);return {data:{ready_ids,ready:ready_ids.length,kept:rows.filter(r=>r.status!=='closed').length-ready_ids.length,against_us:location.search.includes('historyArchiveFixture')?1:0,checks}};
  }
  if(name==='archive_finalized_customer_issues'){
   fixtureWrites.push({name,args});if(window.fixtureArchiveFailure)return {error:{message:'Connection interrupted'}};
   const results=args._case_ids.map(id=>{const r=rows.find(r=>r.id===id),archived=r?.id==='case-1'&&!window.fixtureNewWork;if(archived){r.status='closed';r.open_tasks=0;}return {id,archived};});
   return {data:{results,archived:results.filter(r=>r.archived).length}};
  }
  if(name==='customer_issue_dispute_review')return {data:rows.find(r=>r.id===args._case_id)?.dispute_review||null};
  if(name==='set_customer_dispute_classification'){
   fixtureWrites.push({name,args});if(window.fixtureDisputeReviewFailure)return {error:{message:'Could not save the classification'}};
   const row=rows.find(r=>r.id===args._case_id),family=row.dispute_review?.family_ids||[row.id];
   const review={eligible:true,family_ids:family,classification:args._classification,version:crypto.randomUUID(),signer_name:'Jose',recorded_at:now};
   for(const r of rows)if(family.includes(r.id))r.dispute_review=review;
   return {data:review};
  }
  if(name==='set_customer_return_money_mark'){
   fixtureWrites.push({name,args});
   if(window.fixtureMoneyFailure)return {error:{message:'Could not save the mark'}};
   const row=rows.find(r=>r.id===args._case_id);
   row.money_mark={case_id:row.id,marked:args._marked,revision:args._expected_revision+1,signer_name:'Jose',recorded_at:now};
   return {data:row.money_mark};
  }
  fixtureCalls.push({rpc:name,args});if(name==='can_access_post_order_issues')return {data:true};if(name==='list_customer_issues'){
   const reviewFilter=args._dispute_review_filter||'all';
   const scoped=rows.filter(r=>reviewFilter==='all'||(r.dispute_review?.classification||'unreviewed')===reviewFilter).filter(r=>(!args._search||[r.customer_name,r.buyer_username,r.order_number,r.ebay_return_id].some(v=>String(v||'').toLowerCase().includes(args._search.toLowerCase())))&&(args._scope==='all'||r[args._scope]));
   const matchesMoney=r=>args._view!=='return'||!args._money_filter||args._money_filter==='all'||Boolean(r.money_mark?.marked)===(args._money_filter==='marked');
   const return_stages={};for(const r of scoped.filter(r=>r.status!=='closed'&&r.issue_kind==='return'&&matchesMoney(r))){const stage=r.return_stage||'unknown';return_stages[stage]=(return_stages[stage]||0)+1;}
   let found=scoped.filter(r=>(args._view==='history'?r.status==='closed':r.status!=='closed'&&(args._view==='attention'||r.issue_kind===args._view||(args._view==='final_review'&&['pending','changes_requested'].includes(r.final_review?.status))))&&(args._view!=='return'||!args._return_stage||args._return_stage==='all'||(r.return_stage||'unknown')===args._return_stage));
   found=found.filter(matchesMoney);
   const sort=args._sort||'newest',key=sort.startsWith('value_')?'item_value':sort.startsWith('order_')?'order_placed_at':sort.startsWith('due_')?'ebay_due_at':'opened_at',asc=['oldest','order_oldest','due_soonest','value_lowest'].includes(sort);found.sort((a,b)=>((a[key]>b[key]?1:a[key]<b[key]?-1:0)*(asc?1:-1))||a.id.localeCompare(b.id));
   return {data:{rows:found.slice(args._offset,args._offset+args._limit),total:found.length,return_stages,counts:{final_review:rows.filter(r=>['pending','changes_requested'].includes(r.final_review?.status)).length,attention:rows.filter(r=>r.status!=='closed').length,return:rows.filter(r=>r.status!=='closed'&&r.issue_kind==='return').length,request:12,dispute:12,history:rows.filter(r=>r.status==='closed').length}}};
  }
  if(name==='customer_issue_notification_ids')return {data:[]};
  if(name==='customer_return_review_details'){const r=rows.find(r=>r.id===args._case_id);return {data:{final_review:r?.final_review||null,refund_due_at:r?.refund_due_at||null,refund_deadline_source:r?.refund_deadline_source||null}};}
  if(name==='save_customer_return_review'){
   fixtureWrites.push({name,args});if(window.fixtureReviewFailure)return {error:{message:'Connection interrupted. Your notes are still here.'}};
   const row=rows.find(r=>r.id===args._case_id),prior=row.final_review;row.final_review={...prior,reviewer_id:args._owner,version:crypto.randomUUID(),status:args._action==='approve'?'approved':args._action==='changes'?'changes_requested':'pending',...(args._action==='submit'?{submitted_by:'me',submitted_at:new Date().toISOString(),submission_note:args._note}:{reviewed_by:'me',reviewed_at:new Date().toISOString(),review_note:args._note}),manual_refund_date:args._manual_refund_date};
   row.next_user=args._owner;row.updated_at=new Date().toISOString();if(args._manual_refund_date){row.refund_due_at=args._manual_refund_date+'T23:59:59-04:00';row.refund_deadline_source='manual';}return {data:{final_review:row.final_review}};
  }
  if(name==='customer_issue_outcome_summary')return {data:rows.find(r=>r.id===args._case_id)?.provider_outcome||null};
  if(name==='customer_issue_chat_markers')return {data:args._case_ids.map((id)=>({case_id:id,conversation_count:id==='case-0'?1:0,unread_count:id==='case-0'?1:0,conversation_id:id==='case-0'?'chat-1':null,match_scope:'item',latest_buyer_message_at:now,latest_buyer_preview:id==='case-0'?'Can you compare it with the original item photos?':null}))};
  if(name==='customer_issue_notes')return {data:args._case_ids.map(id=>{const notes=caseNotes.filter(n=>n.return_case_id===id).sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id));return {case_id:id,note_count:notes.length,notes:notes.slice(args._offset||0,(args._offset||0)+(args._limit||1))};})};
  if(name==='customer_issue_task_notes')return {data:args._case_ids.map(id=>{const linked=tasks.filter(t=>t.return_case_id===id).sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id));return {case_id:id,task_count:linked.length,tasks:linked.slice(args._offset||0,(args._offset||0)+(args._limit||3))};})};
  if(name==='add_customer_issue_note'){if(location.search.includes('noteFailure'))return {error:{message:'Test network failure. Your note has been kept.'}};let note=caseNotes.find(n=>n.id===args._request_id);if(!note){note={id:args._request_id,return_case_id:args._case_id,notes:args._note,signed_by:'me',signed_by_email:'jose@example.test',created_at:new Date().toISOString()};caseNotes.push(note);sessionStorage.setItem('fixtureCaseNotes',JSON.stringify(caseNotes));}fixtureWrites.push({name,args});return {data:{...note,note_count:caseNotes.filter(n=>n.return_case_id===args._case_id).length}};}
  if(name==='customer_issue_sync_health')return {data:window.fixtureHealth||{lanes:['return','inquiry','case','payment_dispute'].map(lane=>({lane,status:'ok',last_success_at:now})),queued:0,retrying:0}};
  if(name==='customer_issue_evidence')return {data:window.fixtureEvidence||{case:rows[0],case_history:historyFixture?savedHistory:[],lines:[line],bag_photos:[{bucket:'evidence',path:'item.png'}],completion_events:[],packaging_photos:[],certificates:[],case_messages:historyFixture?[]:[{direction:'inbound',message_body:'The clasp needs checking. It does not stay closed when I wear it.',sent_at:now}],buyer_messages:historyFixture?[]:Array.from({length:8},(_,i)=>({id:'message-'+i,direction:i%2?'inbound':'outbound',message_body:i%2?'Can you compare it with the original item photos?':'We will review the original photos and inspect the returned clasp.',created_at_ebay:new Date(Date.now()-(i+1)*60000).toISOString()}))}};
  if(name==='lookup_customer_return_package')return {data:window.fixtureLookup};
  fixtureWrites.push({name,args});if(name==='advance_task_workflow')tasks[0].status='completed_by_employee';
  if(name==='assign_customer_issue'||name==='request_customer_return_followup'){
   const task=tasks.find(t=>t.id===args._task_id);
   const changes={question:args._note,assigned_to_user_id:args._owner,metadata:{request_kind:args._kind},status:'assigned',updated_at:new Date().toISOString()};
   if(task)Object.assign(task,changes);else tasks.push({id:'task-'+crypto.randomUUID(),return_case_id:args._case_id,title:'Case follow-up',created_by:'me',assigned_by:'me',created_at:changes.updated_at,...changes});
  }
  if(name==='close_resolved_customer_issue'){
   if(location.search.includes('bulkFailure')&&args._case_id==='case-1')return {error:{message:'This case changed. Refresh it and review the latest information before closing'}};
   const row=rows.find(r=>r.id===args._case_id);row.status='closed';row.open_tasks=0;row.updated_at=new Date().toISOString();tasks.filter(t=>t.return_case_id===row.id).forEach(t=>t.status='cancelled');}
  return {data:{ok:true}};
 }};
 const image='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="240"><rect fill="#d5d2b9" width="300" height="240"/><rect x="127" y="12" width="46" height="216" rx="20" fill="#969994"/><rect x="104" y="70" width="92" height="100" rx="20" fill="#dfdfd1" stroke="#747773" stroke-width="9"/><text x="150" y="126" text-anchor="middle" fill="#454d40" font-size="15">CARTIER</text></svg>');
 window.supabase=db;
 if(!location.search.includes('integration')) await OGCustomerIssues.init({supabase:db,user:{id:'me'},employee:people.find(p=>p.user_id==='me'),state:{busy:false},lineSelect:'*',normalizeLine:x=>x,mergeLines:()=>{},loadOrderEvents:async()=>[],
 renderReceipt:()=>`<div class="return-task-video-receipt"><img src="${image}" alt="Original sold item screenshot" style="height:190px;max-width:100%;object-fit:contain"/><p>Original sold item · bag 017</p></div>`,renderComplaint:t=>`<p>${t.ebay_return_cases?.raw_payload?.buyerComment||'Buyer says the clasp needs inspection.'}</p>${t.ebay_return_cases?.raw_payload?.requestAmount||''}`,renderMessages:()=>'<p>Buyer: Please check the clasp.</p>',bindReceipt:()=>{},hydrateReceipts:async()=>{},loadMessages:async()=>{},hydrateComplaint:async()=>{},signEvidence:async()=>image,openEvidence:()=>{document.querySelector('#issues-feedback').textContent='Full evidence viewer opened';},isEvidenceFile:f=>/^(image|video)\//.test(f.type),uploadEvidence:async files=>files.map(f=>({bucket:'ebay-return-evidence',path:'test/'+f.name,mime_type:f.type})),openIntake:()=>{document.querySelector('#return-intake-modal').classList.remove('hidden');}});
 window.fixtureReady=true;
})();
