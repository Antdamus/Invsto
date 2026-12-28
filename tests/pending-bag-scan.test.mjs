import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test, before, after} from 'node:test';
import {chromium, webkit, expect} from '@playwright/test';

const root = new URL('../', import.meta.url);
let server, browser, browserServer, origin;
before(async () => {
  server = createServer(async (req, res) => {
    const name = new URL(req.url,'http://localhost').pathname.slice(1);
    if (!/^[\w./-]+$/.test(name) || name.includes('..')) return res.writeHead(404).end();
    try {
      let content = await readFile(new URL(name,root));
      if (name.endsWith('.html')) content = content.toString().replace(/<script\b[\s\S]*?<\/script>/gi,'');
      res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html');
      res.end(content);
    } catch {res.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve)); origin=`http://127.0.0.1:${server.address().port}`;
  const engine = process.env.INVSTO_ITEM_BROWSER==='webkit'?webkit:chromium;
  browserServer = await engine.launchServer(); browser = await engine.connect(browserServer.wsEndpoint());
  await mkdir(new URL('../test-results', import.meta.url),{recursive:true});
});
after(async () => {
  const timer=setTimeout(()=>browserServer?.kill().catch(()=>{}),5000);
  try {await browser?.close();await browserServer?.close();} finally {clearTimeout(timer);}
  await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
});

async function open(t,width=390) {
  const context=await browser.newContext({viewport:{width,height:844},hasTouch:width<800});t.after(()=>context.close());
  await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage();page.setDefaultTimeout(7000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
  await page.goto(origin+'/pending-orders.html');
  for (const file of ['pending-orders.js','pending-bag-scan.js']) await page.addScriptTag({url:origin+'/'+file});
  await page.evaluate(()=>{
    state.user={id:'worker',email:'worker@example.test'};state.employee={role:'employee',active:true};isAdminUser=()=>false;
    state.stores=[{id:'main',name:'Main Store'}];state.checkoutStoreId='';
    state.orders=Array.from({length:9},(_,i)=>normalizeLine({id:'line-'+i,order_id:'order-'+i,item_number:'listing-'+i,
      item_title:`#00${i<2?5:i} - ${i%2?'Silver bracelet':'Gold chain'}`,quantity:1,fulfilled_quantity:0,line_status:'pending',sold_for:100,total_price:100,
      order:{id:'order-'+i,order_number:`12-34567-8900${i}`,buyer_username:'buyer_'+i,buyer_name:'Customer '+i,status:'pending',sale_date:'2026-10-06T12:00:00Z',ship_by_date:'2026-10-09T12:00:00Z'}}));
    state.orders.forEach(line=>{state.queueVideoReceiptLoadedOrderIds.add(line.order_id);state.sharedOrderNoteHistory.set(line.order_id,{data:{tasks:[],events:[]},promise:Promise.resolve({tasks:[],events:[]})});});
    window.calls=[];window.scanDelay=0;window.photoFailure=false;window.saveFailure=false;
    window.scannedInventory=null;window.bagPhotos=[];window.bagPhotoFailure=false;window.bagPhotoDelay=0;window.bagAmbiguous=false;
    window.supabase={rpc:async(name,args)=>{
      calls.push({name,args});
      if(name==='find_pending_order_bag'){
        const code=args._scan;
        if(code==='LIVE-SLOW') await new Promise(r=>setTimeout(r,scanDelay));
        if(code==='ERROR')return {error:{message:'Connection interrupted. Try again.'}};
        if(code==='CLOSED')return {data:{matches:[],linked_closed:true}};
        const indices=code==='005'?[0,1]:code==='LIVE-B'?[7]:code==='LIVE-C'?[6]:code==='MISSING'?[]:[8];
        return {data:{matches:indices.map(i=>({line:structuredClone(state.orders[i])}))}};
      }
      if(name==='set_pending_order_item_missing'){
        if(saveFailure)return {error:{message:'Save failed'}};
        return {data:{order_line_id:args._order_line_id,is_missing:args._is_missing,updated_at:new Date().toISOString(),updated_by_email:'worker@example.test'}};
      }
      if(name==='get_pending_scanned_inventory')return {data:{bag:structuredClone(scannedInventory),ambiguous:false}};
      if(name==='connect_existing_inventory_bag'){scannedInventory.order_line_id=args._order_line_id;return {data:structuredClone(scannedInventory)};}
      if(name==='get_pending_bag_photo_review'){
        const photos=structuredClone(bagPhotos);
        if(bagPhotoDelay)await new Promise(r=>setTimeout(r,bagPhotoDelay));
        if(bagPhotoFailure)return {error:{message:'Photos unavailable'}};
        return {data:{bag:photos.length?{id:'bag-1',lot_code:args._scan}:null,photos,ambiguous:bagAmbiguous}};
      }
      if(name==='confirm_pending_bag_photos'){
        if(saveFailure)return {error:{message:'Order changed. Scan again.'}};
        bagPhotos.forEach(photo=>{photo.attached=true;});
        return {data:{item_search:{is_missing:false},task:{id:'photo-task',order_id:'order-8',order_line_ids:['line-8'],metadata:{source:'pending_order_line_note'}},
          event:{id:'photo-event',task_id:'photo-task',order_id:'order-8',notes:'Bag verified.',photo_attachments:bagPhotos.map(photo=>({bucket:'photos',path:photo.photo_path,label:'Live photo',metadata:{source:'live_bag_video_receipt'}}))}}};
      }
      throw Error('Unexpected database operation: '+name);
    }};
    const scannerRpc = supabase.rpc;
    supabase.rpc = (name, args) => name === 'list_pending_customer_task_notes'
      ? {range: async () => ({data: []})} : scannerRpc(name, args);
    watchQueueCompletionPhotos=watchQueueShippingLabels=scheduleQueueVideoReceiptEvidenceHydration=()=>{};
    loadSelectedOrderTasks=hydrateSelectedOrderDetails=hydrateQueueVideoReceiptEvidenceThumbnails=async()=>{};
    ensureQueueVideoReceiptTasksLoaded=async()=>{if(photoFailure)throw Error('Photos offline');};
    const photo='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="200"><rect width="240" height="200" fill="#eee8dc"/><ellipse cx="120" cy="95" rx="60" ry="65" fill="none" stroke="#b59140" stroke-width="9"/><text x="120" y="186" text-anchor="middle" font-size="12">Test item screenshot</text></svg>');
    supabase.storage={from:()=>({createSignedUrl:async()=>({data:{signedUrl:photo}})})};
    getVideoReceiptEvidencePhotosForLine=line=>line.id==='line-0'?[{previewUrl:photo,thumbnailUrl:photo}]:[];
    ensureEvidencePhotoPreviewUrls=async photo=>photo;
    setupListeners();renderCheckoutStoreSelect();applyOrderFilters();
  });
  for(const file of ['pending-orders-mobile.js','barcode-scanner.js'])await page.addScriptTag({url:origin+'/'+file});
  await expect(page.locator('.buyer-order-card')).toHaveCount(9);
  return page;
}
async function scan(page,code) {await page.locator('#pending-bag-scan').fill(code);await page.locator('#pending-bag-scan').press('Enter');}

async function enableHeaderNotifications(page) {
  await page.evaluate(() => {
    window.noticeRows=[{id:'notice-1',recipient_user_id:'worker',task_id:'00000000-0000-4000-8000-000000000001',
      title:'Reply: The certificate is ready',body:'Please include it with the bag before packing.',created_at:new Date().toISOString(),read_at:null,source:'order',notification_type:'task_progress_update'}];
    supabase.auth={getSession:async()=>({data:{session:{user:{id:'worker'}}}}),onAuthStateChange:fn=>{window.noticeAuth=fn;}};
    const scannerRpc = supabase.rpc;
    supabase.rpc = (name, args) => name === 'notification_inbox'
      ? Promise.resolve({data: {unread: structuredClone(noticeRows), entries: structuredClone(noticeRows), unread_count: noticeRows.length, total: noticeRows.length, counts: {all: noticeRows.length, tasks: noticeRows.length}}})
      : scannerRpc(name, args);
    supabase.from=table=>{
      if(table!=='task_notifications')throw Error('Unexpected table');
      const q={select(){return q;},eq(){return q;},is(){return q;},order(){return q;},range(){return q;},limit(){return q;},
        then(resolve){return Promise.resolve(resolve({data:structuredClone(noticeRows),count:noticeRows.length}));}};
      return q;
    };
  });
  await page.addScriptTag({url:origin+'/task-notifications.js'});
  await page.evaluate(()=>OGTaskNotifications.ready);
}

for(const width of [320,390,820,1366]) test(`${width}px: header actions stay reachable, notifications do not overlap them, and scan next focuses the scanner`,async t=>{
  const page=await open(t,width);
  await page.evaluate(()=>{state.orders[8].item_search={is_missing:false,updated_by:state.user.id,updated_at:new Date().toISOString()};repaintLatestFoundButton();});
  await enableHeaderNotifications(page);
  const actions=page.getByRole('navigation',{name:'Quick order actions'}),scanNext=page.getByRole('button',{name:'Scan next bag',exact:true});
  const latest=page.getByRole('button',{name:'Jump to latest found',exact:true}),updates=page.getByRole('button',{name:'Updates, 1 unread',exact:true});
  await page.evaluate(()=>window.scrollTo(0,1800));
  const boxes=await Promise.all([scanNext,latest,updates].map(el=>el.boundingBox()));
  for(const box of boxes)assert.ok(box&&box.y>=0&&box.y+box.height<200&&box.x>=0&&box.x+box.width<=width+1,JSON.stringify(box));
  for(let i=1;i<boxes.length;i++)assert.ok(boxes[i].x>=boxes[i-1].x+boxes[i-1].width,'actions have separate touch targets');
  const alert=page.getByRole('region',{name:'New updates'});
  assert.ok((await alert.boundingBox()).y>=(await actions.boundingBox()).y+(await actions.boundingBox()).height);
  await page.getByRole('button',{name:'Minimize update alert'}).click();
  await updates.click();await expect(page.getByRole('region',{name:'Updates inbox'})).toBeVisible();
  await expect(updates).toBeVisible();
  const inbox=await page.getByRole('region',{name:'Updates inbox'}).boundingBox();
  assert.ok(inbox.x>=0&&inbox.x+inbox.width<=width+1&&inbox.y>=boxes[2].y+boxes[2].height&&inbox.y+inbox.height<=844);
  await page.getByRole('button',{name:'Close updates'}).click();await expect(updates).toBeFocused();
  assert.equal(await page.evaluate(()=>OGTaskNotifications.snapshot().unreadCount),1,'closing does not mark it read');
  await scanNext.click();await expect(page.locator('#pending-bag-scan')).toBeFocused();
  const input=await page.locator('#pending-bag-scan').boundingBox(),bar=await actions.boundingBox();
  assert.ok(input.y>=bar.y+bar.height&&input.y+input.height<844,'scanner is visible below the header');
  await latest.click();await expect(page.locator('[data-line-id="line-8"]').first()).toBeFocused();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.name==='set_pending_order_item_missing'||c.name==='confirm_pending_bag_photos')),[]);
  if(width===390||width===1366)await page.screenshot({path:`test-results/pending-header-actions-${width}.png`});
  await page.evaluate(()=>noticeAuth('SIGNED_OUT',null));await expect(page.locator('#task-updates-slot button')).toHaveCount(0);
});

