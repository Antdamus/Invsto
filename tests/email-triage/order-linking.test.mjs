import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {test} from 'node:test';
const source=await readFile(new URL('../../supabase/functions/_shared/ebay-conversation-context.ts',import.meta.url),'utf8');
function runtime(input=source){const c=vm.createContext({console,Date});vm.runInContext(stripTypeScriptTypes(input.replace(/^export /gm,''),{mode:'transform'}),c);return c;}
function database(tables){
 const writes=[],reads=[];let next=1;
 function from(table){const filters=[];let limit=Infinity,single=false,mutation=null;const q={
 select(){return q;},eq(k,v){filters.push(r=>r[k]===v);return q;},in(k,vs){filters.push(r=>vs.includes(r[k]));return q;},
 ilike(k,v){const literal=v.replace(/\\([\\%_*])/g,'$1').toLowerCase();filters.push(r=>String(r[k]||'').toLowerCase()===literal);return q;},
 order(){return q;},limit(n){limit=n;return q;},overlaps(k,vs){filters.push(r=>(r[k]||[]).some(v=>vs.includes(v)));return q;},
 maybeSingle(){single=true;return q;},upsert(row){mutation={kind:'upsert',row};return q;},insert(row){mutation={kind:'insert',row};return q;},update(row){mutation={kind:'update',row};return q;},
 then(resolve,reject){try{const rows=tables[table] ||= [];let selected=rows.filter(r=>filters.every(f=>f(r))).slice(0,limit);
 if(mutation){writes.push({table,...mutation});if(mutation.kind==='upsert'){const existing=rows.find(r=>r.conversation_id===mutation.row.conversation_id&&r.link_type===mutation.row.link_type&&r.link_key===mutation.row.link_key);if(existing)Object.assign(existing,mutation.row);else rows.push({id:`saved-${next++}`,...mutation.row});}else if(mutation.kind==='insert')rows.push({id:`saved-${next++}`,...mutation.row});else selected.forEach(r=>Object.assign(r,mutation.row));}else reads.push(table);
 return Promise.resolve({data:single?(selected[0]||null):selected,error:null}).then(resolve,reject);
 }catch(e){return Promise.reject(e).then(resolve,reject);}}
 };return q;}
 return {from,rpc:async()=>({data:{},error:null}),writes,reads};
}
const conversation={id:'chat',seller_account_id:'seller',conversation_type:'FROM_MEMBERS',last_message_created_at:'2026-10-08T12:00:00Z'};
const message={id:'msg',conversation_id:'chat',direction:'inbound',is_automated_ack:false,sender_username:'Buyer_One',recipient_username:'ogjewelers',message_body:'Please check my order'};
const order={id:'order-1',order_number:'12-34567-89012',buyer_username:'buyer_one',sale_date:'2026-10-01T12:00:00Z',status:'pending'};
function fixture(extra={}){return {ebay_conversations:[conversation],ebay_conversation_messages:[message],ebay_orders:[order],ebay_conversation_links:[],...extra};}
test('buyer lookup is case-insensitive and treats username wildcards literally',async()=>{
 const c=runtime();assert.equal(vm.runInContext("exactBuyerPattern('Buyer_One')",c),'Buyer\\_One');
 c.db=database(fixture({ebay_orders:[order,{...order,id:'other',buyer_username:'buyerXone'}]}));
 const rows=await vm.runInContext("loadBuyerOrders(db,['BUYER_ONE'])",c);assert.deepEqual(Array.from(rows,r=>r.id),['order-1']);
});
test('ambiguous buyer orders are visible without inventing a chat/order link',async()=>{
 const c=runtime();c.db=database(fixture({ebay_orders:[order,{...order,id:'order-2'}],ebay_conversation_links:[{id:'buyer-link',conversation_id:'chat',link_type:'buyer_username',buyer_username:'Buyer_One',confidence:.88,status:'confirmed',match_method:'message_participant'}],ebay_order_lines:[{id:'line',order_id:'order-1',item_title:'Watch',quantity:1}]}));
 const result=await vm.runInContext("buildEbayConversationContext(db,'chat',db,{includeBuyerOrders:true})",c);
 assert.equal(result.buyer_order_options.length,2);assert.equal(result.buyer_order_options[0].lines[0].item_title,'Watch');assert.equal(result.matched_orders.length,0);assert.equal(c.db.writes.length,0);assert.equal(result.buyer_orders_available,true);
});
test('manual selection validates buyer, persists, takes precedence, and can be removed',async()=>{
 const c=runtime();const tables=fixture({ebay_orders:[order,{...order,id:'wrong',buyer_username:'someone_else'},{...order,id:'old'}],ebay_conversation_links:[{id:'auto',conversation_id:'chat',link_type:'ebay_order',ebay_order_id:'old',status:'suggested',confidence:.68}]});c.db=database(tables);
 await assert.rejects(vm.runInContext("selectEbayConversationOrder(db,'chat','wrong','operator')",c),{code:'order_buyer_mismatch'});assert.equal(c.db.writes.length,0);
 await vm.runInContext("selectEbayConversationOrder(db,'chat','order-1','operator')",c);
 const selected=tables.ebay_conversation_links.find(r=>r.link_key==='operator:order');assert.equal(selected.status,'confirmed');assert.equal(selected.metadata.selected_by,'operator');
 let result=await vm.runInContext("buildEbayConversationContext(db,'chat')",c);assert.deepEqual(Array.from(result.matched_orders,r=>r.id),['order-1']);
 await vm.runInContext("selectEbayConversationOrder(db,'chat',null,'operator')",c);assert.equal(selected.status,'rejected');assert.equal(tables.ebay_orders[0].status,'pending');
 assert.ok(c.db.writes.every(w=>w.table==='ebay_conversation_links'));
});
test('same-buyer proximity and a similar auction title never invent an order association',async()=>{
 const c=runtime();c.db=database(fixture({ebay_conversations:[{...conversation,conversation_title:'SOLD - #007 - WATCH AUCTION AS SEEN ON SCREEN'}],ebay_order_lines:[{id:'line',order_id:order.id,order,item_title:'#007 - WATCH AUCTION AS SEEN ON SCREEN',custom_label:'007'}]}));
 const result=await vm.runInContext("buildEbayConversationContext(db,'chat',db,{includeBuyerOrders:true})",c);
 assert.equal(result.matched_orders.length,0);assert.equal(result.buyer_order_options.length,1);assert.equal(c.db.writes.length,0);
});
test('automatic relinking cannot overwrite an operator choice',async()=>{
 const c=runtime();c.db=database(fixture({ebay_conversation_links:[{id:'link',conversation_id:'chat',link_type:'ebay_order',link_key:'operator:order',match_method:'operator_selected_order',confidence:1,status:'confirmed'}]}));c.candidate={conversation_id:'chat',link_type:'ebay_order',link_key:'operator:order',confidence:.8,status:'suggested'};
 await vm.runInContext('upsertConversationLink(db,candidate)',c);assert.equal(c.db.writes.length,0);
});

