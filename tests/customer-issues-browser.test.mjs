import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test,before,after} from 'node:test';
import {chromium,webkit,expect} from '@playwright/test';
let server,browser,origin;
const root=new URL('../',import.meta.url);
before(async()=>{
 server=createServer(async(req,res)=>{const name=new URL(req.url,'http://localhost').pathname.slice(1);if(!/^[\w./-]+$/.test(name)||name.includes('..'))return res.writeHead(404).end();
  try{let body=await readFile(new URL(name,root));if(name.endsWith('.html'))body=body.toString().replace(/<script\b[\s\S]*?<\/script>/gi,'');res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html');res.end(body);}catch{res.writeHead(404).end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;
 browser=await(process.env.INVSTO_ITEM_BROWSER==='webkit'?webkit:chromium).launch();await mkdir(new URL('../test-results/customer-issues',import.meta.url),{recursive:true});
});
after(async()=>{await browser?.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});});

for(const width of [320,390,1366])test(`final return review ${width}px: default Otello, durable handoff, queue and approval`,async t=>{
 const page=await open(t,width);await page.locator('.issue-card').first().click();
 await page.getByRole('button',{name:'Finish my part & send for review',exact:true}).click();
 await expect(page.getByRole('combobox',{name:'Final reviewer',exact:true})).toHaveValue('otello');
 await page.getByLabel('Handoff notes',{exact:true}).fill('Watch inspected and all photographs saved. Review the refund before the deadline.');
 await page.getByLabel('Refund deadline shown on eBay (if available)',{exact:true}).fill('2026-10-16');
 await page.getByLabel('I have saved the return information and evidence. My part is finished and ready for review.',{exact:true}).check();
 assert.ok(await page.locator('#issues-detail').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 await page.screenshot({path:`test-results/customer-issues/final-review-form-${width}.png`});
 await page.getByRole('button',{name:'Save & send for final review',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Awaiting final review',exact:true})).toBeVisible();
 const write=(await page.evaluate(()=>fixtureWrites)).find(x=>x.name==='save_customer_return_review');
 assert.equal(write.args._owner,'otello');assert.equal(write.args._action,'submit');assert.equal(write.args._manual_refund_date,'2026-10-16');assert.equal(write.args._confirmed,true);
 if(width<=900)await page.getByRole('button',{name:'← Cases',exact:true}).click();
 await page.getByRole('button',{name:'Final review 1',exact:true}).click();await expect(page.locator('.issue-card')).toHaveCount(1);
 await expect(page.locator('#issues-sort')).toHaveValue('review_due');await expect(page.locator('.issue-card')).toContainText('Otello');
 await page.screenshot({path:`test-results/customer-issues/final-review-queue-${width}.png`});
 await page.locator('.issue-card').first().click();
 await page.getByRole('button',{name:'Complete final review',exact:true}).click();
 await page.getByLabel('Review notes',{exact:true}).fill('Evidence and refund status checked on eBay.');
 await page.getByLabel('I have reviewed the saved information, evidence and refund status on eBay.',{exact:true}).check();
 await page.getByRole('button',{name:'Confirm final review',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Final review completed',exact:true})).toBeVisible();
});
test('failed final-review save preserves the handoff draft and a missing deadline stays explicit',async t=>{
 const page=await open(t,390);await page.locator('.issue-card').first().click();
 await page.getByRole('button',{name:'Finish my part & send for review',exact:true}).click();
 await page.getByLabel('Handoff notes',{exact:true}).fill('Please review the clasp photos.');
 await page.getByLabel('I have saved the return information and evidence. My part is finished and ready for review.',{exact:true}).check();
 await page.evaluate(()=>window.fixtureReviewFailure=true);await page.getByRole('button',{name:'Save & send for final review',exact:true}).click();
 await expect(page.locator('.issue-form-error')).toContainText('notes are still here');await expect(page.getByLabel('Handoff notes',{exact:true})).toHaveValue('Please review the clasp photos.');
 await page.evaluate(()=>window.fixtureReviewFailure=false);await page.getByRole('button',{name:'Save & send for final review',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Awaiting final review',exact:true})).toBeVisible();
 await expect(page.locator('.issue-final-review')).toContainText('Refund deadline needs checking');
});

for(const width of [390,1366])test(`return receiving ${width}px: scan, verify, inspect with media`,async t=>{
 const page=await open(t,width);
 await page.evaluate(()=>{fixtureLookup={matches:[{case_id:'case-0',order_number:'01-12345-12345',buyer:'alex.watches',status:'open'}]};fixtureItems=[{id:'return-1',order_line_id:'line-1',item_title:'Cartier Panthère',expected_quantity:1,received_quantity:1,restocked_quantity:0,disposition:'quarantine'}];});
 await page.getByRole('button',{name:'Scan return package',exact:true}).click();
 await page.getByRole('textbox',{name:'Tracking, order number or return ID'}).fill('9400123456789012345678');await page.getByRole('button',{name:'Find package',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Find the returned package'})).not.toBeVisible();
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,0,'scanning does not save or change stock');
 await page.getByRole('button',{name:'Inspect received item',exact:true}).click();
 await page.locator('#inspection-files').setInputFiles([{name:'clasp.jpg',mimeType:'image/jpeg',buffer:Buffer.from('photo')},{name:'inspection.mp4',mimeType:'video/mp4',buffer:Buffer.from('video')}]);
 await page.getByRole('textbox',{name:'Inspection notes',exact:true}).fill('Clasp damaged; keep on hold and request repair.');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:`test-results/customer-issues/receiving-inspection-${width}.png`});
 await page.getByRole('button',{name:'Save inspection',exact:true}).click();
 await expect(page.locator('#issues-feedback')).toContainText('Saved.');
 const write=(await page.evaluate(()=>fixtureWrites))[0];assert.equal(write.name,'inspect_customer_return');assert.equal(write.args._evidence.length,2);assert.equal(write.args._disposition,'quarantine');
});
test('ambiguous package lookup requires explicit choice and unknown tracking is recoverable',async t=>{
 const page=await open(t,390);await page.evaluate(()=>fixtureLookup={matches:[{case_id:'case-0',order_number:'01-12345-12345',buyer:'alex',status:'open'},{case_id:'case-3',order_number:'02-12345-12345',buyer:'bob',status:'closed'}]});
 await page.getByRole('button',{name:'Scan return package',exact:true}).click();await page.getByRole('textbox',{name:'Tracking, order number or return ID'}).fill('TRACK123456');await page.getByRole('button',{name:'Find package',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Choose the correct return'})).toBeVisible();await expect(page.locator('.return-match')).toHaveCount(2);assert.equal((await page.evaluate(()=>fixtureWrites)).length,0);
 await page.evaluate(()=>fixtureLookup={matches:[]});await page.getByRole('button',{name:'Find package',exact:true}).click();await expect(page.getByRole('heading',{name:'No saved label matches'})).toBeVisible();await expect(page.locator('#return-package-code')).toHaveValue('TRACK123456');
});

test('return follow-up routes work or a decision to the selected employee',async t=>{
 const page=await open(t,390);await page.locator('.issue-card').first().click();await page.getByRole('button',{name:'Create a task',exact:true}).click();
 await page.getByLabel('Person responsible').selectOption('staff');await page.getByLabel('They need to').selectOption('decision');await page.getByRole('textbox',{name:'Instructions',exact:true}).fill('Review the clasp damage and advise before restocking.');await page.getByRole('button',{name:'Assign task',exact:true}).click();
 await expect(page.locator('#issues-feedback')).toContainText('Saved.');const write=(await page.evaluate(()=>fixtureWrites))[0];assert.equal(write.name,'request_customer_return_followup');assert.equal(write.args._case_id,'case-0');assert.equal(write.args._owner,'staff');assert.equal(write.args._kind,'decision');
});
async function open(t,width,integration=false){
 const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<800});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage();page.setDefaultTimeout(7000);const errors=[];page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
 await page.goto(origin+'/ebay-returns.html'+(integration?'?integration=1':''));for(const file of ['task-workflow.js','customer-issue-evidence.js','return-receiving.js','customer-issue-chats.js','customer-issues.js','tests/fixtures/customer-issues-fixture.js'])await page.addScriptTag({url:origin+'/'+file});
 await page.waitForFunction(()=>window.fixtureReady);if(integration){await page.addScriptTag({url:origin+'/ebay-order-history.js'});await page.evaluate(()=>document.dispatchEvent(new Event('DOMContentLoaded')));await page.waitForFunction(()=>window.OGCustomerIssues.ready);await expect(page.locator('.issue-card')).toHaveCount(30);}return page;
}
test('case cards appear while History checks are pending and late checks preserve a typed note',async t=>{
 const page=await open(t,390);
 await page.addScriptTag({url:origin+'/customer-issue-notes.js'});
 await page.evaluate(()=>{
  OGCaseNotes.init({db:supabase,people:[{user_id:'me',display_name:'Operator'}],userId:'me'});
  const original=supabase.rpc;
  supabase.rpc=(name,args)=>name==='customer_issue_history_preview'?new Promise(resolve=>{window.finishHistory=resolve;}):original(name,args);
  fixtureUpdateCase({buyer_username:'Fresh case visible immediately',ebay_status:'CLOSED'});
  void OGCustomerIssues.refresh({detail:false});
 });
 const row=page.locator('.issue-card-row').filter({has:page.locator('[data-case="case-0"]')});
 await expect(row).toContainText('Fresh case visible immediately');
 await expect(row.locator('[data-send-history]')).toBeDisabled();
 await expect(page.locator('#issues-archive-finalized')).toBeDisabled();
 await row.getByRole('button',{name:'+ Add note',exact:true}).click();
 await row.locator('textarea').fill('Keep this inspection draft while the other checks finish.');
 await page.evaluate(()=>finishHistory({data:{ready:0,kept:36,checks:{'case-0':{manual:{allowed:true,accept_decision:false,case_count:1,cases:[]}}}}}));
 await expect(page.locator('#issues-list')).toHaveAttribute('aria-busy','false');
 await expect(row.locator('textarea')).toHaveValue('Keep this inspection draft while the other checks finish.');
 await expect(row.locator('[data-send-history]')).toBeEnabled();
});

test('background refreshes reuse a pending list, changed filters supersede it, and stalled reads recover',async t=>{
 const page=await open(t,1366);await page.clock.install();
 await page.evaluate(()=>{
  const original=supabase.rpc;window.pendingLists=[];
  supabase.rpc=(name,args)=>{
   if(name!=='list_customer_issues')return original(name,args);
   const request={args};pendingLists.push(request);
   const promise=new Promise(resolve=>{request.resolve=resolve;});
   return {abortSignal(signal){request.signal=signal;return this;},then(resolve,reject){return promise.then(resolve,reject);}};
  };
  void OGCustomerIssues.refresh({detail:false});
 });
 await expect(page.locator('#issues-refresh')).toBeDisabled();
 await page.evaluate(()=>{for(let n=0;n<3;n++)document.dispatchEvent(new Event('visibilitychange'));});
 assert.equal(await page.evaluate(()=>pendingLists.length),1);
 assert.equal(await page.evaluate(()=>pendingLists[0].signal.aborted),false);
 await page.locator('#issues-sort').selectOption('oldest');
 assert.equal(await page.evaluate(()=>pendingLists[0].signal.aborted),true);
 await page.evaluate(()=>{
  pendingLists[0].resolve({data:{rows:[{id:'stale',buyer_username:'STALE CASE',issue_kind:'request'}],total:1}});
  pendingLists[1].resolve({data:{rows:[{id:'new',buyer_username:'CURRENT CASE',issue_kind:'request'}],total:1}});
 });
 await expect(page.locator('#issues-list')).toContainText('CURRENT CASE');await expect(page.locator('#issues-list')).not.toContainText('STALE CASE');
 await expect(page.locator('#issues-refresh')).toBeEnabled();
 await page.locator('#issues-refresh').click();await expect(page.locator('#issues-refresh')).toBeDisabled();
 await page.clock.fastForward(15001);
 await expect(page.locator('#issues-feedback')).toContainText('Loading took too long');
 await expect(page.locator('#issues-list')).toContainText('CURRENT CASE');await expect(page.locator('#issues-refresh')).toBeEnabled();
 assert.equal(await page.evaluate(()=>pendingLists.at(-1).signal.aborted),true);
 await page.locator('#issues-refresh').click();
 await page.evaluate(()=>pendingLists.at(-1).resolve({data:{rows:[{id:'recovered',buyer_username:'RECOVERED CASE',issue_kind:'request'}],total:1}}));
 await expect(page.locator('#issues-list')).toContainText('RECOVERED CASE');await expect(page.locator('#issues-refresh')).toBeEnabled();
});

for(const width of [320,390,768,1440])test(`Customer issues ${width}px: queue, detail, evidence and forms fit`,async t=>{
 const page=await open(t,width);await expect(page.locator('.issue-card')).toHaveCount(30);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page has no horizontal overflow');
 const first=page.locator('.issue-card').first();await first.click();await expect(page.locator('#issues-detail').getByRole('heading',{name:'alex.watches',exact:true})).toBeVisible();
 await expect(page.getByRole('img',{name:'Original sold item screenshot'})).toBeVisible();
 assert.ok(await page.locator('#issues-detail').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'case panel has no horizontal overflow');
 await page.screenshot({path:`test-results/customer-issues/detail-${width}.png`});
 await page.getByRole('button',{name:'Add update / hand back',exact:true}).click();await page.getByRole('textbox',{name:'Update / instructions'}).fill('Certificate checked. Please inspect the clasp.');
 await page.getByRole('button',{name:'Save update',exact:true}).click();
 assert.equal((await page.evaluate(()=>fixtureWrites))[0].args._mode,'update');
 await page.getByRole('button',{name:'Complete my part',exact:true}).click();await page.getByRole('textbox',{name:'Update / instructions'}).fill('Inspection completed. Please review.');await page.getByRole('button',{name:'Confirm',exact:true}).click();
 await expect(page.getByText('Review: Sandra',{exact:true})).toBeVisible();
 if(width<=900){await page.getByRole('button',{name:'← Cases',exact:true}).click();await expect(first).toBeVisible();}
});
test('filters and paging stay server-side; full case data loads only on selection',async t=>{
 const page=await open(t,1440);
 assert.equal((await page.evaluate(()=>fixtureCalls)).filter(c=>c.table&&c.table!=='employees').length,0);
 await page.getByRole('button',{name:'Next',exact:true}).click();await expect(page.locator('.issue-card')).toHaveCount(6);
 await page.getByRole('button',{name:'Requests 12',exact:true}).click();await expect(page.locator('.issue-card')).toHaveCount(12);
 await page.evaluate(async()=>{fixtureUpdateCase({return_stage:'delivered'});await OGCustomerIssues.refresh({detail:false});});
 await page.getByRole('button',{name:'Returns 12',exact:true}).click();await expect(page.locator('.issue-card')).toHaveCount(12);
 const stages=page.locator('#issues-return-stage');
 await expect(stages.locator('option')).toHaveText(['All return stages (12)','Return requested (0)','Awaiting buyer shipment (0)','In transit (0)','Delivered (eBay) (1)','Partially received (0)','Received · needs review (0)','Received in Invsto (0)','Shipment not reported (11)']);
 await stages.selectOption('delivered');await expect(page.locator('.issue-card')).toHaveCount(1);
 await expect(stages).toHaveValue('delivered');await expect(stages.locator('option[value="unknown"]')).toHaveText('Shipment not reported (11)');
 await page.locator('#issues-scope').selectOption('mine');await expect(stages.locator('option[value="all"]')).toHaveText('All return stages (6)');
 await page.locator('#issues-scope').selectOption('all');
 await page.getByRole('button',{name:'All open 36',exact:true}).click();await page.getByRole('searchbox',{name:'Search customer issues'}).fill('alex.watches');await expect(page.locator('.issue-card')).toHaveCount(1);
 await expect(stages.locator('option[value="all"]')).toHaveText('All return stages (1)');
 await page.locator('.issue-card').click();await page.getByRole('button',{name:'View full photo',exact:true}).click();await expect(page.locator('#issues-feedback')).toHaveText('Full evidence viewer opened');
});
for (const width of [390,1366]) test(`money returned at ${width}px can be marked, filtered and undone`,async t=>{
 const page=await open(t,width);
 await page.getByRole('button',{name:'Returns 12',exact:true}).click();
 const filter=page.getByLabel('Money returned',{exact:true});
 await expect(filter).toHaveValue('unmarked');
 await page.locator('[data-case="case-0"]').click();
 const mark=page.locator('#issues-detail').getByRole('button',{name:'Mark money returned'});
 await page.evaluate(()=>window.fixtureMoneyFailure=true);
 await mark.click();await expect(page.locator('#issues-feedback')).toContainText('Could not save');
 await expect(mark).toBeEnabled();await page.evaluate(()=>window.fixtureMoneyFailure=false);
 await mark.click();await expect(page.locator('.issue-card')).toHaveCount(11);
 await expect(page.locator('[data-case="case-0"]')).toHaveCount(0);
 await filter.selectOption('marked');await expect(page.locator('.issue-card')).toHaveCount(1);
 await expect(page.locator('.return-money-signed').first()).toContainText('Jose');
 await page.locator('[data-case="case-0"]').click();
 await expect(page.locator('#issues-detail .return-money-signed')).toContainText('Jose');
 await page.locator('#issues-detail').getByRole('button',{name:'Undo mark'}).click();
 await expect(page.locator('.issue-card')).toHaveCount(0);
 await filter.selectOption('all');await expect(page.locator('.issue-card')).toHaveCount(12);
 assert.deepEqual(await page.evaluate(()=>fixtureWrites.map(w=>w.name)),Array(3).fill('set_customer_return_money_mark'));
});

test('background case changes keep expanded details and never erase an unsaved reply',async t=>{
 const page=await open(t,1440);await page.locator('.issue-card').first().click();
 await expect(page.getByRole('heading',{name:'Complaint & conversation',exact:true})).toBeVisible();
 await page.evaluate(async()=>{fixtureUpdateCase({ebay_status:'ITEM_DELIVERED'});await OGCustomerIssues.refresh({detail:false});});
 await expect(page.getByText('Item delivered',{exact:true})).toBeVisible();
 await expect(page.getByText('Buyer says the clasp needs inspection.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Add update / hand back',exact:true}).click();await page.getByRole('textbox',{name:'Update / instructions'}).fill('Unsaved inspection note');
 await page.evaluate(async()=>{fixtureUpdateCase({ebay_status:'CLOSED'});await OGCustomerIssues.refresh({detail:false});});
 await expect(page.getByRole('textbox',{name:'Update / instructions'})).toHaveValue('Unsaved inspection note');
});


for(const width of [390,1366])test(`dispute physical return at ${width}px uses the real receiving form, links both ways and never copies the dispute ID`,async t=>{
 const page=await open(t,width,true);
 await page.evaluate(()=>fixtureUpdateCase({raw_payload:{automaticOrderMatch:{line_ids:['line-1']}}},2));
 await page.locator('[data-issue-view="dispute"]').click();
 await page.locator('[data-case="case-2"]').first().click();
 const button=label=>page.getByRole('button',{name:label,exact:true});
 await button('Create return').click();
 await expect(page.locator('#issue-physical-form')).toContainText('No inventory link');
 await expect(page.locator('#issue-physical-form')).toContainText('Cartier');
 assert.equal(await page.locator('#issues-detail').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
 await page.locator('.issue-physical').screenshot({path:`test-results/customer-issues/dispute-return-${width}.png`});
 await button('Cancel').click();
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,0);
 await button('Create return').click();
 await page.locator('#dispute-return-tracking').fill('TRACK123');
 await page.locator('#dispute-return-tracking').press('Enter');
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,0);
 await button(width<500?'Create & receive':'Create for later').click();
 await expect(page.locator('[data-issue-view="return"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.issue-physical')).toContainText('From dispute 54001232');
 await expect(page.locator('.issue-physical')).toContainText('Awaiting receipt · Tracking TRACK123');
 await expect(page.locator('.issue-physical')).toContainText('leaves the dispute unchanged');
 if(width>=500){
  await expect(page.locator('#return-intake-modal')).toBeHidden();
  await button('Receive returned items').click();
 }
 await expect(page.locator('#return-intake-modal')).toBeVisible();
 await expect(page.locator('#return-ebay-id')).toHaveValue('');
 await expect(page.locator('#return-tracking')).toHaveValue('TRACK123');
 await expect(page.locator('#return-line-list')).toContainText('Match inventory');
 await expect(page.locator('#return-line-list')).toContainText('Cartier');
 assert.equal(await page.evaluate(()=>state.returnIntakeCaseId),'case-0');
 await page.locator('#cancel-return-intake').click();
 await button('Open dispute').click();
 await expect(button('Open return')).toBeVisible();
 await expect(button('Create return')).toHaveCount(0);
 await button('Open return').click();
 await expect(button('Receive returned items')).toBeVisible();
 const writes=await page.evaluate(()=>fixtureWrites.filter(w=>/dispute|receive|return|refund/.test(w.name)));
 assert.deepEqual(writes,[{name:'create_dispute_return',args:{_case_id:'case-2',_order_id:'order-1',_line_ids:['line-1'],_tracking:'TRACK123'}}]);
});
test('dispute physical return waits for a real match, keeps failed drafts and requires a deliberate selection',async t=>{
 const page=await open(t,390);
 await page.locator('[data-case="case-2"]').first().click();
 await expect(page.locator('.issue-physical')).toContainText('Match the original order');
 await expect(page.locator('[data-create-return]')).toHaveCount(0);
 await page.locator('[data-close-case]').click();
 await page.evaluate(()=>{fixtureUpdateCase({source_lane:'case',raw_payload:{manualOrderMatch:{line_ids:['line-1']}}},2);window.fixturePhysicalFailure=true;});
 await page.locator('[data-case="case-2"]').first().click();
 await page.locator('[data-create-return]').click();
 await page.locator('#issue-physical-form input[type=checkbox]').uncheck();
 await page.locator('[data-return-later]').click();
 await expect(page.locator('.issue-form-error')).toContainText('Select at least one item');
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,0);
 await page.locator('#issue-physical-form input[type=checkbox]').check();
 await page.locator('#dispute-return-tracking').fill('bad');
 await page.locator('[data-return-later]').click();
 await expect(page.locator('.issue-form-error')).toContainText('Check the tracking number');
 await expect(page.locator('#dispute-return-tracking')).toHaveValue('bad');
 await expect(page.locator('#return-intake-modal')).toBeHidden();
});
test('dispute physical return without an inventory link requires a verified barcode after receipt',async t=>{
 const page=await open(t,390);
 await page.evaluate(()=>{
  fixtureUpdateCase({ebay_return_id:null,raw_payload:{disputeOrigin:{case_id:'case-2',reference:'D2'}}});
  fixtureItems=[{id:'watch',order_line_id:'line-1',item_title:'Watch',expected_quantity:1,received_quantity:1,restocked_quantity:0,disposition:'quarantine'}];
  const orig=supabase.from;
  supabase.from=t=>t!=='item_types'?orig(t):{select(){return this;},eq(){return this;},is(){return this;},limit(){return {data:[{barcode:'OGWATCH',id:'inventory-1',title:'Watch in stock'}]};}};
 });
 await page.locator('.issue-card').first().click();
 await page.getByRole('button',{name:'Match inventory'}).click();
 await page.locator('#dispute-inventory-barcode').fill('OGWATCH');
 await page.getByRole('button',{name:'Find item',exact:true}).click();
 await expect(page.locator('#dispute-inventory-result')).toContainText('Watch in stock');
 await page.getByRole('button',{name:'Confirm match'}).click();
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,0);
 await page.locator('#dispute-inventory-result input').check();
 await page.getByRole('button',{name:'Confirm match'}).click();
 await expect(page.locator('#issues-feedback')).toContainText('Inventory matched');
 assert.deepEqual(await page.evaluate(()=>fixtureWrites),[{name:'match_dispute_return_inventory',args:{_item_id:'watch',_inventory_id:'inventory-1',_barcode:'OGWATCH'}}]);
});
for(const width of [320,390,1366])test(`in-person return at ${width}px plans without tracking and only receives with evidence`,async t=>{
 const page=await open(t,width,true);
 await page.evaluate(()=>fixtureUpdateCase({return_tracking_number:'PREVIOUS123'}));
 await page.locator('.issue-card').first().click();
 await page.getByRole('button',{name:'Plan in-person return'}).click();
 const modal=page.locator('#return-intake-modal'),method=modal.locator('#return-method'),save=modal.locator('#confirm-return-intake');
 await expect(method).toHaveValue('expected');
 await expect(modal.locator('#return-tracking')).toBeHidden();
 await expect(modal.locator('.return-photo-panel')).toBeHidden();
 await expect(modal.locator('.return-line-fields')).toBeHidden();
 await expect(save).toHaveText('Save planned drop-off');
 assert.ok(await modal.locator('.return-intake-modal-card').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 await page.screenshot({path:`test-results/customer-issues/plan-dropoff-${width}.png`});
 if(width===390){
  await page.evaluate(()=>window.fixturePlanFailure=true);
  await save.click();await expect(modal.locator('#return-intake-status')).toContainText('Recheck');
  await expect(method).toBeEnabled();await expect(method).toHaveValue('expected');
  await page.evaluate(()=>{window.fixturePlanFailure=false;fixtureWrites.length=0;});
 }
 await save.click();await expect(modal).toBeHidden();
 await expect(page.locator('.issue-card').first()).toContainText('Awaiting in-person drop-off');
 await expect(page.locator('.issue-return-summary')).toContainText('Awaiting in-person drop-off');
 assert.deepEqual(await page.evaluate(()=>fixtureWrites.map(w=>w.name)),['plan_customer_dropoff']);
 await page.getByRole('button',{name:'Receive returned items',exact:true}).click();
 await expect(method).toHaveValue('in_person');
 await expect(modal.locator('#return-tracking')).toBeHidden();
 await expect(modal.locator('.return-photo-panel')).toBeVisible();
 await method.selectOption('mail');await expect(modal.locator('#return-tracking')).toHaveValue('PREVIOUS123');
 await method.selectOption('in_person');await save.click();await expect(modal.locator('#return-error')).toContainText('photo or video');
 await modal.locator('#return-evidence-photo').setInputFiles({name:'watch.jpg',mimeType:'image/jpeg',buffer:Buffer.from('test watch evidence')});
 await save.click();await expect(modal).toBeHidden();
 await expect(page.locator('.issue-return-summary')).toContainText('Received in person');
 const writes=await page.evaluate(()=>fixtureWrites);assert.equal(writes.length,2);
 assert.equal(writes[0].args._case_id,'case-0');assert.equal(writes[1].name,'receive_customer_return');
 assert.equal(writes[1].args._tracking,null);assert.equal(writes[1].args._items[0].return_method,'in_person');
 assert.equal(writes[1].args._evidence.length,1);
});
test('in-person dispute return saves a plan first, then opens inspection for an immediate handoff',async t=>{
 const page=await open(t,390,true);
 await page.evaluate(()=>fixtureUpdateCase({raw_payload:{automaticOrderMatch:{line_ids:['line-1']}}},2));
 await page.locator('[data-issue-view="dispute"]').click();await page.locator('[data-case="case-2"]').first().click();
 await page.getByRole('button',{name:'Create return',exact:true}).click();
 await page.locator('#dispute-return-tracking').fill('MAIL123');
 await page.locator('#dispute-return-method').selectOption('in_person');
 await expect(page.locator('#dispute-return-tracking')).toBeHidden();
 await page.getByRole('button',{name:'Create & receive',exact:true}).click();
 await expect(page.locator('#return-method')).toHaveValue('in_person');
 await expect(page.locator('#return-tracking')).toBeHidden();
 assert.deepEqual(await page.evaluate(()=>fixtureWrites),[{name:'plan_customer_dropoff',args:{_dispute_id:'case-2',_order_id:'order-1',_line_ids:['line-1']}}]);
});
test('real order-history integration boots the new workspace and opens its reusable intake',async t=>{
 const page=await open(t,390,true);await page.locator('.issue-card').first().click();
 await expect(page.locator('#issues-detail').getByRole('heading',{name:'alex.watches',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Receive returned items',exact:true}).click();
 await expect(page.locator('#return-intake-modal')).toBeVisible();
 await expect(page.locator('#return-ebay-id')).toHaveValue('54001230');
 await expect(page.locator('#return-line-list')).toContainText('Cartier');
 assert.equal(await page.evaluate(()=>state.returnIntakeCaseId),'case-0');
});


test('phone evidence downloads original files and selected messages without sending anything',async t=>{
 const page=await open(t,390);await page.locator('.issue-card').first().click();
 await page.getByText('Evidence package',{exact:true}).click();await page.getByRole('button',{name:'Prepare evidence',exact:true}).click();
 await expect(page.getByRole('button',{name:'Download evidence ZIP',exact:true})).toBeVisible();
 await page.locator('.issue-evidence-group summary').click();await page.locator('[data-evidence-message]').first().check();
 const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Download evidence ZIP',exact:true}).click();const download=await downloadPromise;
 assert.match(download.suggestedFilename(),/evidence.zip$/);await expect(page.locator('[data-evidence-status]')).toContainText('1 messages');
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,0);
 assert.ok(await page.locator('#issues-detail').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 await page.screenshot({path:'test-results/customer-issues/evidence-phone.png'});
});

for(const width of [390,1366])test(`original order evidence opens automatically at ${width}px, even without a task`,async t=>{
 const page=await open(t,width);
 await page.evaluate(()=>{
  fixtureSetTasks([]);fixtureUpdateCase({raw_payload:{automaticOrderMatch:{line_ids:['line-1']}}});
  window.fixtureEvidence={bag_photos:[{bucket:'photos',path:'bag.jpg',label:'Bag 016'}],completion_events:[{photo_attachments:[{bucket:'photos',path:'completion.jpg',label:'Completed order'}]}],packaging_photos:[{bucket:'photos',path:'packing.jpg',label:'Packed contents'},{bucket:'photos',path:'packing.mp4',label:'Packaging recording',mime_type:'video/mp4'}],certificates:[],packages:[{status:'sent',tracking_code:'TRACK123'}]};
 });
 await page.locator('.issue-card').first().click();
 await expect(page.locator('.issue-original-order')).toContainText('01-12345-12345');
 await expect(page.locator('.issue-original-order')).toContainText('1 linked item');
 await expect(page.getByRole('link',{name:'Open full order ↗'})).toHaveAttribute('href',/orderHistorySearch=01-12345-12345/);
 await expect(page.getByRole('img',{name:'Bag 016',exact:true})).toBeVisible();
 await expect(page.getByRole('img',{name:'Completed order',exact:true})).toBeVisible();
 await expect(page.getByRole('img',{name:'Packed contents',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Play packaging video',exact:true}).click();
 await expect(page.locator('#issues-feedback')).toHaveText('Full evidence viewer opened');
 await expect(page.getByRole('button',{name:'Match order items'})).toHaveCount(0);
 assert.ok(await page.locator('#issues-detail').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,0);
 await page.screenshot({path:`test-results/customer-issues/original-evidence-${width}.png`});
 await page.getByText('Evidence package',{exact:true}).click();await page.getByRole('button',{name:'Prepare evidence',exact:true}).click();
 assert.equal((await page.evaluate(()=>fixtureCalls.filter(c=>c.rpc==='customer_issue_evidence'))).length,1,'archive reuses loaded case evidence');
});

for(const width of [320,1366])test(`sync recovery at ${width}px explains the issue and retries without closing cases`,async t=>{
 const page=await open(t,width);
 await page.evaluate(()=>{window.fixtureHealth={lanes:[{lane:'payment_dispute',status:'needs_access',last_progress_at:new Date().toISOString()}],worker:{last_finished_at:new Date().toISOString()},problems:[{monitor_key:'payment_dispute',reason:'access'}],queued:3,retrying:1};});
 await page.getByRole('button',{name:'Refresh customer issues'}).click();
 await page.getByText('eBay updates need attention · view recovery steps',{exact:true}).click();
 await expect(page.getByRole('heading',{name:'Restore automatic updates'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Reconnect eBay ↗'})).toHaveAttribute('href','https://project.functions.supabase.co/ebay-oauth-callback');
 await page.getByRole('button',{name:'Retry sync',exact:true}).click();
 await expect(page.locator('#issues-feedback')).toContainText('Refresh queued');
 assert.deepEqual((await page.evaluate(()=>fixtureCalls.filter(c=>c.invoke))).map(c=>c.args.body),[{action:'refresh'}]);
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:`test-results/customer-issues/sync-recovery-${width}.png`});
 await page.evaluate(()=>{window.fixtureHealth={lanes:[{lane:'payment_dispute',status:'ok',last_progress_at:new Date().toISOString()}],worker:{last_finished_at:new Date().toISOString()},problems:[],queued:0,retrying:0};});
 await page.getByRole('button',{name:'Refresh customer issues'}).click();
 await expect(page.locator('#issues-health-summary')).toHaveText('eBay connected · background updates active');
 await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toHaveCount(0);
});

for(const width of [390,1366])test(`quick case review ${width}px: global sort, card facts and inline conversation`,async t=>{
 const page=await open(t,width);
 await expect(page.locator('.issue-card').first()).toContainText('Item value');await expect(page.locator('.issue-card').first()).toContainText('$150.00');
 await expect(page.locator('.issue-card').first()).toContainText('Order placed');await expect(page.locator('.issue-card').first()).toContainText('eBay deadline');
 await page.getByRole('combobox',{name:'Sort by',exact:true}).selectOption('value_highest');await expect(page.locator('.issue-card').first()).toContainText('buyer.35');
 await page.getByRole('button',{name:'Returns 12',exact:true}).click();await expect(page.getByRole('combobox',{name:'Sort by',exact:true})).toHaveValue('newest');await expect(page.locator('.issue-card').first()).toContainText('alex.watches');
 await page.getByRole('combobox',{name:'Sort by',exact:true}).selectOption('newest');await page.locator('.issue-card').first().click();
 await expect(page.locator('.issue-chat-message')).toHaveCount(5);await expect(page.locator('.issue-chat-message').first()).toContainText('The clasp needs checking');
 await page.getByRole('button',{name:'Show older messages (4 more)'}).click();await expect(page.locator('.issue-chat-message')).toHaveCount(9);
 assert.ok(await page.locator('#issues-detail').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
});


test('closing a case archives it without redirecting or filtering the working list on phone',async t=>{
 const page=await open(t,390);
 await page.evaluate(()=>fixtureUpdateCase({ebay_status:'CLOSED'}));
 await page.locator('.issue-card').first().click();
 await page.getByRole('button',{name:'Finish & archive',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Move to History',exact:true})).toBeVisible();
 await expect(page.getByRole('combobox',{name:'Person responsible'})).toHaveCount(0);
 await page.getByRole('button',{name:'Mark closed & move to History',exact:true}).click();
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,0,'confirmation is required');
 await page.getByRole('checkbox',{name:'Everything is resolved; no further follow-up is needed.'}).check();
 await page.getByRole('textbox',{name:'Closing note (optional)'}).fill('Already handled with buyer');
 await page.getByRole('button',{name:'Mark closed & move to History',exact:true}).click();
 await expect(page.locator('#issues-feedback')).toContainText('Case saved in History.');
 await expect(page.locator('[data-case="case-0"]')).toHaveCount(0);
 await expect(page.locator('[data-case="case-1"]')).toBeVisible();
 await expect(page.getByRole('button',{name:'Create a task',exact:true})).toHaveCount(0);
 const writes=await page.evaluate(()=>fixtureWrites);assert.equal(writes.length,1);assert.equal(writes[0].name,'close_resolved_customer_issue');assert.equal(writes[0].args._confirmed,true);
 await expect(page.locator('[data-issue-view="attention"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('searchbox',{name:'Search customer issues'})).toHaveValue('');
 await expect(page.locator('.issues-columns')).not.toHaveClass(/is-selected/);
 assert.ok(!new URL(page.url()).searchParams.has('caseId'));
});

for(const width of [390,1366])test(`single close ${width}px keeps filters, second page and the next card's position`,async t=>{
 const page=await open(t,width);
 await page.evaluate(()=>fixtureUpdateCase({ebay_status:'CLOSED'},31));
 await page.getByRole('searchbox',{name:'Search customer issues'}).fill('buyer.');
 await expect(page.locator('#issues-count')).toHaveText('35 active cases');
 await page.getByRole('button',{name:'Next',exact:true}).click();
 await expect(page.locator('[data-case="case-31"]')).toBeVisible();
 await page.locator('[data-case="case-31"]').scrollIntoViewIfNeeded();
 const top=await page.locator('[data-case="case-31"]').evaluate(e=>e.getBoundingClientRect().top);
 await page.locator('[data-case="case-31"]').click();
 await page.getByRole('button',{name:'Finish & archive',exact:true}).click();
 await page.getByRole('checkbox',{name:'Everything is resolved; no further follow-up is needed.'}).check();
 await page.getByRole('button',{name:'Mark closed & move to History',exact:true}).click();
 await expect(page.locator('#issues-feedback')).toContainText('Case saved in History.');
 await expect(page.locator('[data-case="case-31"]')).toHaveCount(0);
 await expect(page.locator('#issues-page')).toHaveText('31–34 of 34');
 await expect(page.locator('[data-issue-view="attention"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('searchbox',{name:'Search customer issues'})).toHaveValue('buyer.');
 await expect(page.getByRole('combobox',{name:'Sort by',exact:true})).toHaveValue('newest');
 await expect(page.getByRole('combobox',{name:'Responsibility'})).toHaveValue('all');
 const afterTop=await page.locator('[data-case="case-32"]').evaluate(e=>e.getBoundingClientRect().top);
 assert.ok(Math.abs(afterTop-top)<3,`next card moved ${afterTop-top}px`);
});

for(const width of [390,1366])test(`bulk close ${width}px: cross-page selection, confirmation and saved History`,async t=>{
 const page=await open(t,width);
 await page.evaluate(()=>fixtureUpdateCase({ebay_status:'CLOSED'}));
 await page.getByRole('button',{name:'Refresh customer issues'}).click();
 await page.getByRole('button',{name:'Select cases',exact:true}).click();
 await page.getByRole('button',{name:'Select eligible on this page',exact:true}).click();
 await expect(page.getByRole('button',{name:'Mark selected closed (1)',exact:true})).toBeVisible();
 await expect(page.locator('[data-select-case="case-1"]')).toBeDisabled();
 await page.getByRole('button',{name:'Next',exact:true}).click();
 await expect(page.getByRole('button',{name:'Mark selected closed (1)',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Mark selected closed (1)',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Close 1 case & move to History'})).toBeVisible();
 await expect(page.getByRole('dialog')).toContainText('1 remaining follow-up');
 await page.getByRole('button',{name:'Close 1 case',exact:true}).click();
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,0);
 await page.getByRole('checkbox',{name:'These cases are resolved; no further follow-up is needed.'}).check();
 await page.getByRole('button',{name:'Close 1 case',exact:true}).click();
 await expect(page.getByRole('dialog')).toContainText('1 case saved in History.');
 assert.equal((await page.evaluate(()=>fixtureWrites)).length,1);
 assert.ok(await page.getByRole('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 await page.getByRole('dialog').getByRole('button',{name:'View History',exact:true}).click();
 await expect(page.locator('[data-issue-view="history"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#issues-bulk-toolbar')).toBeHidden();
 await expect(page.locator('.issue-card')).toHaveCount(1);
});