test('Scan next bag preserves a staged checkout and advances queued scans in their existing order',async t=>{
  const page=await open(t,390);
  await page.evaluate(()=>{
    state.checkoutStoreId='main';renderCheckoutStoreSelect();state.stagedFulfillments.set('line-0',{lineId:'line-0',quantity:1});
    document.getElementById('fulfillment-workflow').classList.remove('hidden');
    document.body.classList.add('pending-order-detail-open','pending-mobile-sheet-open');
  });
  await page.getByRole('button',{name:'Scan next bag',exact:true}).click();
  await expect(page.locator('#fulfillment-workflow')).toBeHidden();await expect(page.locator('#pending-bag-scan')).toBeFocused();
  assert.equal(await page.evaluate(()=>state.stagedFulfillments.size),1);
  await page.evaluate(()=>{scanDelay=250;void PendingBagScan.enqueue('LIVE-SLOW');void PendingBagScan.enqueue('LIVE-B');});
  await expect(page.locator('#bag-scan-current')).toContainText('LIVE-SLOW');
  await expect(page.getByRole('button',{name:'Scan next bag',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Scan next bag',exact:true}).click();
  await expect(page.locator('#bag-scan-current')).toContainText('LIVE-B');
  assert.equal(await page.evaluate(()=>state.stagedFulfillments.size),1);
  assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.name==='find_pending_order_bag').map(c=>c.args._scan)),['LIVE-SLOW','LIVE-B']);
  assert.ok((await page.evaluate(()=>calls)).every(c=>!['set_pending_order_item_missing','confirm_pending_bag_photos'].includes(c.name)));
});

