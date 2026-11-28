import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {chromium,expect} from '@playwright/test';
const {PDFDocument}=createRequire(import.meta.url)('../vendor/pdf-lib/pdf-lib.min.js');
let browser,server,origin;
before(async()=>{server=createServer(async(req,res)=>{const name=new URL(req.url,'http://local').pathname.slice(1);if(!/^[\w./-]+$/.test(name)||name.includes('..'))return res.writeHead(404).end();try{let value=await readFile(new URL('../'+name,import.meta.url));if(name.endsWith('.html'))value=value.toString().replace(/<script\b[\s\S]*?<\/script>/gi,'');res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html');res.end(value);}catch{res.writeHead(404).end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;browser=await chromium.launch();});
after(async()=>{await browser?.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});});
function fixture(){const orders=['577620684385522369','577620723998233281','577620723998233282'].map((number,i)=>({id:'order-'+i,order_number:number,buyer_username:i===2?'buyer-two':'buyer-one',stage:'pending',marketplace_status:'To ship',marketplace_substatus:'Awaiting shipment',revision:1,notes:''}));return {tables:{tiktok_orders:orders,tiktok_order_lines:orders.map((o,i)=>({id:'line-'+i,order_id:o.id,sku_id:'173275990384918962'+i,title:'Jewelry '+i,quantity:i+1})),tiktok_order_documents:[],tiktok_order_completion_photos:[],tiktok_order_receipt_photos:[],tiktok_order_imports:[],tiktok_order_events:[],tiktok_inventory_attachments:[],tiktok_line_work:[],tiktok_order_cancellations:[],tiktok_order_line_certificates:[]},sessions:new Map(),calls:[],uploads:[],files:new Map(),reads:[],stock:5,failThumbnail:false,failLabels:false};}
async function open(t,db,{phoneLink='',loggedIn=true,history=false,labelsId='',cancellations=false}={}){
 const ctx=await browser.newContext({viewport:{width:phoneLink?390:1440,height:950},isMobile:!!phoneLink,hasTouch:!!phoneLink});t.after(()=>ctx.close());await ctx.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());const page=await ctx.newPage(),errors=[];page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
 await page.exposeFunction('fixtureCall',async({op,...a})=>{
  if(op==='read'){db.reads.push(a.table);assert.match(a.table,/^tiktok_/);if(a.table==='tiktok_order_completion_photos'&&db.failEvidence)return {error:{message:'Evidence unavailable'}};let rows=db.tables[a.table]||[];for(const [k,v] of a.filters)rows=rows.filter(r=>{const value=k==='payload->>proof_type'?r.payload?.proof_type:r[k];return Array.isArray(v)?v.includes(value):value===v;});return {data:structuredClone(rows.slice(a.start,a.end+1))};}
  if(op==='upload'){db.uploads.push(a);if(a.path.endsWith('-thumb.jpg')&&db.failThumbnail){db.failThumbnail=false;return {error:{message:'Thumbnail upload unavailable'}};}if(db.files.has(a.path))return {error:{statusCode:409}};db.files.set(a.path,a);return {};}
  if(op==='rpc'){db.calls.push(a);const x=a.args;
   if(a.name==='list_print_stations')return {data:[{id:'shipping-station',name:'Packing room',paired:true,online:true,printer_connected:true,pdf_print_ready:true,printer_name:'DYMO 5XL'}]};
   if(a.name==='enqueue_shipping_label_print')return {data:{id:'fixture-print-job'}};
   if(a.name==='can_revert_order_fulfillment')return {data:true};
   if(a.name==='sign_tiktok_cancellations'){for(const o of db.tables.tiktok_orders.filter(o=>x._order_ids.includes(o.id))){o.marketplace_status='Canceled';o.cancellation_signed_at='2026-10-18';o.revision++;db.tables.tiktok_order_lines.filter(l=>l.order_id===o.id).forEach(l=>l.cancellation_signed_at='2026-10-18');const hold=db.tables.tiktok_order_cancellations.find(c=>c.order_id===o.id);if(hold)hold.pending=false;}return {data:{}};}
   if(a.name==='is_admin')return {data:false};
   if(a.name==='save_tiktok_line_work'){const line=db.tables.tiktok_order_lines.find(l=>l.id===x._line_id);let w=db.tables.tiktok_line_work.find(w=>w.line_id===x._line_id);if(!w){w={line_id:x._line_id,revision:0};db.tables.tiktok_line_work.push(w);}if(w.revision!==x._revision)return {error:{message:'Item changed on another screen'}};if(x._action==='found')w.item_search='found';if(x._action==='not_found')w.item_search='not_found';if(x._action==='watch')w.is_watch=true;if(x._action==='missing')w.watch_missing=true;if(x._action==='watch_found'){w.watch_missing=false;w.item_search='found';}if(x._action==='require_cgl')w.cgl_required=true;if(x._action==='remove_cgl'){w.cgl_required=false;w.certificate_id=null;}if(x._action==='confirm_cgl')w.certificate_id=x._certificate_id;w.revision++;db.tables.tiktok_orders.find(o=>o.id===line.order_id).revision++;return {data:w};}
   if(a.name==='set_tiktok_cancellation'){let c=db.tables.tiktok_order_cancellations.find(c=>c.order_id===x._order_id);if(!c){c={order_id:x._order_id,revision:0};db.tables.tiktok_order_cancellations.push(c);}Object.assign(c,{pending:x._pending,reason:x._reason,revision:c.revision+1});return {data:c};}
   if(a.name==='save_tiktok_line_certificate'){const c={id:x._id,order_line_id:x._line_id,attachments:x._attachments,certificate_url:x._url,report_number:x._report_number,watch_serial:x._watch_serial,created_by:'00000000-0000-4000-8000-000000000001',created_at:new Date().toISOString(),voided_at:null};db.tables.tiktok_order_line_certificates.push(c);return {data:c};}
   if(a.name==='void_tiktok_line_certificate'){const c=db.tables.tiktok_order_line_certificates.find(c=>c.id===x._id);c.voided_at=new Date().toISOString();c.void_reason=x._reason;for(const w of db.tables.tiktok_line_work)if(w.certificate_id===c.id){w.certificate_id=null;w.revision++;}return {data:c};}
   if(a.name==='attach_tiktok_label_batch'){if(db.failLabels){db.failLabels=false;return {error:{message:'Save interrupted'}};}for(const d of x._documents)if(!db.tables.tiktok_order_documents.some(p=>p.path===d.path&&p.order_id===d.order_id))db.tables.tiktok_order_documents.push({...d,id:'doc-'+db.tables.tiktok_order_documents.length,kind:'label'});return {data:{}};}
   if(a.name==='send_tiktok_order_to_phone'){let s=db.sessions.get(x._session_id);if(!s){s={id:x._session_id,owner_email:'desktop@fixture.test',expires_at:'2099-01-01'};db.sessions.set(s.id,s);}if(s.request?.id===x._request_id)return {data:structuredClone(s)};s.request={id:x._request_id,lines:db.tables.tiktok_order_lines.filter(l=>x._line_ids.includes(l.id)).map(l=>({...l,item_title:l.title,item_number:l.sku_id,order:db.tables.tiktok_orders.find(o=>o.id===l.order_id)}))};return {data:structuredClone(s)};}
   if(a.name==='read_tiktok_order_phone_camera'){const s=db.sessions.get(x._session_id);if(x._phone&&db.phoneReadError)return {error:db.phoneReadError};if(x._phone){s.phone_email='phone@fixture.test';s.phone_seen_at=new Date(Date.now()-(db.heartbeatAge||0)).toISOString();}return {data:structuredClone(s)};}
   if(a.name==='mark_tiktok_order_phone_camera_request'){const s=db.sessions.get(x._session_id);if(s.request.id===x._request_id)s.request[x._status+'_at']=new Date().toISOString();return {data:null};}
   if(a.name==='add_tiktok_order_completion_photos'){const row={id:'photo-'+db.tables.tiktok_order_completion_photos.length,order_id:x._order_id,created_at:new Date().toISOString(),signed_by_email:'phone@fixture.test',payload:{proof_type:x._proof_type,order_line_ids:x._order_line_ids,item_scope:x._item_scope},photo_attachments:x._photo_attachments};db.tables.tiktok_order_completion_photos.push(row);return {data:row};}
   if(a.name==='get_tiktok_inventory_editor'){const line=db.tables.tiktok_order_lines.find(l=>l.id===x._line_id);return {data:{line,order:db.tables.tiktok_orders.find(o=>o.id===line.order_id),attachment:db.tables.tiktok_inventory_attachments.find(l=>l.line_id===line.id)||null,stores:[{id:'store',name:'Main'}]}};}
   if(a.name==='lookup_pending_checkout_items')return {data:{exact:true,items:[{id:'item',title:'Gold ring',barcode:'0000123'}]}};
   if(a.name==='get_tiktok_inventory_stock')return {data:[{id:'stock',item_id:'item',location_name:'Shelf',available:db.stock}]};
   if(a.name==='save_tiktok_inventory_attachment'){const line=db.tables.tiktok_order_lines.find(l=>l.id===x._line_id);let row=db.tables.tiktok_inventory_attachments.find(l=>l.line_id===x._line_id);if(!row){row={line_id:x._line_id,revision:0,consumed_quantity:0};db.tables.tiktok_inventory_attachments.push(row);}Object.assign(row,{item_id:x._item_id,stock_row_id:x._stock_row_id,store_id:x._store_id,quantity:x._quantity,revision:row.revision+1,display_snapshot:{title:'Gold ring',barcode:'0000123',store:'Main',location:'Shelf'}});db.tables.tiktok_orders.find(o=>o.id===line.order_id).revision++;return {data:row};}
   if(a.name==='complete_tiktok_order_lines_review'){
    const selected=db.tables.tiktok_order_lines.filter(l=>x._line_ids.includes(l.id)),ids=[...new Set(selected.map(l=>l.order_id))];
    for(const id of ids){if(!db.tables.tiktok_order_documents.some(d=>d.order_id===id))return {error:{message:'Save the shipping label first'}};if(!db.tables.tiktok_order_completion_photos.some(d=>d.order_id===id))return {error:{message:'Save a completion photo first'}};}
    let deducted=0,completed=0;for(const line of selected){if(line.fulfilled_at)continue;line.fulfilled_at=new Date().toISOString();for(const link of db.tables.tiktok_inventory_attachments.filter(l=>l.line_id===line.id)){deducted+=link.quantity-link.consumed_quantity;link.consumed_quantity=link.quantity;}}
    for(const id of ids){const order=db.tables.tiktok_orders.find(o=>o.id===id);order.stage=db.tables.tiktok_order_lines.filter(l=>l.order_id===id).every(l=>l.fulfilled_at)?'completed':'preparing';if(order.stage==='completed')completed++;order.revision++;}db.stock-=deducted;return {data:{completed,completed_lines:selected.length,inventory_units_deducted:deducted}};
   }
   throw Error('Unexpected RPC '+a.name);
  }throw Error('Unknown fixture call');
 });
 await page.goto(phoneLink||origin+'/pending-tiktok-orders.html'+(labelsId?'?tiktokLabels='+labelsId:cancellations?'?view=cancellations':history?'?view=history':''));
 await page.evaluate(({loggedIn})=>{window.authenticated=loggedIn;window.prints=[];window.fixtureDone=0;addEventListener('message',e=>{if(e.data?.type==='OG_TIKTOK_LABELS_DONE')fixtureDone++;});const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=2200;canvas.getContext('2d').fillRect(0,0,1600,2200);window.photoData=canvas.toDataURL('image/jpeg');
  window.supabase={auth:{getUser:async()=>({data:{user:{id:'00000000-0000-4000-8000-000000000001',email:'staff@fixture.test'}}}),getSession:async()=>({data:{session:authenticated?{user:{id:'00000000-0000-4000-8000-000000000001',email:'staff@fixture.test'}}:null}}),signInWithPassword:async()=>{authenticated=true;return {data:{user:{id:'00000000-0000-4000-8000-000000000001'}}}; }},from(table){const filters=[];let start=0,end=499;const q={select(){return q;},order(){return q;},eq(k,v){filters.push([k,v]);return q;},is(k,v){filters.push([k,v]);return q;},in(k,v){filters.push([k,v]);return q;},range(a,b){start=a;end=b;return q;},limit(n){end=n-1;return q;},then(resolve,reject){return fixtureCall({op:'read',table,filters,start,end}).then(resolve,reject);}};return q;},rpc:(name,args)=>fixtureCall({op:'rpc',name,args}),storage:{from:bucket=>({upload:async(path,blob,options)=>{if(!(blob instanceof Blob))blob=new Blob([blob],{type:options.contentType});let dimensions;if(blob.type==='image/jpeg'){const image=await createImageBitmap(blob);dimensions=[image.width,image.height];image.close();}return fixtureCall({op:'upload',bucket,path,options,dimensions,base64:await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.split(',')[1]);f.readAsDataURL(blob);})});},createSignedUrl:async()=>({data:{signedUrl:photoData}}),createSignedUrls:async paths=>({data:paths.map(path=>({path,signedUrl:photoData}))})})}};
 },{loggedIn});
 for(const script of ['vendor/pdf-lib/pdf-lib.min.js','shipping-pdf.js','shipping-label-print.js','tiktok-order-import.js','tiktok-order-packet.js','marketplace-queue-cards.js','tiktok-order-queue.js','tiktok-receipt-photos.js','tiktok-shipping.js','tiktok-completion-photos.js','tiktok-order-evidence.js','tiktok-phone-camera.js','barcode-scanner.js','tiktok-inventory.js','tiktok-fulfillment.js','tiktok-labels.js','tiktok-work.js','tiktok-certificates.js','tiktok-cancellations.js'])await page.addScriptTag({url:origin+'/'+script});
 await page.evaluate(()=>{window.ShippingLabelScan={ensure:async({lineIds})=>{window.labelCheckIds=lineIds;if(window.labelMismatch)throw Error('Wrong shipping label for these items.');}};const p=TikTokCompletionPhotos.create;TikTokCompletionPhotos.create=c=>p({...c,pollMs:150});for(const key of ['createReceiver','createDesktop']){const original=TikTokPhoneCamera[key];TikTokPhoneCamera[key]=c=>original({...c,pollMs:150});}shippingLabelPrint.printSaved=async options=>{prints.push(options);return {message:'Fixture printer picker opened'};};});await page.addScriptTag({url:origin+'/tiktok-orders.js'});return page;
}
async function pdf(pages){const doc=await PDFDocument.create();for(const text of pages)doc.addPage([288,432]).drawText(text,{x:10,y:300,size:8});return Buffer.from(await doc.save());}
test('incoming TikTok labels open exact completion review, then the printer chooser, without completing or reprinting on retry',async t=>{
 const db=fixture(),transfer='11111111-1111-4111-8111-111111111111';db.tables.tiktok_orders[0].recipient_name='Pat Rivera';db.tables.tiktok_orders[1].recipient_name='Jamie Rivera';
 const page=await open(t,db,{labelsId:transfer});await expect(page.locator('.tk-buyer')).toHaveCount(2);
 await page.route(origin+'/fixture-label?**',async route=>{const saved=db.files.get(new URL(route.request().url()).searchParams.get('path'));await route.fulfill({contentType:'application/pdf',body:Buffer.from(saved.base64,'base64')});});
 await page.evaluate(()=>{const from=supabase.storage.from;supabase.storage.from=bucket=>({...from(bucket),createSignedUrl:async path=>({data:{signedUrl:location.origin+'/fixture-label?path='+encodeURIComponent(path)}})});});
 await page.addScriptTag({url:origin+'/print-stations.js'});await page.addScriptTag({url:origin+'/shipping-label-print.js'});
 const payload={transferId:transfer,base64:(await pdf([db.tables.tiktok_orders[0].order_number])).toString('base64'),orderNumbers:[db.tables.tiktok_orders[0].order_number]};
 await page.evaluate(payload=>window.postMessage({type:'OG_TIKTOK_LABELS_DATA',payload},location.origin),payload);
 const modal=page.locator('#completion-photos-modal');await expect(modal).toBeVisible();await expect(modal.locator('#tk-label-receiver')).toBeVisible();await expect(modal.locator('[data-review-order]')).toHaveCount(1);await expect(modal).toContainText('Pat Rivera');await expect(modal).toContainText('@buyer-one');await expect(modal).not.toContainText('Jamie Rivera');
 await page.locator('[data-label-confirm]').check();await page.locator('#tk-completion-note').fill('Keep this note while printing.');
 await page.evaluate(payload=>window.postMessage({type:'OG_TIKTOK_LABELS_DATA',payload},location.origin),payload);await expect(page.locator('[data-label-confirm]')).toBeChecked();
 db.failLabels=true;await page.getByRole('button',{name:'Save labels & choose printer',exact:true}).click();await expect(page.locator('[data-label-status]')).toContainText('Save interrupted');await expect(page.locator('.print-destination-picker')).toHaveCount(0);
 await page.getByRole('button',{name:'Save labels & choose printer',exact:true}).click();const printer=page.locator('.print-destination-picker');await expect(printer).toBeVisible();await expect(modal).toBeVisible();assert.equal(db.tables.tiktok_order_documents.length,1);assert.equal(db.calls.filter(c=>c.name==='enqueue_shipping_label_print').length,0);
 await printer.getByRole('button',{name:'Cancel',exact:true}).click();await expect(page.locator('[data-label-status]')).toContainText('Printing cancelled');await expect(page.locator('#tk-completion-note')).toHaveValue('Keep this note while printing.');await expect(modal.locator('#tk-completion-review')).toContainText('Every selected order has a saved label');assert.equal(db.stock,5);assert.equal(db.calls.filter(c=>c.name==='complete_tiktok_order_lines_review').length,0);
 await page.locator('[data-label-print]').click();await expect(printer).toBeVisible();await printer.locator('[data-destination]').selectOption('shipping-station');await printer.locator('[data-send]').click();await expect(page.locator('[data-label-status]')).toContainText('Packing room');assert.equal(db.calls.filter(c=>c.name==='enqueue_shipping_label_print').length,1);
 await page.evaluate(payload=>window.postMessage({type:'OG_TIKTOK_LABELS_DATA',payload},location.origin),payload);assert.equal(db.calls.filter(c=>c.name==='enqueue_shipping_label_print').length,1);
 await page.setViewportSize({width:390,height:844});await expect.poll(()=>page.locator('.completion-photos-card').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);await page.locator('.completion-photos-card').evaluate(el=>el.scrollTop=0);await page.screenshot({animations:'disabled',path:new URL('../outputs/tiktok-pipeline/label-review-mobile.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});
 await page.setViewportSize({width:1440,height:950});await page.locator('.completion-photos-card').evaluate(el=>el.scrollTop=0);await page.screenshot({animations:'disabled',path:new URL('../outputs/tiktok-pipeline/label-review-desktop.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});
 await page.locator('#done-completion-photos').click();await expect(page.locator('[data-label-review]')).toBeVisible();await page.locator('[data-label-review]').click();await expect(modal).toBeVisible();assert.equal(db.calls.filter(c=>c.name==='enqueue_shipping_label_print').length,1);
});
test('label handoff preserves an unrelated draft and completed transfers never reopen or print',async t=>{
 const db=fixture(),transfer='22222222-2222-4222-8222-222222222222',page=await open(t,db,{labelsId:transfer});await page.locator('[data-tiktok-finish="buyer-one"]').click();await page.locator('#tk-completion-note').fill('Do not replace this draft.');
 const payload={transferId:transfer,base64:(await pdf([db.tables.tiktok_orders[2].order_number])).toString('base64'),orderNumbers:[db.tables.tiktok_orders[2].order_number]};await page.evaluate(payload=>window.postMessage({type:'OG_TIKTOK_LABELS_DATA',payload},location.origin),payload);
 await expect(page.locator('[data-label-status]')).toContainText('Finish the photos or notes');await expect(page.locator('#tk-completion-note')).toHaveValue('Do not replace this draft.');await expect(page.locator('#tk-completion-review')).not.toContainText(db.tables.tiktok_orders[2].order_number);assert.equal(db.uploads.length,0);
 const done=await open(t,fixture(),{labelsId:transfer});await expect(done.locator('.tk-buyer')).toHaveCount(2);await done.evaluate(transferId=>window.postMessage({type:'OG_TIKTOK_LABELS_DATA',payload:{transferId,completed:true}},location.origin),transfer);await expect(done.locator('[data-label-status]')).toContainText('already saved');await expect(done.locator('#completion-photos-modal')).toBeHidden();assert.equal(await done.evaluate(()=>prints.length),0);
});
test('item selection excludes lost lines, scopes photos and inventory, and leaves unchecked lines pending',async t=>{
 const db=fixture();db.tables.tiktok_order_lines.push({id:'line-extra',order_id:'order-0',sku_id:'1732759903849189628',title:'Lost necklace',quantity:1});
 db.tables.tiktok_order_documents=[{id:'label',order_id:'order-0',kind:'label',path:'label.pdf'}];
 db.tables.tiktok_inventory_attachments=[{line_id:'line-0',quantity:1,consumed_quantity:0,display_snapshot:{title:'Selected ring'}},{line_id:'line-extra',quantity:1,consumed_quantity:0,display_snapshot:{title:'Lost necklace stock'}}];
 const page=await open(t,db);await page.locator('[data-expand="buyer-one"]').first().click();const lost=page.locator('[data-tk-work-line="line-extra"]');await lost.getByRole('button',{name:'Mark lost',exact:true}).click();await expect(lost).toContainText('Lost · excluded from completion');assert.equal(db.calls.find(c=>c.name==='save_tiktok_line_work').args._action,'not_found');
 await page.locator('[data-tiktok-finish="buyer-one"]').click();const check=id=>page.locator(`[data-complete-line="${id}"]`);
 await expect(check('line-extra')).not.toBeChecked();await expect(check('line-extra')).toBeDisabled();await expect(check('line-0')).toBeChecked();await expect(check('line-1')).toBeChecked();
 await check('line-1').uncheck();await expect(page.locator('#tk-completion-review h3')).toHaveText('1 order · 1 item');await expect(page.locator('#tk-completion-inventory')).not.toContainText('Lost necklace stock');await expect(page.locator('#tk-completion-inventory')).toContainText('Selected ring');
 await page.locator('#tk-deselect-all').click();await expect(page.locator('#tk-complete-orders')).toBeDisabled();await expect(page.locator('#completion-photo-camera')).toBeDisabled();await expect(page.locator('[data-phone-camera="photos"]')).toBeDisabled();
 await page.locator('#tk-select-available').click();await expect(check('line-extra')).not.toBeChecked();await expect(check('line-1')).toBeChecked();await check('line-1').uncheck();await page.locator('#tk-completion-note').fill('Only the ring is packed.');
 const jpg=Buffer.from((await page.evaluate(()=>photoData)).split(',')[1],'base64');await page.locator('#completion-photo-camera').setInputFiles({name:'selected-ring.jpg',mimeType:'image/jpeg',buffer:jpg});await check('line-0').click();await expect(check('line-0')).toBeChecked();await expect(page.locator('#tk-completion-status')).toContainText('Save or remove');await page.locator('#save-completion-photos').click();await expect(page.locator('#completion-photo-saved img')).toHaveCount(1,{timeout:20000});
 const proof=db.calls.find(c=>c.name==='add_tiktok_order_completion_photos').args;assert.deepEqual(proof._order_line_ids,['line-0']);assert.deepEqual(proof._item_scope.map(l=>l.id),['line-0']);
 await page.setViewportSize({width:390,height:844});assert.equal(await page.locator('.completion-photos-card').evaluate(el=>el.scrollWidth<=el.clientWidth),true);await page.locator('.completion-photos-card').evaluate(el=>el.scrollTop=0);await mkdir(new URL('../outputs/tiktok-pipeline/',import.meta.url),{recursive:true});await page.screenshot({path:new URL('../outputs/tiktok-pipeline/line-selection-mobile.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});
 await page.locator('#tk-completion-confirm').check();await page.locator('#tk-complete-orders').click();await expect(page.locator('#tk-status')).toContainText('Remaining items stay pending');
 const call=db.calls.find(c=>c.name==='complete_tiktok_order_lines_review').args;assert.deepEqual(call._line_ids,['line-0']);assert.deepEqual(Object.keys(call._revisions),['order-0']);assert.equal(call._note,'Only the ring is packed.');assert.equal(db.stock,4);assert.equal(db.tables.tiktok_orders[0].stage,'preparing');assert.equal(db.tables.tiktok_orders[1].stage,'pending');assert.equal(db.tables.tiktok_inventory_attachments[1].consumed_quantity,0);
 await page.locator('[data-tiktok-finish="buyer-one"]').click();await expect(check('line-0')).toBeDisabled();await expect(check('line-0')).not.toBeChecked();await expect(page.locator('[data-review-line="line-0"]')).toContainText('Already completed');await page.locator('#done-completion-photos').click();
 await lost.getByRole('button',{name:'Mark found',exact:true}).click();await page.locator('[data-tiktok-finish="buyer-one"]').click();await expect(check('line-extra')).toBeEnabled();await expect(check('line-extra')).toBeChecked();
});
test('refresh deselects newly lost items and preserves manual exclusions and notes',async t=>{
 const db=fixture(),page=await open(t,db);await page.locator('[data-tiktok-finish="buyer-one"]').click();await page.locator('[data-complete-line="line-1"]').uncheck();await page.locator('#tk-completion-note').fill('Keep my note');
 db.tables.tiktok_line_work.push({line_id:'line-0',revision:1,item_search:'not_found'});db.tables.tiktok_orders[0].revision++;
 await page.locator('#tk-refresh-completion-review').click();await expect(page.locator('[data-complete-line="line-0"]')).not.toBeChecked();await expect(page.locator('[data-complete-line="line-0"]')).toBeDisabled();await expect(page.locator('[data-complete-line="line-1"]')).not.toBeChecked();await expect(page.locator('#tk-completion-note')).toHaveValue('Keep my note');await expect(page.locator('#tk-complete-orders')).toBeDisabled();
 db.tables.tiktok_line_work[0].item_search='found';db.tables.tiktok_orders[0].revision++;await page.locator('#tk-refresh-completion-review').click();await expect(page.locator('[data-complete-line="line-0"]')).toBeEnabled();await expect(page.locator('[data-complete-line="line-0"]')).not.toBeChecked();await page.locator('[data-complete-line="line-0"]').check();await expect(page.locator('#completion-photo-camera')).toBeEnabled();
 await page.locator('[data-phone-camera="photos"]').click();await expect(page.locator('#phone-camera-pair-modal')).toBeVisible();await expect.poll(()=>db.calls.filter(c=>c.name==='send_tiktok_order_to_phone').length).toBe(1);assert.deepEqual(db.calls.find(c=>c.name==='send_tiktok_order_to_phone').args._line_ids,['line-0']);
});
test('completion review shows exact orders, captures, missing and multiple labels, photos and optional notes',async t=>{
 const db=fixture();db.tables.tiktok_orders[0].notes='Keep the jewelry box';db.tables.tiktok_orders[0].buyer_message='Please include the gift note.';
 db.tables.tiktok_order_receipt_photos=[{id:'receipt-a',line_id:'line-0',path:'capture.jpg',thumbnail_path:'capture-thumb.jpg',video_time:42},{id:'removed',line_id:'line-1',removed_at:'2026-01-01',files_deleted_at:'2026-01-01',path:'removed.jpg'}];
 db.tables.tiktok_order_documents=[{id:'label-a',order_id:'order-0',kind:'label',path:'first.pdf',filename:'Original label.pdf',tracking_number:'9400000000000000000001'},{id:'label-b',order_id:'order-0',kind:'label',path:'second.pdf',filename:'Replacement label.pdf',tracking_number:'9400000000000000000002'},{id:'packet',order_id:'order-1',kind:'packet',path:'packet.pdf',filename:'Not a shipping label.pdf'}];
 const page=await open(t,db);await page.locator('[data-tiktok-finish="buyer-one"]').click();const review=page.locator('#tk-completion-review');
 await expect(page.locator('#completion-photos-title')).toHaveText('Review & complete TikTok orders');await expect(page.locator('#completion-photos-title')).toBeFocused();assert.equal(await page.locator('.completion-photos-card').evaluate(el=>el.scrollTop),0);await expect(review).toContainText('2 orders · 3 items');await expect(review.locator('[data-review-order]')).toHaveCount(2);await expect(review).not.toContainText(db.tables.tiktok_orders[2].order_number);
 await expect(review.locator('[data-review-order="order-0"]')).toContainText('2 shipping labels attached');await expect(review.locator('[data-review-order="order-1"]')).toContainText('Shipping label missing');await expect(review).toContainText('multiple labels');await expect(review).toContainText('Keep the jewelry box');await expect(review).toContainText('Please include the gift note.');await expect(review).not.toContainText('Not a shipping label.pdf');
 await expect(review.locator('[data-tk-photo-line="line-0"] img')).toBeVisible();await expect(review.locator('[data-review-order="order-1"]')).toContainText('No receipt capture saved');await expect(page.locator('#completion-photo-context')).toBeHidden();
 await page.evaluate(()=>{window.labelPreviews=[];window.open=()=>({opener:null,close(){},location:{replace(url){labelPreviews.push(url);}}});});await review.locator('[data-review-label="label-b"]').click();await expect.poll(()=>page.evaluate(()=>labelPreviews.length)).toBe(1);
 await page.locator('#tk-completion-note').fill('Gift note enclosed.');await page.locator('#tk-completion-confirm').check();await page.locator('#tk-complete-orders').click();await expect(page.locator('#tk-completion-status')).toContainText('shipping label for every selected order');assert.equal(db.calls.filter(c=>c.name==='complete_tiktok_order_lines_review').length,0);
 await mkdir(new URL('../outputs/tiktok-pipeline/',import.meta.url),{recursive:true});await page.locator('.completion-photos-card').evaluate(el=>el.scrollTop=0);await page.screenshot({animations:'disabled',path:new URL('../outputs/tiktok-pipeline/completion-review-desktop.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});
 await page.setViewportSize({width:390,height:844});await page.locator('.completion-photos-card').evaluate(el=>el.scrollTop=0);assert.equal(await page.locator('.completion-photos-card').evaluate(el=>el.scrollWidth<=el.clientWidth),true);await page.screenshot({animations:'disabled',path:new URL('../outputs/tiktok-pipeline/completion-review-mobile.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});await page.setViewportSize({width:1440,height:950});
 db.tables.tiktok_order_documents.push({id:'label-c',order_id:'order-1',kind:'label',path:'third.pdf',filename:'Second order.pdf'});await page.locator('#tk-refresh-completion-review').click();await expect(review).toContainText('Every selected order has a saved label');await expect(page.locator('#tk-completion-note')).toHaveValue('Gift note enclosed.');await expect(page.locator('#tk-completion-confirm')).not.toBeChecked();
 const jpg=Buffer.from((await page.evaluate(()=>photoData)).split(',')[1],'base64');await page.locator('#completion-photo-camera').setInputFiles({name:'final-order.jpg',mimeType:'image/jpeg',buffer:jpg});await page.locator('#tk-refresh-completion-review').click();await expect(page.locator('#tk-completion-status')).toContainText('Save or remove');await page.locator('#save-completion-photos').click();await expect(page.locator('#completion-photo-saved img')).toHaveCount(1,{timeout:15000});
 await page.locator('#tk-completion-note').scrollIntoViewIfNeeded();await page.screenshot({animations:'disabled',path:new URL('../outputs/tiktok-pipeline/completion-review-photos-notes.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});
 await page.locator('#tk-completion-confirm').check();await page.locator('#tk-complete-orders').click();await expect(page.locator('#tk-status')).toContainText('Orders completed');const call=db.calls.find(c=>c.name==='complete_tiktok_order_lines_review');assert.deepEqual(call.args._line_ids,['line-0','line-1']);assert.equal(call.args._note,'Gift note enclosed.');assert.equal(db.tables.tiktok_orders[2].stage,'pending');
});

test('bulk PDFs match and split exact pages, retry saves once, and printing starts only after attachment',async t=>{
 const db=fixture(),page=await open(t,db);await expect(page.locator('.tk-buyer')).toHaveCount(2);const numbers=db.tables.tiktok_orders.map(o=>o.order_number);
 await page.locator('.tk-label-file input').setInputFiles({name:'labels.pdf',mimeType:'application/pdf',buffer:await pdf([numbers[0]+' '+numbers[1],numbers[2]])});await expect(page.locator('[data-page-orders]').first()).toHaveValue(numbers.slice(0,2).join(';'));await expect(page.locator('[data-page-orders]').nth(1)).toHaveValue(numbers[2]);
 await page.locator('[data-label-save]').click();await expect(page.locator('[data-label-status]')).toContainText('Confirm');assert.equal(db.uploads.length,0);await page.locator('[data-label-confirm]').check();db.failLabels=true;await page.locator('[data-label-save]').click();await expect(page.locator('[data-label-status]')).toContainText('Save interrupted');await expect(page.locator('[data-label-print]')).toBeDisabled();
 await page.locator('[data-label-save]').click();await expect(page.locator('[data-label-status]')).toContainText('Labels saved to 3');const docs=db.tables.tiktok_order_documents;assert.equal(docs.length,3);assert.equal(docs[0].path,docs[1].path);assert.notEqual(docs[0].path,docs[2].path);assert.equal(db.files.size,2);
 for(const file of db.files.values()){const output=await PDFDocument.load(Buffer.from(file.base64,'base64'));assert.equal(output.getPageCount(),1);}
 assert.equal(await page.evaluate(()=>prints.length),0);await page.locator('[data-label-print]').click();await expect(page.locator('[data-label-status]')).toContainText('printer picker');assert.equal(await page.evaluate(()=>prints.length),1);assert.equal(db.files.size,3);assert.equal((await PDFDocument.load(Buffer.from([...db.files.values()][2].base64,'base64'))).getPageCount(),2);
});
test('successive PDF batches reset confirmation and printing until the new labels are saved',async t=>{
 const db=fixture(),page=await open(t,db);
 for(const [i,order] of db.tables.tiktok_orders.slice(0,2).entries()){
  await page.locator('.tk-label-file input').setInputFiles({name:'label-'+i+'.pdf',mimeType:'application/pdf',buffer:await pdf([order.order_number])});
  await expect(page.locator('[data-page-orders]')).toHaveValue(order.order_number);await expect(page.locator('[data-label-save]')).toHaveText('Save labels to orders');await expect(page.locator('[data-label-print]')).toBeDisabled();await expect(page.locator('[data-label-confirm]')).toBeEnabled();await expect(page.locator('[data-label-confirm]')).not.toBeChecked();
  await page.locator('[data-label-confirm]').check();await page.locator('[data-label-save]').click();await expect(page.locator('[data-label-save]')).toHaveText('Labels saved');await expect(page.locator('[data-label-print]')).toBeEnabled();await expect(page.locator('[data-label-confirm]')).toBeDisabled();
 }
 assert.equal(db.tables.tiktok_order_documents.length,2);assert.equal(await page.evaluate(()=>prints.length),0);
});

test('unmatched or mixed-buyer pages cannot attach until their coverage is corrected',async t=>{
 const db=fixture(),page=await open(t,db);await page.locator('.tk-label-file input').setInputFiles({name:'label.pdf',mimeType:'application/pdf',buffer:await pdf(['Unidentified label'])});await expect(page.locator('[data-label-save]')).toBeEnabled();await page.locator('[data-label-confirm]').check();await page.locator('[data-label-save]').click();await expect(page.locator('[data-label-status]')).toContainText('Choose the order IDs');
 await page.locator('[data-page-orders]').fill(db.tables.tiktok_orders[0].order_number+';'+db.tables.tiktok_orders[2].order_number);await expect(page.locator('[data-label-confirm]')).not.toBeChecked();await expect(page.locator('.tk-label-customer')).toContainText('@buyer-two');await page.locator('[data-label-confirm]').check();await page.locator('[data-label-save]').click();await expect(page.locator('[data-label-status]')).toContainText('different buyers');assert.equal(db.uploads.length,0);
});
test('QR phone sign-in uploads both sizes once, updates desktop, then completes only the selected TikTok buyer',async t=>{
 const db=fixture();db.tables.tiktok_order_documents=db.tables.tiktok_orders.map(o=>({id:'label-'+o.id,order_id:o.id,kind:'label',path:'fixture.pdf'}));const desktop=await open(t,db);await desktop.locator('[data-tiktok-phone="buyer-one"]').click();await expect(desktop.locator('#phone-pair-qr svg')).toBeVisible();const link=await desktop.locator('#phone-pair-link').inputValue();assert.match(link,/pending-tiktok-orders.html#phone-camera=/);
 const mobile=await open(t,db,{phoneLink:link,loggedIn:false});await expect(mobile.locator('#phone-camera-login')).toBeVisible();await mobile.locator('#phone-camera-email').fill('phone@fixture.test');await mobile.locator('#phone-camera-password').fill('fixture-password');await mobile.locator('#phone-camera-login-submit').click();await expect(mobile.locator('#completion-photo-context')).toContainText('buyer-one');await expect(mobile.locator('#completion-photo-context')).toContainText('Qty 2');assert.equal(await mobile.locator('#tk-orders .tk-buyer').count(),0);
 const jpg=Buffer.from((await mobile.evaluate(()=>photoData)).split(',')[1],'base64');await mobile.locator('#completion-photo-camera').setInputFiles({name:'packed.jpg',mimeType:'image/jpeg',buffer:jpg});db.failThumbnail=true;await mobile.locator('#save-completion-photos').click();await expect(mobile.locator('#completion-photo-status')).toContainText('Thumbnail upload unavailable');await mobile.locator('#save-completion-photos').click();await expect(mobile.locator('#completion-photo-status')).toContainText('Saved to the order');await expect(desktop.locator('#phone-pair-photos img')).toHaveCount(1);
 assert.equal(db.files.size,2);assert.equal(db.uploads.filter(u=>!u.path.endsWith('-thumb.jpg')).length,1);assert.equal(new Set(db.uploads.map(u=>u.path)).size,2);for(const u of db.uploads){assert.equal(u.bucket,'tiktok-completion-photos');assert.ok(Math.max(...u.dimensions)<=(u.path.endsWith('-thumb.jpg')?320:1600));}
 const saved=db.calls.filter(c=>c.name==='add_tiktok_order_completion_photos');assert.equal(saved.length,2);assert.equal(saved[1].args._item_scope[0].quantity,2);await desktop.locator('#done-phone-camera-pair').click();await desktop.locator('[data-tiktok-finish="buyer-one"]').click();await expect(desktop.locator('#completion-photo-saved img')).toHaveCount(1);await desktop.locator('#tk-complete-orders').click();await expect(desktop.locator('#tk-completion-status')).toContainText('Confirm');await desktop.locator('#tk-completion-confirm').check();await desktop.locator('#tk-complete-orders').click();await expect(desktop.locator('#tk-status')).toContainText('Orders completed');await expect(desktop.locator('.tk-buyer')).toHaveCount(1);assert.equal(db.tables.tiktok_orders[2].stage,'pending');
 const history=await open(t,db,{history:true});await expect(history.locator('.tk-buyer')).toHaveCount(1);await history.locator('[data-tiktok-finish="buyer-one"]').click();await expect(history.locator('#completion-photo-saved img')).toHaveCount(1);await expect(history.locator('#tk-completion-finish')).toBeHidden();await history.locator('#done-completion-photos').click();await history.locator('[data-tiktok-phone="buyer-one"]').click();await expect(history.locator('#phone-camera-pair-modal')).toBeVisible();await expect.poll(()=>db.calls.filter(c=>c.name==='send_tiktok_order_to_phone').length).toBe(2);assert.deepEqual(db.calls.filter(c=>c.name==='send_tiktok_order_to_phone').at(-1).args._line_ids,['line-0','line-1']);assert.ok(db.calls.every(c=>!c.name.includes('ebay')));
});

test('Complete order phone pairing preserves names, falls back to username, and stays connected between server heartbeats',async t=>{
 const db=fixture();db.tables.tiktok_orders[0].recipient_name='Pat Rivera';db.heartbeatAge=45000;
 const desktop=await open(t,db);await desktop.locator('[data-tiktok-finish="buyer-one"]').click();await desktop.locator('[data-phone-camera="photos"]').click();await expect(desktop.locator('#phone-pair-qr svg')).toBeVisible();
 await expect(desktop.locator('#phone-pair-order .photo-order-customer-name')).toHaveText(['Pat Rivera','buyer-one']);await expect(desktop.locator('#phone-pair-order')).not.toContainText('Name not provided');
 const link=await desktop.locator('#phone-pair-link').inputValue(),mobile=await open(t,db,{phoneLink:link});await expect(mobile.locator('#completion-photo-context .photo-order-customer-name')).toHaveText(['Pat Rivera','buyer-one']);
 await expect(desktop.locator('#phone-pair-connection')).toContainText('Phone connected');await expect(mobile.locator('#completion-photo-camera')).toBeEnabled();
 const first=db.calls.find(c=>c.name==='send_tiktok_order_to_phone').args._request_id;await desktop.locator('#done-phone-camera-pair').click();await desktop.locator('[data-phone-camera="photos"]').click();await expect(desktop.locator('#phone-pair-progress')).toContainText('Ready for photos');assert.equal(db.calls.filter(c=>c.name==='send_tiktok_order_to_phone').at(-1).args._request_id,first);await expect(mobile.locator('#phone-camera-next')).toBeHidden();
 await mkdir(new URL('../output/tiktok-phone/',import.meta.url),{recursive:true});await desktop.screenshot({path:'output/tiktok-phone/pairing-desktop.png'});await mobile.screenshot({path:'output/tiktok-phone/receiver-mobile.png',fullPage:true});
});

test('phone reconnect preserves unsaved photos and a new request never changes their order scope',async t=>{
 const db=fixture(),desktop=await open(t,db);await desktop.locator('[data-tiktok-phone="buyer-one"]').click();await expect(desktop.locator('#phone-pair-qr svg')).toBeVisible();const mobile=await open(t,db,{phoneLink:await desktop.locator('#phone-pair-link').inputValue()});await expect(mobile.locator('#completion-photo-camera')).toBeEnabled();
 const jpg=Buffer.from((await mobile.evaluate(()=>photoData)).split(',')[1],'base64');await mobile.locator('#completion-photo-camera').setInputFiles({name:'original-buyer.jpg',mimeType:'image/jpeg',buffer:jpg});
 db.phoneReadError={message:'Staff session interrupted',code:'42501'};await expect(mobile.locator('#phone-camera-reconnect')).toBeVisible();await expect(mobile.locator('#completion-photo-pending img')).toHaveCount(1);db.phoneReadError=null;await mobile.locator('#phone-camera-reconnect').click();await expect(mobile.locator('#phone-camera-reconnect')).toBeHidden();await expect(mobile.locator('#completion-photo-pending img')).toHaveCount(1);
 await desktop.locator('#done-phone-camera-pair').click();await desktop.locator('[data-tiktok-phone="buyer-two"]').click();await expect(mobile.locator('#phone-camera-next')).toBeVisible();await expect(mobile.locator('#completion-photo-context')).toContainText('buyer-one');
 await mobile.locator('#phone-camera-open-next').click();await expect(mobile.locator('#phone-camera-status')).toContainText('Save or remove');await mobile.locator('#save-completion-photos').click();await expect(mobile.locator('#completion-photo-status')).toContainText('Saved to the order');await expect(mobile.locator('#completion-photo-context')).toContainText('buyer-one');const chooser=mobile.waitForEvent('filechooser');await mobile.locator('#phone-camera-open-next').click();await chooser;await expect(mobile.locator('#completion-photo-context')).toContainText('buyer-two');await expect(mobile.locator('#phone-camera-next')).toBeHidden();assert.deepEqual(db.calls.filter(c=>c.name==='add_tiktok_order_completion_photos').map(c=>c.args._order_id).sort(),['order-0','order-1']);
 assert.equal(db.calls.some(c=>c.name==='complete_tiktok_order_lines_review'),false);
});

test('scan a line barcode, verify source/quantity, and deduct only linked units when that buyer completes',async t=>{
 const db=fixture();db.tables.tiktok_order_documents=db.tables.tiktok_orders.map(o=>({id:'label-'+o.id,order_id:o.id,kind:'label',path:'fixture.pdf'}));
 for(const l of db.tables.tiktok_order_lines)db.tables.tiktok_order_completion_photos.push({id:'proof-'+l.id,order_id:l.order_id,payload:{proof_type:'completion_photo',order_line_ids:[l.id]},photo_attachments:[]});
 const page=await open(t,db);await page.locator('[data-tiktok-finish="buyer-one"]').click();await expect(page.locator('#tk-completion-inventory')).toContainText('No inventory linked');await page.locator('#tk-completion-inventory [data-tk-inventory="line-1"]').click();await expect(page.locator('#tk-inventory-order')).toContainText('Qty 2');await expect(page.locator('[data-scan-target="tk-inventory-search"]')).toBeVisible();
 await page.locator('#tk-inventory-search').fill('0000123');await page.locator('#tk-inventory-search').press('Enter');await expect(page.locator('#tk-inventory-item')).toContainText('Gold ring');await expect(page.locator('#tk-inventory-quantity')).toHaveValue('2');await page.locator('#tk-inventory-quantity').fill('3');await expect(page.locator('#tk-inventory-save')).toBeDisabled();await page.locator('#tk-inventory-quantity').fill('1');await page.locator('#tk-inventory-save').click();await expect(page.locator('#tk-inventory-editor')).not.toBeVisible();assert.equal(db.stock,5);
 await expect(page.locator('#tk-completion-inventory')).toContainText('1 to deduct');assert.equal(db.calls.find(c=>c.name==='lookup_pending_checkout_items').args._term,'0000123');assert.equal(db.calls.find(c=>c.name==='save_tiktok_inventory_attachment').args._line_id,'line-1');await page.locator('#tk-completion-confirm').check();await page.locator('#tk-complete-orders').click();await expect(page.locator('#tk-status')).toContainText('1 inventory units deducted');assert.equal(db.stock,4);assert.equal(db.tables.tiktok_inventory_attachments[0].consumed_quantity,1);assert.equal(db.tables.tiktok_orders[2].stage,'pending');
 const history=await open(t,db,{history:true});await history.locator('[data-expand="buyer-one"]').first().click();await expect(history.locator('.tk-inventory-line')).toContainText(['No inventory linked','1 deducted']);await history.locator('[data-tk-inventory="line-1"]').click();await expect(history.locator('#tk-inventory-current')).toContainText('1 deducted');await expect(history.locator('#tk-inventory-controls')).toBeHidden();
});

test('front item completion opens the buyer review without completing or changing selection rules',async t=>{
 const db=fixture(),page=await open(t,db);db.tables.tiktok_line_work.push({line_id:'line-1',item_search:'not_found',revision:1});await page.locator('#tk-refresh').click();
 await page.locator('[data-expand="buyer-one"]').first().click();const item=page.locator('.tk-order-item').first();
 await expect(item.locator('[data-tk-work="watch"]')).toBeVisible();await item.locator('[data-tk-work="watch"]').click();
 await expect(item.locator('[data-certificate-line]')).toBeVisible();await expect(item.locator('[data-tk-work="missing"]')).toBeVisible();await expect(item.locator('[data-tk-work="require_cgl"]')).toBeVisible();
 await item.locator('[data-tk-line-finish]').click();await expect(page.locator('[data-complete-line="line-0"]')).toBeChecked();await expect(page.locator('[data-complete-line="line-1"]')).not.toBeChecked();await expect(page.locator('[data-complete-line="line-2"]')).toHaveCount(0);
 assert.equal(db.calls.filter(c=>c.name==='complete_tiktok_order_lines_review').length,0);
 await page.locator('#done-completion-photos').click();
 await page.locator('[data-tiktok-order="order-0"]').getByRole('button',{name:'Open order',exact:true}).click();
 await expect(page.locator('#tk-detail')).toBeVisible();await page.locator('#tk-detail [data-tk-line-finish]').first().click();
 await expect(page.locator('#tk-detail')).not.toBeVisible();await expect(page.locator('[data-complete-line="line-0"]')).toBeVisible();
 await page.locator('[data-complete-line="line-0"]').uncheck();await expect(page.locator('#tk-complete-orders')).toBeDisabled();
});

test('item controls, missing-watch confirmation, CGL copies and cancellation filters keep buyer bundles together',async t=>{
 const db=fixture(),page=await open(t,db);await mkdir(new URL('../outputs/tiktok-pipeline/',import.meta.url),{recursive:true});await page.locator('[data-expand="buyer-one"]').first().click();const line=page.locator('[data-tk-work-line="line-0"]');
 await line.locator('[data-tk-work="not_found"]').click();await expect(line.locator('[data-tk-work="not_found"]')).toBeDisabled();await page.locator('[data-mq-key=missing]').click();await expect(page.locator('.tk-buyer')).toHaveCount(1);await expect(page.locator('.tk-order-row')).toHaveCount(1);await page.locator('[data-context]').click();await expect(page.locator('.tk-order-row')).toHaveCount(2);await page.locator('[data-context]').click();await expect(page.locator('.tk-order-row')).toHaveCount(1);
 await line.locator('[data-tk-work="found"]').click();await expect(page.locator('.tk-buyer')).toHaveCount(0);await page.locator('[data-mq-type=work][data-mq-key=all]').click();await line.locator('[data-tk-work="watch"]').click();await line.locator('[data-tk-work="require_cgl"]').click();await line.locator('[data-tk-work="missing"]').click();await expect(line).toContainText('Watch missing');await line.locator('[data-tk-work="watch_found"]').click();await page.locator('.tk-work-dialog [data-save]').click();await expect(page.locator('.tk-work-dialog [data-status]')).toContainText('physically');await page.locator('.tk-work-dialog [data-confirm]').check();await page.locator('.tk-work-dialog [data-save]').click();await expect(line.locator('[data-tk-work="missing"]')).toBeVisible();await expect(line).toContainText('Pending CGL');
 await page.locator('.tk-buyer').first().screenshot({animations:'disabled',style:'.header,.phone-orders-header{visibility:hidden!important}',path:new URL('../outputs/tiktok-pipeline/tiktok-organized-desktop.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});
 await line.locator('[data-certificate-line]').click();await expect(page.locator('[data-scan-target="certificate-qr"]')).toBeVisible();await page.locator('#certificate-files').setInputFiles({name:'CGL.pdf',mimeType:'application/pdf',buffer:await pdf(['Certificate copy fixture'])});await page.locator('.certificate-identifiers summary').click();await page.locator('#certificate-report').fill('CGL-123');await page.locator('#certificate-save').click();await expect(page.locator('#certificate-status')).toContainText('copy saved');assert.equal(db.tables.tiktok_line_work[0].certificate_id,undefined);assert.equal(db.uploads.at(-1).bucket,'tiktok-order-certificates');assert.match(db.uploads.at(-1).path,/^certificates\/00000000-0000-4000-8000-000000000001\/line-0\//);
 await page.locator('[data-certificate-verify]').click();await expect(page.locator('#certificate-status')).toContainText('Check');await page.locator('[data-certificate-checked]').check();await page.locator('[data-certificate-verify]').click();await expect(page.locator('#certificate-saved')).toContainText('CGL confirmed');await page.locator('#certificate-close').click();await expect(line).toContainText('CGL confirmed');
 await line.locator('[data-certificate-line]').click();await page.getByText('Wrong certificate?',{exact:true}).click();await page.locator('textarea[aria-label="Correction reason"]').fill('Wrong watch report');await page.locator('[data-certificate-incorrect]').click();await expect(page.locator('#certificate-saved')).toContainText('Marked incorrect');await page.locator('#certificate-close').click();await expect(line).toContainText('Pending CGL');

});
test('work buttons remain usable on a phone and closed history keeps changes read-only',async t=>{
 const db=fixture(),page=await open(t,db);await page.setViewportSize({width:390,height:844});await page.locator('[data-expand="buyer-one"]').first().click();await page.locator('[data-tk-work-line="line-0"] [data-tk-work="watch"]').click();await expect(page.locator('[data-tk-work-line="line-0"] [data-tk-work="require_cgl"]')).toBeVisible();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.locator('.tk-buyer').first().screenshot({animations:'disabled',style:'.header,.phone-orders-header{visibility:hidden!important}',path:new URL('../outputs/tiktok-pipeline/tiktok-organized-mobile.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});
 for(const width of [320,820,1024,1440]){
  await page.setViewportSize({width,height:950});const card=page.locator('.tk-buyer').first(),menu=card.locator('.tk-card-tools');await menu.locator('summary').click();await expect(menu.getByRole('button',{name:'Buyer packet PDF'})).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),{message:`Card fits ${width}px viewport`}).toBe(true);await menu.locator('summary').press('Escape');await expect(menu).not.toHaveAttribute('open','');await expect(menu.locator('summary')).toBeFocused();await expect(card).toHaveClass(/is-expanded/);
 }
 db.tables.tiktok_orders[0].stage='completed';const history=await open(t,db,{history:true});await history.locator('[data-expand="buyer-one"]').first().click();await expect(history.locator('[data-tk-work="found"]')).toBeDisabled();await expect(history.locator('[data-tk-cancel]')).toHaveCount(0);await expect(history.locator('[data-certificate-line]')).toBeEnabled();
});

test('completion automatically excludes cancelled items while keeping the other buyer items selectable',async t=>{
 const db=fixture();db.tables.tiktok_order_lines[0].cancelled_at='2026-10-18';db.tables.tiktok_order_lines.push({id:'line-extra',order_id:'order-0',sku_id:'1732759903849189629',title:'Available necklace',quantity:1});
 const page=await open(t,db);await page.locator('[data-tiktok-finish="buyer-one"]').click();const cancelled=page.locator('[data-review-line="line-0"]');await expect(cancelled).toContainText('Cancelled · excluded from completion');await expect(cancelled.locator('[data-complete-line]')).not.toBeChecked();await expect(cancelled.locator('[data-complete-line]')).toBeDisabled();await expect(page.locator('[data-complete-line="line-extra"]')).toBeChecked();await expect(page.locator('[data-complete-line="line-1"]')).toBeChecked();
});


test('Cancel and sign closes only flagged orders; packing excludes them and history retains the signed order',async t=>{
 const db=fixture();db.tables.tiktok_orders[0].marketplace_status='Canceled';
 const packing=await open(t,db);await packing.locator('[data-expand="buyer-one"]').first().click();await expect(packing.locator('[data-tiktok-order="order-0"]')).toHaveCount(0);await expect(packing.locator('[data-tiktok-order="order-1"]')).toBeVisible();
 await packing.locator('[data-tiktok-finish="buyer-one"]').click();await expect(packing.locator('[data-review-order]')).toHaveCount(1);await expect(packing.locator('[data-review-order]')).toHaveAttribute('data-review-order','order-1');
 const cancel=await open(t,db,{cancellations:true});await expect(cancel.locator('#tk-cancelled-link')).toHaveText('Cancellations (1)');await expect(cancel.locator('[data-tk-cancel-buyer]')).toHaveText('Cancel');await cancel.locator('[data-tk-cancel-buyer]').click();const dialog=cancel.locator('.tk-cancellation-dialog');await expect(dialog.locator('[name=orders]')).toHaveCount(1);await expect(dialog.locator('[name=orders]')).toHaveValue('order-0');
 await expect(dialog.locator('[name=confirmed]')).toHaveCount(0);await dialog.locator('[name=password]').fill('fixture-password');await dialog.locator('[type=submit]').click();await expect(dialog).toHaveCount(0);await expect(cancel.locator('.tk-buyer')).toHaveCount(0);await expect(cancel.locator('[data-tk-cancel-buyer]')).toHaveCount(0);
 const call=db.calls.find(c=>c.name==='sign_tiktok_cancellations');assert.deepEqual(call.args._order_ids,['order-0']);assert.equal(call.args._note,null);assert.equal(db.stock,5);assert.equal(db.tables.tiktok_orders[1].marketplace_status,'To ship');const history=await open(t,db,{history:true});await history.locator('[data-expand="buyer-one"]').first().click();await expect(history.locator('[data-tiktok-order="order-0"]')).toBeVisible();
});
function completionEvidence(orderId,path,extra={}){
 return {id:'proof-'+path,order_id:orderId,created_at:'2026-11-18T22:19:21Z',payload:{proof_type:'completion_photo'},photo_attachments:[{bucket:'tiktok-completion-photos',path,thumbnail_path:path+'-thumb',label:'image.jpg'}],...extra};
}

test('completion photos show immediately on collapsed cards in Pending, History and Cancellations with exact order scope',async t=>{
 for(const mode of ['pending','history','cancellations']){
  const db=fixture();
  if(mode==='history')db.tables.tiktok_orders.forEach(o=>o.stage='completed');
  if(mode==='cancellations')db.tables.tiktok_orders.forEach(o=>{o.stage='completed';o.cancel_return='Defective item';});
  db.tables.tiktok_order_completion_photos.push(completionEvidence('order-0','first.jpg'),completionEvidence('order-0','first.jpg',{id:'duplicate'}),completionEvidence('order-1','second.jpg'),completionEvidence('order-0','removed.jpg',{payload:{proof_type:'completion_photo',history_removed:true}}),completionEvidence('order-0','receipt.jpg',{payload:{proof_type:'receipt_photo'}}));
  const page=await open(t,db,{history:mode==='history',cancellations:mode==='cancellations'});
  const evidence=page.locator('#tk-orders [data-tk-completion-order="order-0"]');
  await expect(evidence.getByRole('img')).toHaveCount(1);await expect(evidence.getByRole('img')).toBeVisible();
  await expect(page.locator('.tk-buyer').first()).toHaveClass(/is-collapsed/);
  await expect(page.locator('#tk-orders [data-tk-completion-order="order-1"] img')).toHaveCount(1);
  await expect(page.locator('#tk-orders [data-tk-completion-order="order-2"]')).toContainText('No completion photos saved.');
  await evidence.getByRole('button').click();const viewer=page.getByRole('dialog',{name:'Order completion photo'});
  await expect(viewer).toBeVisible();await expect(viewer).toContainText(db.tables.tiktok_orders[0].order_number);await expect(viewer.getByRole('img')).toBeVisible();
  await viewer.getByRole('button',{name:'Close completion photo'}).click();
  await page.locator('[data-expand="buyer-one"]').first().click();await page.locator('[data-tiktok-order="order-0"] button[data-order="order-0"]').first().click();
  await expect(page.locator('#tk-detail [data-tk-completion-order="order-0"] img')).toBeVisible();await page.locator('#tk-close-detail').click();
  if(mode==='cancellations'){
   await page.locator('[data-expand="buyer-one"]').first().click();
   await page.setViewportSize({width:390,height:844});await expect(evidence.getByRole('img')).toBeVisible();
   await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await mkdir(new URL('../outputs/tiktok-pipeline/',import.meta.url),{recursive:true});
   await page.locator('.tk-buyer').first().screenshot({path:new URL('../outputs/tiktok-pipeline/completion-evidence-mobile.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});
   await page.setViewportSize({width:1440,height:1100});await page.locator('.tk-buyer').first().screenshot({path:new URL('../outputs/tiktok-pipeline/completion-evidence-desktop.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});
  }
  assert.equal(db.calls.some(c=>/complete_tiktok|sign_tiktok|add_tiktok|correct_tiktok/.test(c.name)),false);
 }
});

test('completion evidence distinguishes loading failures from missing photos, retries and reflects removal',async t=>{
 const db=fixture();db.failEvidence=true;db.tables.tiktok_order_completion_photos.push(completionEvidence('order-0','saved.jpg'));
 const page=await open(t,db),evidence=page.locator('#tk-orders [data-tk-completion-order="order-0"]');
 await expect(evidence).toContainText('could not be loaded');await expect(evidence).not.toContainText('No completion photos');
 db.failEvidence=false;await evidence.getByRole('button',{name:'Retry photos'}).click();await expect(evidence.getByRole('img')).toHaveCount(1);
 db.tables.tiktok_order_completion_photos[0].photo_attachments=[];
 await page.evaluate(()=>document.dispatchEvent(new Event('tiktok-completion-photos-changed')));await expect(evidence).toContainText('No completion photos saved.');
});

test('completion evidence reads all metadata pages and uses original images when thumbnails are absent',async t=>{
 const db=fixture();
 for(let i=0;i<500;i++)db.tables.tiktok_order_completion_photos.push(completionEvidence('order-0','repeat.jpg',{id:'proof-'+i}));
 db.tables.tiktok_order_completion_photos.push(completionEvidence('order-0','last.jpg',{photo_attachments:[{bucket:'tiktok-completion-photos',path:'last.jpg'}]}));
 const page=await open(t,db),evidence=page.locator('#tk-orders [data-tk-completion-order="order-0"]');
 await expect(evidence.getByRole('img')).toHaveCount(2);await evidence.scrollIntoViewIfNeeded();
 await expect.poll(()=>evidence.getByRole('img').last().evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
 assert.ok(db.reads.filter(name=>name==='tiktok_order_completion_photos').length>=2);
});

async function mockLabelPreview(page){
 await page.evaluate(()=>{
  window.labelSigns=[];window.labelTabs=[];window.blockLabelPopup=false;window.failLabelSign=false;
  window.open=()=>{
   if(window.blockLabelPopup)return null;
   const tab={opener:window,closed:false,location:{replace(url){tab.url=url;}},close(){tab.closed=true;}};
   window.labelTabs.push(tab);return tab;
  };
  const from=supabase.storage.from;
  supabase.storage.from=bucket=>({...from(bucket),createSignedUrl:async(path,expires)=>{
   if(bucket!=='ebay-labels')return from(bucket).createSignedUrl(path,expires);
   window.labelSigns.push({bucket,path,expires});
   return window.failLabelSign?{error:{message:'Unavailable'}}:{data:{signedUrl:location.origin+'/fixture-label?path='+encodeURIComponent(path)+'&request='+window.labelSigns.length}};
  }});
 });
}

test('shipping label PDF buttons show on collapsed cards and order details in Pending, History and Cancellations',async t=>{
 for(const mode of ['pending','history','cancellations']){
  const db=fixture();
  if(mode==='history')db.tables.tiktok_orders.forEach(o=>o.stage='completed');
  if(mode==='cancellations')db.tables.tiktok_orders.forEach(o=>{o.stage='completed';o.cancel_return='Defective item';});
  db.tables.tiktok_order_documents=[
   {id:'first',order_id:'order-0',kind:'label',path:'first.pdf',filename:'Original label.pdf'},
   {id:'second',order_id:'order-0',kind:'label',path:'second.pdf',filename:'Replacement label.pdf'},
   {id:'other',order_id:'order-1',kind:'label',path:'other.pdf'},
   {id:'packet',order_id:'order-2',kind:'packet',path:'packet.pdf'},
   {id:'missing',order_id:'order-2',kind:'label',path:''}
  ];
  db.tables.tiktok_order_completion_photos.push(completionEvidence('order-0','saved.jpg'));
  const page=await open(t,db,{history:mode==='history',cancellations:mode==='cancellations'});await mockLabelPreview(page);
  const evidence=page.locator('#tk-orders [data-tk-completion-order="order-0"]'),buttons=evidence.getByRole('button',{name:/View shipping label PDF/});
  await expect(buttons).toHaveCount(2);await expect(buttons.first()).toBeVisible();await expect(page.locator('.tk-buyer').first()).toHaveClass(/is-collapsed/);
  await expect(evidence).toContainText('Original label.pdf');await expect(evidence).toContainText('Replacement label.pdf');await expect(evidence.getByRole('img')).toBeVisible();
  await expect(page.locator('#tk-orders [data-tk-completion-order="order-1"]').getByRole('button',{name:'View shipping label PDF',exact:true})).toBeVisible();
  await expect(page.locator('#tk-orders [data-tk-completion-order="order-2"] [data-tk-label-path]')).toHaveCount(0);
  await buttons.nth(1).click();await expect(evidence).toContainText('Opened in a new tab.');
  assert.deepEqual(await page.evaluate(()=>labelSigns),[{bucket:'ebay-labels',path:'second.pdf',expires:120}]);
  assert.deepEqual(await page.evaluate(()=>labelTabs.map(tab=>({opener:tab.opener,url:tab.url}))),[{opener:null,url:origin+'/fixture-label?path=second.pdf&request=1'}]);
  await buttons.nth(1).click();await expect.poll(()=>page.evaluate(()=>labelSigns.length)).toBe(2);
  await page.locator('[data-expand="buyer-one"]').first().click();await page.locator('[data-tiktok-order="order-0"] button[data-order="order-0"]').first().click();
  const detail=page.locator('#tk-detail [data-tk-completion-order="order-0"]');await expect(detail.getByRole('button',{name:'View shipping label PDF 1',exact:true})).toBeVisible();
  await detail.getByRole('button',{name:'View shipping label PDF 1',exact:true}).click();await expect(detail).toContainText('Opened in a new tab.');assert.equal(await page.evaluate(()=>labelSigns.at(-1).path),'first.pdf');
  await page.locator('#tk-close-detail').click();
  if(mode==='cancellations'){
   await page.locator('[data-expand="buyer-one"]').first().click();await page.setViewportSize({width:390,height:844});
   await expect(buttons.first()).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await mkdir(new URL('../outputs/tiktok-pipeline/',import.meta.url),{recursive:true});
   await page.locator('.tk-buyer').first().screenshot({path:new URL('../outputs/tiktok-pipeline/shipping-label-buttons-mobile.png',import.meta.url).pathname.replace(/^\/(.:)/,'$1')});
  }
  assert.equal(db.calls.some(c=>/complete_tiktok|sign_tiktok|attach_tiktok|enqueue_shipping_label_print/.test(c.name)),false);assert.equal(db.uploads.length,0);
 }
});

test('shipping label PDF stays available when photos fail and supports failed signing retries and blocked popups',async t=>{
 const db=fixture();db.failEvidence=true;db.tables.tiktok_order_documents=[{id:'label',order_id:'order-0',kind:'label',path:'label.pdf'}];
 const page=await open(t,db);await mockLabelPreview(page);
 const evidence=page.locator('#tk-orders [data-tk-completion-order="order-0"]'),button=evidence.getByRole('button',{name:'View shipping label PDF',exact:true});
 await expect(evidence).toContainText('Completion photos could not be loaded.');await expect(button).toBeVisible();
 await page.evaluate(()=>window.failLabelSign=true);await button.click();await expect(evidence).toContainText('Could not open this shipping label.');await expect(button).toBeEnabled();assert.equal(await page.evaluate(()=>labelTabs[0].closed),true);
 await page.evaluate(()=>{window.failLabelSign=false;window.blockLabelPopup=true;});await button.click();
 const link=evidence.getByRole('link',{name:'Open shipping label PDF',exact:true});await expect(link).toBeVisible();await expect(link).toHaveAttribute('href',origin+'/fixture-label?path=label.pdf&request=2');await expect(link).toHaveAttribute('target','_blank');await expect(link).toHaveAttribute('rel','noopener');
 db.failEvidence=false;await evidence.getByRole('button',{name:'Retry photos'}).click();await expect(evidence).toContainText('No completion photos saved.');await expect(link).toBeVisible();
 await page.evaluate(()=>window.blockLabelPopup=false);await button.click();await expect(evidence).toContainText('Opened in a new tab.');await expect(link).toHaveCount(0);assert.equal(await page.evaluate(()=>labelSigns.length),3);
 assert.equal(db.calls.some(c=>/complete_tiktok|sign_tiktok|attach_tiktok|enqueue_shipping_label_print/.test(c.name)),false);
});