function watchFixture({reference=true,explicitOrder=false}={}) {
 const watch={id:'watch-order',order_number:'16-15429-83826',buyer_username:'pirelli0425',sale_date:'2026-11-20T12:00:00Z',status:'fulfilled',total_price:420};
 const necklace={id:'necklace-order',order_number:'18-15441-13719',buyer_username:'pir-6097',sale_date:'2026-11-28T00:54:00Z',status:'fulfilled',total_price:36};
 const watchLine={id:'watch-line',order_id:watch.id,order:watch,item_number:'287007123456',transaction_id:'12345678901234',custom_label:'007',item_title:'SOLD - #007 - WATCH AUCTION AS SEEN ON SCREEN'};
 const necklaceLine={id:'necklace-line',order_id:necklace.id,order:necklace,item_number:'287022123456',custom_label:'007',item_title:'#022 - 925 SILVER NECKLACE - AS SEEN ON SCREEN'};
 return fixture({
  ebay_conversations:[{...conversation,other_party_username:'pirelli0425',conversation_title:watchLine.item_title,last_message_created_at:'2026-11-28T00:54:00Z',
   reference_id:reference?watchLine.item_number:null,reference_type:'LISTING',raw_detail_metadata:explicitOrder?{orderId:watch.order_number}:{} }],
  ebay_conversation_messages:[{...message,ebay_message_id:necklaceLine.item_number,sender_username:'pirelli0425',message_body:"Is ebay authentication department looking over this watch first. It's still doesn't show a inspection date ?",raw_message_metadata:{messageId:necklaceLine.item_number}}],
  ebay_orders:[necklace,watch],ebay_order_lines:[necklaceLine,watchLine],
  ebay_conversation_links:[{id:'stale-necklace',conversation_id:'chat',seller_account_id:'seller',link_type:'ebay_order_line',link_key:'order_line:necklace-line',ebay_order_id:necklace.id,ebay_order_line_id:necklaceLine.id,status:'suggested',confidence:.78,match_method:'custom_label_exact'}],
 });
}
const contextFor = async tables => {const c=runtime();c.db=database(tables);return {c,result:await vm.runInContext("buildEbayConversationContext(db,'chat',db,{includeBuyerOrders:true})",c)};};