for (const width of [390, 1280]) test(`${width}px: task link expands its order and notes without opening packing`, async t => {
  const page = await open(t, width);
  const result = await page.evaluate(async () => {
    state.launchOrderTaskId = 'task-8';
    state.checkoutStoreId = 'main';
    state.stagedFulfillments.set('line-1', {lineId: 'line-1', quantity: 1});
    state.orderDueFilter = 'overdue';
    document.getElementById('order-search').value = 'no match';
    document.getElementById('order-created-date-filter').value = '2020-01-01';
    setBuyerGroupExpanded('buyer_8', false, {render: false});
    const task = {id: 'task-8', order_id: 'order-8', order_line_ids: ['line-8'], ebay_orders: {order_number: '12-34567-89008'}};
    supabase.from = table => {
      if (table !== 'ebay_order_tasks') throw Error('Unexpected read: ' + table);
      const query = {select: () => query, eq: () => query, maybeSingle: async () => ({data: task})}; return query;
    };
    const data = {tasks: [{id: 'note-8', order_id: 'order-8', order_line_ids: ['line-8'], metadata: {source: 'pending_order_line_note'}}],
      events: [{id: 'event-8', task_id: 'note-8', order_id: 'order-8', notes: 'Keep the original certificate with this item.', signed_by_email: 'sam@example.test', created_at: '2026-10-07T15:00:00Z', payload: {order_line_id: 'line-8'}}]};
    state.sharedOrderNoteHistory.set('order-8', {data, promise: Promise.resolve(data)});
    return await openRequestedOrderTask();
  });
  assert.equal(result, true);
  const card = page.locator('[data-buyer-key="buyer_8"]');
  await expect(card.locator('[data-line-id="line-8"]')).toBeVisible();
  await expect(card.locator('.buyer-card-note-details')).toBeVisible();
  await expect(card.locator('.buyer-card-note-details')).toContainText('Keep the original certificate');
  await expect(page.locator('#fulfillment-workflow')).toBeHidden();
  await expect(page.locator('#phone-packing-tools-modal')).toBeHidden();
  await expect(page.locator('.modal:not(.hidden), dialog[open]')).toHaveCount(0);
  assert.equal(await page.evaluate(() => state.stagedFulfillments.size), 1);
  assert.deepEqual(await page.evaluate(() => calls), []);
  const box = await card.boundingBox(); assert.ok(box.y >= 0 && box.y < 300);
  if (width === 390) await page.screenshot({path: 'test-results/task-order-link-phone.png'});
});

test('task link loads a missing pending order and never opens a closed order for packing', async t => {
  const page = await open(t);
  const result = await page.evaluate(async () => {
    const wanted = state.orders[8]; state.orders = state.orders.slice(0, 8); state.launchOrderTaskId = 'task-8';
    supabase.from = () => {
      const query = {select: () => query, eq: () => query, maybeSingle: async () => ({data: {id: 'task-8', order_id: 'order-8', order_line_ids: ['line-8'], ebay_orders: {order_number: '12-34567-89008'}}})}; return query;
    };
    const lookups = [];
    ensureExtensionOrderLinesLoaded = async options => {lookups.push(options.orderNumbers); if (lookups.length === 1) state.orders.push(wanted);};
    const opened = await openRequestedOrderTask();
    wanted.line_status = 'fulfilled'; wanted.fulfilled_quantity = 1;
    const closed = await openRequestedOrderTask();
    return {opened, closed, lookups};
  });
  assert.equal(result.opened, true); assert.equal(result.closed, false);
  assert.deepEqual(result.lookups, [['12-34567-89008'], ['12-34567-89008']]);
  await expect(page.locator('#fulfillment-workflow')).toBeHidden();
});

for(const width of [320,390,1280])test(`${width}px: scan opens the exact line, clears filters and preserves packing`,async t=>{
  const page=await open(t,width);
  await page.evaluate(()=>{
    state.stagedFulfillments.set('line-1',{lineId:'line-1',quantity:1});state.activeBuyerKey='buyer_1';state.selectedLine=state.orders[1];
    state.orderDueFilter='overdue';document.getElementById('order-search').value='nobody';document.getElementById('order-created-date-filter').value='2020-01-01';applyOrderFilters();
  });
  await scan(page,'live-a');
  const target=page.locator('[data-line-id="line-8"]');
  await expect(target).toHaveClass(/is-bag-scan-target/);
  assert.equal(await page.evaluate(()=>state.stagedFulfillments.size),1);
  assert.equal(await page.evaluate(()=>state.selectedLine.id),'line-1');
  await expect(page.locator('#fulfillment-workflow')).toBeHidden();
  await expect(page.locator('#phone-packing-tools-modal')).toBeHidden();
  await expect(page.locator('#bag-scan-found')).toBeEnabled();
  const box=await target.boundingBox();assert.ok(box.y<844&&box.y+box.height>70);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await page.evaluate(()=>calls.filter(c=>!['find_pending_order_bag','get_pending_bag_photo_review','get_pending_scanned_inventory'].includes(c.name)).length),0);
  if(width===390)await page.screenshot({path:'test-results/bag-scan-phone-found.png'});
  await page.locator('#bag-scan-found').click();
  await expect(page.locator('#bag-scan-found')).toHaveText('✓ Item found');
  assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.name==='set_pending_order_item_missing').map(c=>c.args)),[{_order_line_id:'line-8',_is_missing:false}]);
});