test('watch message resolves to 16-15429-83826, not the necklace, including previously saved guesses',async()=>{
 const tables=watchFixture();const {c,result}=await contextFor(tables);
 assert.deepEqual(Array.from(result.matched_orders,o=>o.order_number),['16-15429-83826']);
 assert.deepEqual(Array.from(result.matched_order_lines,l=>l.id),['watch-line']);
 assert.ok(result.links.some(l=>l.ebay_order_id==='watch-order'&&l.status==='confirmed'));
 assert.ok(!result.links.some(l=>l.ebay_order_id==='necklace-order'));
 assert.equal(c.db.writes.length,0,'context reads must remain read-only');
 await vm.runInContext("linkEbayConversationContext(db,'chat')",c);
 assert.equal(tables.ebay_conversation_links.find(l=>l.id==='stale-necklace').status,'stale');
 assert.equal(tables.ebay_conversation_links.find(l=>l.ebay_order_id==='watch-order').status,'confirmed');
 const snapshot=JSON.stringify(tables.ebay_conversation_links);
 await vm.runInContext("linkEbayConversationContext(db,'chat')",c);
 assert.equal(JSON.stringify(tables.ebay_conversation_links),snapshot,'relinking is idempotent');
 assert.ok(c.db.writes.every(w=>w.table==='ebay_conversation_links'));
});

test('message IDs, unlabelled numbers, and reused auction labels are never treated as purchase references',async()=>{
 const tables=watchFixture({reference:false});tables.ebay_conversation_messages[0].message_body+=' 287022123456';
 tables.ebay_conversations[0].raw_summary={conversationId:'287022123456',latestMessage:{messageId:'287022123456'}};
 const {result}=await contextFor(tables);
 assert.equal(result.matched_orders.length,0);assert.equal(result.buyer_order_options.length,1);
});

test('provider order number takes precedence over an incidental order mentioned in message text',async()=>{
 const tables=watchFixture({explicitOrder:true});tables.ebay_conversation_messages[0].message_body+=' My other order was 18-15441-13719.';
 const {result}=await contextFor(tables);
 assert.deepEqual(Array.from(result.matched_orders,o=>o.order_number),['16-15429-83826']);
});

test('a missing provider order does not substitute another order for the same listing',async()=>{
 const tables=watchFixture({explicitOrder:true});tables.ebay_conversations[0].raw_detail_metadata.orderId='01-99999-99999';
 const {result}=await contextFor(tables);assert.equal(result.matched_orders.length,0);
 assert.ok(result.warnings.some(w=>w.code==='conversation_order_not_found_locally'));
});

test('listing matches require the actual buyer even when only one local order exists',async()=>{
 const tables=watchFixture();tables.ebay_conversations[0].reference_id='287022123456';
 const {result}=await contextFor(tables);assert.equal(result.matched_orders.length,0);
});

test('the provider buyer takes precedence over conflicting message participants',async()=>{
 const tables=watchFixture();tables.ebay_conversations[0].reference_id='287022123456';
 tables.ebay_conversation_messages[0].sender_username='pir-6097';
 const {result}=await contextFor(tables);assert.equal(result.matched_orders.length,0);
});

test('a missing referenced transaction cannot fall back to a different purchase of the item',async()=>{
 const tables=watchFixture();tables.ebay_conversations[0].raw_detail_metadata={reference:{referenceId:'287007123456',referenceType:'LISTING'},transactionId:'99999999999999'};
 const {result}=await contextFor(tables);assert.equal(result.matched_orders.length,0);
});

test('a listing sold to several buyers resolves to the unique purchase by the message buyer',async()=>{
 const tables=watchFixture();tables.ebay_order_lines[0].item_number='287007123456';
 const {result}=await contextFor(tables);assert.deepEqual(Array.from(result.matched_orders,o=>o.id),['watch-order']);
});

test('renamed buyers match only through verified identity evidence for that exact order',async()=>{
 const tables=watchFixture();const watch=tables.ebay_orders.find(o=>o.id==='watch-order');watch.buyer_username='pir-6097';
 watch.buyer_identity={source:'ebay_fulfillment_api',order_number:watch.order_number,current_username:'pirelli0425',aliases:['pir-6097','pirelli0425']};
 let {result}=await contextFor(tables);assert.deepEqual(Array.from(result.matched_orders,o=>o.id),['watch-order']);
 watch.buyer_identity.order_number='18-15441-13719';
 ({result}=await contextFor(tables));assert.equal(result.matched_orders.length,0);
});

test('repeat purchases of one listing stay unresolved until eBay provides an order or transaction',async()=>{
 const tables=watchFixture();tables.ebay_orders[0].buyer_username='pirelli0425';tables.ebay_order_lines[0].item_number='287007123456';
 let {result}=await contextFor(tables);assert.equal(result.matched_orders.length,0,'nearest date is not an order identity');
 tables.ebay_conversation_messages[0].raw_message_metadata={reference:{referenceType:'LISTING',referenceId:'287007123456'},transactionId:'12345678901234'};
 ({result}=await contextFor(tables));assert.deepEqual(Array.from(result.matched_orders,o=>o.id),['watch-order']);
});