test('scanning a bag shows the staff member on that batch until Next bag',async t=>{
  const page=await open(t);
  await page.addScriptTag({url:origin+'/pending-batch-activity.js'});
  await page.evaluate(()=>{
    window.batchCalls=[];
    const rpc=supabase.rpc;
    supabase.rpc=(name,args)=>{
      if(name!=='sync_pending_batch_activity')return rpc(name,args);
      batchCalls.push(args);
      return {data:args._line_id?[{buyer_key:'buyer_8',staff_id:state.user.id,staff_name:'Alex',seconds_left:75}]:[]};
    };
    OGPendingBatches.start();
  });
  await scan(page,'LIVE-A');
  const badge=page.locator('[data-buyer-key="buyer_8"] [data-batch-activity]');
  await expect(badge).toContainText('You');
  await page.locator('#pending-scan-next').click();
  await expect(badge).toBeHidden();
  assert.deepEqual(await page.evaluate(()=>batchCalls.filter(c=>c._tab_id).map(c=>c._line_id)),['line-8',null]);
});

test('multiple matches show screenshots and identifying details; selection only navigates',async t=>{
  const page=await open(t);
  await scan(page,'005');
  await expect(page.locator('#bag-scan-choice')).toBeVisible();
  await expect(page.locator('.bag-scan-choice-card')).toHaveCount(2);
  await expect(page.locator('[data-bag-photo="0"] img')).toBeVisible();
  await expect(page.locator('[data-bag-photo="1"]')).toHaveText('No screenshot saved');
  await expect(page.locator('#bag-scan-choices')).toContainText('buyer_0');
  await expect(page.locator('#bag-scan-choices')).toContainText('12-34567-89001');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:'test-results/bag-scan-phone-choices.png'});
  await page.locator('[data-bag-choice="1"]').click();
  await expect(page.locator('#bag-scan-choice')).toBeHidden();
  await expect(page.locator('[data-line-id="line-1"]')).toHaveClass(/is-bag-scan-target/);
  assert.equal(await page.evaluate(()=>calls.filter(c=>c.name==='find_pending_order_bag').length),1);
});

test('fast scans are queued in arrival order, with explicit found or next to advance',async t=>{
  const page=await open(t);
  await page.evaluate(()=>{scanDelay=200;void PendingBagScan.enqueue('LIVE-SLOW');void PendingBagScan.enqueue('LIVE-SLOW');void PendingBagScan.enqueue('LIVE-B');void PendingBagScan.enqueue('LIVE-C');});
  await expect(page.locator('#bag-scan-current')).toContainText('buyer_8');
  await expect(page.locator('#bag-scan-next')).toHaveText('Next bag (2) →');
  assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.name==='find_pending_order_bag').map(c=>c.args._scan)),['LIVE-SLOW']);
  await page.locator('#bag-scan-next').click();
  await expect(page.locator('#bag-scan-current')).toContainText('buyer_7');
  await page.locator('#bag-scan-found').click();
  await expect(page.locator('#bag-scan-current')).toContainText('buyer_6');
  assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.name==='find_pending_order_bag').map(c=>c.args._scan)),['LIVE-SLOW','LIVE-B','LIVE-C']);
  await page.locator('#bag-scan-recent').selectOption('0');
  await expect(page.locator('#bag-scan-current')).toContainText('buyer_8');
});

test('errors, closed items, cancel and stale responses cannot leave an old item actionable',async t=>{
  const page=await open(t);
  await scan(page,'LIVE-A');await expect(page.locator('#bag-scan-found')).toBeEnabled();
  for(const code of ['ERROR','CLOSED','MISSING']){
    await scan(page,code);await expect(page.locator('#bag-scan-found')).toBeDisabled();
    await expect(page.locator('#bag-scan-dock-status')).toHaveClass(/is-error/);
  }
  await scan(page,'005');await expect(page.locator('#bag-scan-choice')).toBeVisible();
  await page.locator('#bag-scan-choice-cancel').press('Escape');await expect(page.locator('#bag-scan-choice')).toBeHidden();
  await expect(page.locator('#bag-scan-found')).toBeDisabled();
  await page.evaluate(()=>{scanDelay=250;void PendingBagScan.enqueue('LIVE-SLOW');PendingBagScan.reset();});
  await page.waitForTimeout(350);
  await expect(page.locator('#bag-scan-dock')).toBeHidden();
  await expect(page.locator('.is-bag-scan-target')).toHaveCount(0);
  assert.equal(await page.evaluate(()=>calls.filter(c=>c.name==='set_pending_order_item_missing').length),0);
});

test('photo failure keeps selection usable; failed found save stays retryable and does not advance',async t=>{
  const page=await open(t,1280);
  await page.evaluate(()=>{photoFailure=true;saveFailure=true;});
  await scan(page,'005');
  await expect(page.locator('[data-bag-photo="0"]')).toHaveText('Could not load screenshots');
  await page.locator('[data-bag-choice="0"]').click();
  await page.locator('#bag-scan-found').click();
  await expect(page.locator('#bag-scan-dock-status')).toContainText('Could not mark');
  await expect(page.locator('#bag-scan-found')).toBeEnabled();
  assert.equal(await page.evaluate(()=>state.orders[0].line_status),'pending');
});