test('structured listing references work without a flattened reference and outrank body references',async()=>{
 const tables=watchFixture({reference:false});tables.ebay_conversations[0].raw_detail_metadata={listingReference:{itemId:'287007123456'}};
 tables.ebay_conversation_messages[0].message_body+=' Other item: 287022123456';
 const {result}=await contextFor(tables);assert.deepEqual(Array.from(result.matched_orders,o=>o.id),['watch-order']);
});

test('the provider listing outranks another order mentioned in the text and an older summary reference',async()=>{
 const tables=watchFixture();tables.ebay_orders[0].buyer_username='pirelli0425';
 tables.ebay_conversations[0].raw_detail_metadata={reference:{referenceId:'287007123456',referenceType:'LISTING'}};
 tables.ebay_conversations[0].raw_summary={referenceId:'287022123456',referenceType:'LISTING'};
 tables.ebay_conversation_messages[0].message_body+=' My other order is 18-15441-13719.';
 const {result}=await contextFor(tables);assert.deepEqual(Array.from(result.matched_orders,o=>o.id),['watch-order']);
});

test('conflicting provider order references remain unresolved',async()=>{
 const tables=watchFixture();tables.ebay_orders[0].buyer_username='pirelli0425';
 tables.ebay_conversations[0].raw_detail_metadata={orders:[{orderId:'16-15429-83826'},{orderId:'18-15441-13719'}]};
 const {result}=await contextFor(tables);assert.equal(result.matched_orders.length,0);
 assert.ok(result.warnings.some(w=>w.code==='ambiguous_conversation_orders'));
});

test('same-order split lines identify the order without arbitrarily selecting one line',async()=>{
 const tables=watchFixture();tables.ebay_order_lines.push({...tables.ebay_order_lines[1],id:'watch-line-split'});
 const {result}=await contextFor(tables);assert.deepEqual(Array.from(result.matched_orders,o=>o.id),['watch-order']);
 assert.equal(result.links.filter(l=>l.ebay_order_line_id).length,0);assert.equal(result.matched_order_lines.length,2);
});

test('stale exact links are reactivated and explicit operator links survive reconciliation',async()=>{
 const tables=watchFixture();tables.ebay_conversation_links.push({id:'manual',conversation_id:'chat',seller_account_id:'seller',link_type:'ebay_order',link_key:'operator:order',ebay_order_id:'watch-order',status:'confirmed',confidence:1,match_method:'operator_selected_order'});
 const c=runtime();c.db=database(tables);await vm.runInContext("linkEbayConversationContext(db,'chat')",c);
 const link=tables.ebay_conversation_links.find(l=>l.link_key==='order_line:watch-line');link.status='stale';
 await vm.runInContext("linkEbayConversationContext(db,'chat')",c);
 assert.equal(link.status,'confirmed');assert.equal(tables.ebay_conversation_links.find(l=>l.id==='manual').status,'confirmed');
});

for(const name of ['sync','draft','classify'])test(`deployed ${name} compatibility: unchanged ordinary context, selected order takes precedence`,async t=>{
 const before=await readFile(new URL(`../../test-results/order-links-${name}-shared-before.ts`,import.meta.url),'utf8').catch(()=>null);
 if(!before){t.skip('Live deployment backup not present');return;}
 const {patchOrderSelection}=await import('../../scripts/patch-deployed-order-selection.mjs');
 const after=patchOrderSelection(before);assert.equal(patchOrderSelection(after),after);
 const baseTables=fixture({ebay_orders:[order,{...order,id:'old'}],ebay_conversation_links:[{id:'auto',conversation_id:'chat',link_type:'ebay_order',ebay_order_id:'old',status:'suggested',confidence:.68}]});
 const run=async(src,tables)=>{const c=runtime(src);c.db=database(structuredClone(tables));return JSON.parse(JSON.stringify(await vm.runInContext("buildEbayConversationContext(db,'chat')",c)));};
 assert.deepEqual(await run(before,baseTables),await run(after,baseTables));
 baseTables.ebay_conversation_links.push({id:'manual',conversation_id:'chat',link_type:'ebay_order',ebay_order_id:'order-1',status:'confirmed',confidence:1,match_method:'operator_selected_order'});
 const result=await run(after,baseTables);assert.deepEqual(result.matched_orders.map(o=>o.id),['order-1']);
});

test('an after-hours receipt cannot become the last staff reply or the target in AI context',async()=>{
 const c=runtime();
 c.db=database(fixture({ebay_conversation_messages:[message,{...message,id:'receipt',direction:'outbound',is_automated_ack:true,message_body:'After-hours receipt'}]}));
 const result=await vm.runInContext("buildEbayConversationContext(db,'chat')",c);
 assert.deepEqual(Array.from(result.messages,m=>m.id),['msg']);
});