test('camera-style input and global bag lookup use the same flow; URLs are parsed without navigating',async t=>{
  const page=await open(t);
  await page.locator('#pending-bag-scan').fill('https://example.test/bag-lookup.html?bag=LIVE-A');
  await expect(page.locator('#bag-scan-current')).toContainText('buyer_8');
  assert.equal(await page.evaluate(()=>calls.filter(c=>c.name==='find_pending_order_bag').length),1);
  await page.locator('#phone-orders-tools').click();
  await page.locator('#global-live-lot-scan').fill('LIVE-B');
  await page.locator('#global-live-lot-scan').press('Enter');
  await expect(page.locator('#bag-scan-current')).toContainText('buyer_7');
  await expect(page.locator('#phone-packing-tools-modal')).toBeHidden();
});

test('hardware scans continue from the focused order row without another tap',async t=>{
  const page=await open(t,1280);
  await scan(page,'LIVE-A');
  await expect(page.locator('[data-line-id="line-8"]')).toBeFocused();
  await page.keyboard.type('LIVE-B');await page.keyboard.press('Enter');
  await expect(page.locator('#bag-scan-current')).toContainText('buyer_7');
  assert.equal(await page.evaluate(()=>calls.filter(c=>c.name==='find_pending_order_bag').length),2);
});

for(const width of [320,390,1280])test(`${width}px: bag photos are reviewed inline, attached once, and marked found without closing or packing`,async t=>{
  const page=await open(t,width);
  await page.evaluate(()=>{bagPhotos=[1,2].map(i=>({id:'photo-'+i,photo_path:'live-bags/bag-1/'+i+'.jpg',captured_at:'2026-10-07T16:00:00Z',attached:false}));});
  await scan(page,'LIVE-A');
  await expect(page.locator('[data-bag-review] img')).toHaveCount(2);
  await expect(page.locator('#bag-scan-found')).toBeEnabled();
  await expect(page.locator('#bag-scan-found')).toHaveText('Confirm & attach');
  assert.equal(await page.evaluate(()=>calls.some(c=>c.name==='confirm_pending_bag_photos')),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await expect(page.locator('#fulfillment-workflow')).toBeHidden();
  if(width===390)await page.screenshot({path:'test-results/bag-photo-review-phone.png'});
  const beforeRefresh=await page.locator('[data-bag-review]').boundingBox();
  await page.evaluate(async()=>{renderOrders();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
  await expect(page.locator('#bag-scan-found')).toBeEnabled();
  const afterRefresh=await page.locator('[data-bag-review]').boundingBox();
  assert.ok(Math.abs(beforeRefresh.y-afterRefresh.y)<3,`Background refresh preserves the visible scanned order (${beforeRefresh.y} → ${afterRefresh.y})`);
  await page.locator('#bag-scan-found').click();
  await expect(page.locator('#bag-scan-found')).toHaveText('✓ Item found');
  await expect(page.locator('[data-bag-review]')).toContainText('already attached');
  assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.name==='confirm_pending_bag_photos').map(c=>c.args)),
    [{_scan:'LIVE-A',_lot_id:'bag-1',_order_line_id:'line-8',_photo_ids:['photo-1','photo-2']}]);
  const result=await page.evaluate(()=>({status:state.orders[8].line_status,photos:state.queueVideoReceiptTaskEvents.get('photo-task')[0].photo_attachments.length,found:state.orders[8].item_search.is_missing,notes:state.orders[8].line_note_count}));
  assert.deepEqual(result,{status:'pending',photos:2,found:false,notes:1});
  await scan(page,'LIVE-A');
  await expect(page.locator('#bag-scan-found')).toBeDisabled();
  assert.equal(await page.evaluate(()=>calls.filter(c=>c.name==='confirm_pending_bag_photos').length),1);
});

test('bags without photos stay uncluttered; failed or ambiguous photo checks cannot confirm; retries and stale scans stay safe',async t=>{
  const page=await open(t);
  await scan(page,'LIVE-A');await expect(page.locator('#bag-scan-found')).toBeEnabled();
  await expect(page.locator('[data-bag-review]')).toHaveCount(0);
  await page.evaluate(()=>{bagPhotoFailure=true;});
  await scan(page,'LIVE-B');await expect(page.getByRole('button',{name:'Retry'})).toBeVisible();
  await expect(page.locator('#bag-scan-found')).toBeDisabled();
  await page.evaluate(()=>{bagPhotoFailure=false;});
  await page.getByRole('button',{name:'Retry'}).click();await expect(page.locator('#bag-scan-found')).toBeEnabled();
  await page.evaluate(()=>{bagAmbiguous=true;});
  await scan(page,'LIVE-C');await expect(page.locator('[data-bag-review]')).toContainText('unique LIVE code');
  await expect(page.locator('#bag-scan-found')).toBeDisabled();
  await page.evaluate(()=>{bagAmbiguous=false;bagPhotoDelay=300;bagPhotos=[{id:'old',photo_path:'old.jpg'}];void PendingBagScan.enqueue('LIVE-A');});
  await expect(page.locator('[data-bag-review]')).toContainText('Checking');
  await page.evaluate(()=>{bagPhotoDelay=0;bagPhotos=[];void PendingBagScan.enqueue('LIVE-B');});
  await expect(page.locator('#bag-scan-current')).toContainText('buyer_7');
  await expect(page.locator('#bag-scan-found')).toBeEnabled();await page.waitForTimeout(400);
  await expect(page.locator('[data-bag-review]')).toHaveCount(0);
});

test('failed confirmation preserves photos and can retry; already-found items can still attach missing bag photos',async t=>{
  const page=await open(t);
  await page.evaluate(()=>{state.orders[8].item_search={is_missing:false};saveFailure=true;bagPhotos=[{id:'new',photo_path:'new.jpg',captured_at:'2026-10-07T16:00:00Z',attached:false}];});
  await scan(page,'LIVE-A');await expect(page.locator('#bag-scan-found')).toBeEnabled();
  await page.locator('#bag-scan-found').click();await expect(page.locator('#bag-scan-dock-status')).toContainText('Order changed');
  await expect(page.locator('#bag-scan-found')).toBeEnabled();
  assert.equal(await page.evaluate(()=>state.queueVideoReceiptTasks.length),0);
  await page.evaluate(()=>{saveFailure=false;});await page.locator('#bag-scan-found').click();
  await expect(page.locator('#bag-scan-found')).toHaveText('✓ Item found');
});

for (const width of [390,1366]) test(`${width}px: confirming scanned bag shares existing inventory only after checking the order`,async t=>{
 const page=await open(t,width);
 await page.evaluate(()=>{window.scannedInventory={lot_id:'bag-1',bag_number:'018',revision:'r1',items:[{status:'reserved',quantity:2,item:{title:'Gold chain'}}]};});
 await scan(page,'LIVE-A');
 await expect(page.locator('#bag-scan-found')).toHaveText('Confirm bag & item found');
 await expect(page.locator('[data-bag-review]')).toContainText('Gold chain × 2');
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.name==='connect_existing_inventory_bag').length),0);
 await page.locator('#bag-scan-found').click();
 await expect(page.locator('#bag-scan-found')).toHaveText('✓ Item found');
 assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.name==='connect_existing_inventory_bag').map(c=>c.args)),[{_lot_id:'bag-1',_order_line_id:'line-8',_expected_revision:'r1'}]);
 assert.equal(await page.evaluate(()=>calls.filter(c=>/reserve|complete|fulfill/.test(c.name)).length),0);
});
