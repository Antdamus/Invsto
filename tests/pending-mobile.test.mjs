import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test, before, after} from 'node:test';
import {chromium, webkit, expect} from '@playwright/test';

const root = new URL('../', import.meta.url);
let server, browser, browserServer, origin;
before(async () => {
  server = createServer(async (req, res) => {
    const name = new URL(req.url, 'http://localhost').pathname.slice(1);
    if (!/^[\w./-]+$/.test(name) || name.includes('..')) return res.writeHead(404).end();
    try {
      let content = await readFile(new URL(name, root));
      if (name.endsWith('.html')) content = content.toString().replace(/<script\b[\s\S]*?<\/script>/gi, '');
      res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html');
      res.end(content);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  const engine = process.env.INVSTO_ITEM_BROWSER === 'webkit' ? webkit : chromium;
  browserServer = await engine.launchServer();
  browser = await engine.connect(browserServer.wsEndpoint());
  await mkdir(new URL('../test-results', import.meta.url), {recursive: true});
});
after(async () => {
  // Use the bag scanner suite's bounded teardown for WebKit on Windows.
  const timer = setTimeout(() => browserServer?.kill().catch(() => {}), 5000);
  try {
    await browser?.close();
    await browserServer?.close();
  } finally {
    clearTimeout(timer);
    await new Promise(resolve => {server.close(resolve);server.closeAllConnections();});
  }
});

async function open(t, {width = 390, admin = false} = {}) {
  const context = await browser.newContext({viewport: {width, height: 844}, hasTouch: true});
  t.after(() => context.close());
  // WebKit also intercepts local blob: previews from the phone photo inputs.
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage(); page.setDefaultTimeout(7000);
  const errors = []; page.on('pageerror', e => errors.push(e.message)); t.after(() => assert.deepEqual(errors, []));
  await page.goto(origin + '/pending-orders.html');
  await page.addScriptTag({url: origin + '/live-sales-report-finances.js'});
  await page.addScriptTag({url: origin + '/pending-payment-report.js'});
  await page.addScriptTag({url: origin + '/pending-payment.js'});
  await page.addScriptTag({url: origin + '/pending-orders.js'});
  await page.evaluate(admin => {
    state.user = {id: 'worker', email: 'worker@example.test'};
    state.employee = {role: admin ? 'admin' : 'employee', active: true};
    isAdminUser = () => admin;
    state.stores = [{id: 'main', name: 'Main Store'}]; state.checkoutStoreId = 'main';
    window.databaseWrites = [];
    window.supabase = {rpc: (name, args) => {if (name === 'payment_reviews' || name === 'pending_receipt_shows') return {data:[]}; if (name === 'list_pending_customer_task_notes') return {range: async () => ({data: []})}; databaseWrites.push({name, args}); throw Error('Unexpected write');}};
    const note = 'Missing the silver bracelet.\nThe gold chain is ready in tray 4. Check the clasp before packing.';
    state.orders = Array.from({length: 8}, (_, i) => ({
      id: `line-${i}`, order_id: `order-${i}`, item_title: i === 0 ? 'Sterling silver bracelet with a heart charm' : 'Gold chain, 18 inch',
      item_number: `12345678901${i}`, line_status: 'pending', quantity: 1, fulfilled_quantity: 0,
      video_receipt_photo_count: i === 1 ? 0 : 1, total_price: 89, sold_for: 89, shipping_and_handling: 0,
      order: {id: `order-${i}`, order_number: `11-22222-3333${i}`, buyer_username: i < 2 ? 'jewelrylover_28' : `buyer_${i}`,
        buyer_name: i < 2 ? 'Olivia Bennett' : `Customer ${i}`, sale_date: i < 2 ? '2026-09-30T12:00:00Z' : '2026-10-01T12:00:00Z', ship_by_date: '2026-10-02T12:00:00Z'}
    }));
    state.orders = state.orders.map(normalizeLine);
    state.orders.forEach((line, i) => {
      const tasks = [{id: `task-${i}`, order_id: line.order_id, order_line_ids: [line.id], status: 'resolved', metadata: {source: 'pending_order_line_note'}}];
      const events = i === 0 ? [{id: `event-${i}`, task_id: `task-${i}`, order_id: line.order_id,
        notes: note, signed_by_email: 'sandra@example.test', created_at: '2026-10-05T14:00:00Z', payload: {order_line_id: line.id}}] : i === 1 ? [{id: 'event-second', task_id: 'task-1', order_id: line.order_id,
        notes: 'Still waiting for the receipt screenshot for the chain.', signed_by_email: 'alex@example.test', created_at: '2026-10-04T14:00:00Z', payload: {order_line_id: line.id}}] : [];
      const data = {tasks, events}; state.sharedOrderNoteHistory.set(line.order_id, {data, promise: Promise.resolve(data)});
      state.queueVideoReceiptLoadedOrderIds.add(line.order_id);
    });
    watchQueueCompletionPhotos = watchQueueShippingLabels = scheduleQueueVideoReceiptEvidenceHydration = () => {};
    loadSelectedOrderTasks = hydrateSelectedOrderDetails = async () => {};
    hydrateNoInventoryVideoReceiptEvidenceThumbnails = loadNoInventoryCaptureStations = async () => {};
    captureAuditLocation = async () => ({status: 'not_available'});
    loadOrders = async () => applyOrderFilters();
    setupListeners(); renderCheckoutStoreSelect(); applyOrderFilters();
    if (admin) document.getElementById('admin-order-actions-panel').classList.remove('hidden');
  }, admin);
  await page.addScriptTag({url: origin + '/pending-orders-mobile.js'});
  await page.addScriptTag({url: origin + '/admin-nav.js'});
  await page.evaluate(admin => OGRoleNavigation.render(admin ? 'admin' : 'worker'), admin);
  await expect(page.locator('.buyer-order-card')).toHaveCount(7);
  return page;
}

test('phone tracking search keeps its camera visible and finds every matching buyer with partial or prefixed scans', async t => {
  const page = await open(t);
  await page.addScriptTag({url: origin + '/order-tracking-search.js'});
  await page.addScriptTag({url: origin + '/pending-shipment-evidence.js'});
  await page.addScriptTag({url: origin + '/barcode-scanner.js'});
  await page.evaluate(() => {
    state.orders[0].order.tracking_number = '9400108106245736262406';
    state.orders[2].order.label_metadata = {trackingNumbers: ['9400108106245700262406']};
    applyOrderFilters();
  });
  const input = page.locator('#order-search');
  const camera = page.locator('[data-scan-target="order-search"]');
  await expect(camera).toBeVisible();
  await expect(camera).toHaveAttribute('data-scan-mode', 'tracking');
  for (const [scan, count] of [['262406', 2], [']C1420331319400108106245736262406', 1], ['9400 1081 0624 5736 2624 06', 1]]) {
    await input.fill(scan);
    await expect(page.locator('.buyer-order-card')).toHaveCount(count);
  }
  await expect(page.locator('.buyer-order-card')).toContainText('jewelrylover_28');
  await input.fill('262406');
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({width, height: 844});
    await expect(camera).toBeVisible();
    const buttonBox = await camera.boundingBox(), fieldBox = await input.boundingBox();
    assert.ok(buttonBox.width >= 44 && buttonBox.height >= 44 && buttonBox.x + buttonBox.width <= width);
    assert.ok(fieldBox.height < 100 && Math.abs(buttonBox.y - fieldBox.y) < 12);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (width === 390) await page.screenshot({path: 'test-results/pending-mobile-tracking-search.png'});
  }
  await input.fill('');
  await expect(page.locator('.buyer-order-card')).toHaveCount(7);
  assert.deepEqual(await page.evaluate(() => databaseWrites), []);
});

test('queue summary shows shipping separately and the dollar amount of estimated fees, updating to actual fees', async t => {
  const page = await open(t, {width: 1440, admin: true});
  await expect(page.locator('#summary-pending-value')).toHaveText('$712.00 item sales · before fees');
  await expect(page.locator('#summary-pending-fees')).toHaveText('$670.40 items + shipping after eBay fees · $41.60 of fees estimated');
  await page.evaluate(() => {
    const usd = value => ({value: String(value), currency: 'USD'});
    state.orders.forEach(line => {
      const item = {lineItemId: line.id, lineItemCost: usd(89), total: usd(94), deliveryCost: {shippingCost: usd(5)}, ebayCollectAndRemitTaxes: []};
      line.raw_payload = {line: item};
      line.order.raw_payload = {order: {totalMarketplaceFee: usd(3), lineItems: [item]}};
    });
    renderSummaryStrip();
  });
  await expect(page.locator('#summary-pending-value')).toHaveText('$712.00 item sales · before fees');
  await expect(page.locator('#summary-pending-shipping')).toHaveText('Shipping collected: $40.00');
  await expect(page.locator('#summary-pending-fees')).toHaveText('$728.00 items + shipping after eBay fees');
  await expect(page.locator('.summary-money-disclaimer')).toBeVisible();
  await expect(page.locator('.summary-money-disclaimer')).toContainText('5.5% + $0.30 per order');
  await expect(page.locator('.summary-money-disclaimer')).toContainText('shipping labels, refunds and item costs are not deducted');
  await page.evaluate(() => {
    state.orders.slice(4).forEach(line => delete line.order.raw_payload.order.totalMarketplaceFee);
    renderSummaryStrip();
  });
  await expect(page.locator('#summary-pending-shipping')).toHaveText('Shipping collected: $40.00');
  await expect(page.locator('#summary-pending-fees')).toHaveText('$718.12 items + shipping after eBay fees · $21.88 of fees estimated');
  await expect(page.locator('#summary-overdue-fees')).toHaveText('$718.12 items + shipping after eBay fees · $21.88 of fees estimated');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.locator('#summary-strip').screenshot({path: 'test-results/pending-summary-estimated-fees.png'});
  assert.deepEqual(await page.evaluate(() => databaseWrites), []);
});

for (const width of [320, 390, 760]) {
  test(`${width}px: phone summary matches the desktop batches, filters whole buyers and updates on completion`, async t => {
    const page = await open(t, {width});
    await page.clock.setFixedTime(new Date('2026-12-30T18:00:00Z'));
    await page.evaluate(() => {
      const dates = ['2026-12-29', '2026-12-31', '2026-12-30', '2027-01-02', '2026-12-31'];
      state.orders.forEach((line, i) => {
        line.order.ship_by_date = dates[i] || '2026-12-30';
        if (i >= 5) line.line_status = ['fulfilled','skipped','cancelled'][i - 5];
        line.quantity = i === 0 ? 2 : 1;
        line.sold_for = (i + 1) * 10;
        line.shipping_and_handling = 3;
        line.total_price = line.sold_for * line.quantity + 3;
      });
      applyOrderFilters();
    });
    const summary = page.locator('.phone-queue-summary');
    await expect(summary).toBeVisible();
    await expect(page.locator('#summary-strip')).toBeHidden();
    const cell = (bucket, field) => page.locator(`#phone-summary-${bucket}-${field}`);
    async function row(bucket, buyers, lines, price) {
      await expect(cell(bucket,'buyers')).toHaveText(buyers);
      await expect(cell(bucket,'lines')).toHaveText(lines);
      await expect(cell(bucket,'value')).toHaveText(price);
      await expect(page.locator(`#summary-${bucket}-value`)).toContainText(price);
      for (const field of ['shipping','fees']) {
        await expect(cell(bucket,field)).toHaveText(await page.locator(`#summary-${bucket}-${field}`).textContent());
      }
    }
    await row('pending','4','5','$160.00');
    await row('overdue','1','2','$40.00');
    await row('today','1','1','$30.00');
    await row('tomorrow','2','3','$90.00');
    const tomorrow = summary.locator('[data-order-due-filter=tomorrow]');
    await tomorrow.tap();
    await expect(tomorrow).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.buyer-order-card')).toHaveCount(2);
    await expect(page.locator('#order-count-pill')).toHaveText('3 lines / 2 buyers');
    await row('pending','4','5','$160.00');
    await summary.locator('summary').click();
    await expect(cell('tomorrow','shipping')).toBeVisible();
    await expect(cell('tomorrow','shipping')).toContainText('$9.00');
    await expect(cell('tomorrow','fees')).toContainText('estimated');
    await page.evaluate(() => { state.orders[1].line_status = 'fulfilled'; applyOrderFilters(); });
    await row('pending','4','4','$140.00');
    await row('overdue','1','1','$20.00');
    await row('tomorrow','1','1','$50.00');
    await expect(page.locator('.buyer-order-card')).toHaveCount(1);
    await page.evaluate(() => { state.orders[4].sold_for = 1234567.89; renderSummaryStrip(); });
    await row('tomorrow','1','1','$1,234,567.89');
    assert.ok(await summary.evaluate(el => el.scrollWidth <= el.clientWidth &&
      [...el.querySelectorAll('button > span')].every(span => span.scrollWidth <= span.clientWidth+1)));
    await summary.locator('summary').click();
    if (width === 320) await summary.screenshot({path:'test-results/phone-totals-320.png'});
    await page.setViewportSize({width:1024,height:900});
    await expect(summary).toBeHidden();
    await expect(page.locator('#summary-strip')).toBeVisible();
    assert.deepEqual(await page.evaluate(() => databaseWrites), []);
  });
}

for (const width of [320, 390, 430, 760]) {
  test(`${width}px: queue comes first, all notes are readable, tools and expanded cards fit`, async t => {
    const page = await open(t, {width});
    await expect(page.locator('.mobile-header')).toBeHidden();
    await expect(page.locator('.phone-orders-header')).toBeVisible();
    const card = page.locator('.buyer-order-card').first();
    await expect(card.locator('[data-buyer-task-key]')).toBeVisible();
    const box = await card.boundingBox();
    const filters = await page.locator('[data-pending-chat-status]').boundingBox();
    assert.ok(box.y < filters.y + filters.height + 60, 'queue follows work/chat filters without packing tools taking over the page');
    await expect(card.locator('.buyer-card-note-body p')).toHaveCount(2);
    await expect(card.locator('.buyer-card-note-body p').first()).toBeVisible();
    assert.match(await card.innerText(), /Missing the silver bracelet/);
    assert.match(await card.innerText(), /Still waiting for the receipt screenshot/);
    assert.equal(await card.locator('.buyer-card-note-details').evaluate(el => getComputedStyle(el).maxHeight), 'none');
    await expect(page.locator('[data-phone-count=all]')).toHaveText('7');
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(await overflow(), false);
    if (width === 390) await page.screenshot({path: 'test-results/pending-mobile-queue.png'});
    await card.locator('[data-buyer-expand-key]').click();
    await expect(page.locator('.buyer-item-tools')).toHaveCount(2);
    const line = card.locator('.buyer-line-btn').first();
    await expect(line.locator('[data-line-assign-task]')).toBeVisible();
    await expect(line.locator('[data-line-complete-order]')).toBeVisible();
    await expect(line.locator('[data-certificate-line]')).toBeVisible();
    await expect(line.locator('.order-chat-link')).toBeVisible();
    const chatUrl = new URL(await line.locator('.order-chat-link').getAttribute('href'), page.url());
    assert.equal(chatUrl.searchParams.get('orderLineId'), await line.getAttribute('data-line-id'));
    assert.equal(chatUrl.searchParams.get('from'), 'pending');
    await expect(line.locator('.order-chat-link')).toHaveAttribute('target', '_blank');
    await expect(page.locator('[data-line-cancel]').first()).toBeHidden();
    await line.locator('.buyer-item-tools > summary').click();
    await expect(page.locator('[data-line-cancel]').first()).toBeVisible();
    await expect(line.locator('[data-item-found]')).toBeVisible();
    await expect(line.locator('[data-item-search]')).toBeVisible();
    await expect(line.locator('[data-upload-receipt-screenshot]')).toBeVisible();
    await card.locator('.buyer-order-tools > summary').click();
    await expect(card.locator('[data-phone-camera=buyer]')).toBeVisible();
    await expect(card.locator('[data-buyer-completion-photos]')).toBeVisible();
    await expect(card.locator('[data-buyer-approval-key]')).toBeVisible();
    assert.equal(await overflow(), false);
    await page.locator('#phone-orders-tools').click();
    await expect(page.locator('#checkout-store-select')).toBeVisible();
    await expect(page.locator('#admin-order-actions-panel')).toBeHidden();
    assert.equal(await overflow(), false);
    await page.locator('#phone-close-packing-tools').click();
  });
}

test('filters work, navigation opens, and desktop restores the original tools', async t => {
  const page = await open(t, {admin: true});
  await page.locator('#phone-orders-menu').click();
  await expect(page.locator('#mobile-menu')).toBeVisible();
  await page.locator('#phone-orders-menu').click();
  await expect(page.locator('#mobile-menu')).toBeHidden();
  await expect(page.locator('#order-sort')).toBeHidden();
  await page.locator('#phone-order-filters').click();
  await expect(page.locator('#order-sort')).toBeVisible();
  await page.locator('#order-search').fill('jewelrylover_28');
  await expect(page.locator('.buyer-order-card')).toHaveCount(1);
  await expect(page.locator('[data-buyer-select-all]')).toHaveCount(0);
  await page.locator('[data-buyer-expand-key]').click();
  const selectAll = page.locator('[data-buyer-select-all]');
  await expect(selectAll).toBeVisible();
  await selectAll.click();
  await expect(selectAll).toHaveText('Deselect all lines');
  assert.deepEqual(await page.evaluate(() => [...state.adminSelectedLineIds].sort()), ['line-0', 'line-1']);
  await expect(page.locator('#phone-selection-count')).toHaveText('2');
  await selectAll.click();
  assert.deepEqual(await page.evaluate(() => [...state.adminSelectedLineIds]), []);
  await page.locator('#phone-orders-tools').click();
  await expect(page.locator('#admin-order-actions-panel')).toBeVisible();
  await page.setViewportSize({width: 1280, height: 900});
  await expect(page.locator('#phone-packing-tools-modal')).toBeHidden();
  await expect(page.locator('.pending-content > .fulfillment-utility-strip')).toBeVisible();
  await expect(page.locator('.phone-orders-header')).toBeHidden();
  await expect(page.locator('.buyer-card-note-details')).toBeHidden();
  await expect(page.locator('#phone-checkout-dock')).toBeHidden();
});

test('open dispute stands out on collapsed cards, the affected item, packing and a separate unpaid purchase',async t=>{
  const page=await open(t,{width:1440});
  await page.evaluate(()=>{
    window.caseRow={id:'10000000-0000-0000-0000-000000000001',order:'11-22222-33330',lines:['line-0'],
      payment:true,action:true,due:'2026-12-25T20:10:00Z',canView:true};
    for(const line of state.orders.slice(0,2))line.order.raw_payload={open_disputes:[caseRow]};
    state.orders[2].post_order_issue={type:'dispute',count:1,status:'CS_CLOSED'};
    state.orders[3].post_order_issue={type:'return_request',count:1,status:'OPEN',reason:'Watch case'};
    state.orders[4].post_order_issue={type:'dispute',count:1,status:'OPEN',scope:'line'};
    state.orders[5].post_order_issue={type:'dispute',count:1,status:'OPEN',payload:{status:'closed'}};
    applyOrderFilters();
    const item={ref:'123456789012-111111',title:'Ring',itemNumber:'123456789012',quantity:1};
    supabase.functions={invoke:async()=>({data:{checkedAt:new Date().toISOString(),orders:[
      {number:item.ref,buyer:'jewelrylover_28',soldAt:new Date().toISOString(),items:[item],total:300,currency:'USD'}
    ]}})};
    const other=supabase.rpc;
    supabase.rpc=(name,args)=>name==='payment_reviews'?{data:[{ref:item.ref,entries:[],tagged:false,
      open_disputes:[{...caseRow,canView:false}]}]}:other(name,args);
  });
  const card=page.locator('.buyer-order-card[data-buyer-key="jewelrylover_28"]');
  const warning=card.locator('.open-dispute');
  await expect(page.locator('.buyer-order-card > .open-dispute')).toHaveCount(2);
  await expect(page.locator('#order-dispute-jump')).toContainText('2 buyers with open disputes');
  await page.locator('#order-dispute-jump').click();
  await expect(warning).toBeFocused();
  await expect(warning).toHaveCount(1);
  await expect(warning).toContainText('Open payment dispute');
  await expect(warning).toContainText('Response needed');
  await expect(warning).toContainText('Response due Dec 25, 3:10 PM EST');
  await expect(warning).toContainText('Sterling silver bracelet');
  await expect(warning).not.toContainText('Gold chain');
  await expect(warning.getByRole('link')).toHaveAttribute('href','ebay-returns.html?caseId=10000000-0000-0000-0000-000000000001');
  await expect(page.locator('[data-buyer-key="buyer_3"] .post-order-issue-pill')).toContainText('Requests');
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:930});
    await expect(warning).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await warning.evaluate(node=>node.scrollIntoView({block:'center'}));
    await warning.screenshot({path:`test-results/open-dispute-${width}.png`});
  }
  await card.locator('[data-buyer-expand-key]').click();
  await expect(card.locator('[data-line-id="line-0"] .line-dispute-flag')).toBeVisible();
  await expect(card.locator('[data-line-id="line-1"] .line-dispute-flag')).toHaveCount(0);
  await page.evaluate(()=>{state.selectedLine=state.orders[0];renderSelectedOrder()});
  await expect(page.locator('#packing-dispute-alert')).toContainText('Response needed');
  await page.evaluate(()=>{state.selectedLine=state.orders[1];renderSelectedOrder()});
  await expect(page.locator('#packing-dispute-alert')).toContainText('Another order');
  await page.locator('#payment-tab').click();
  const unpaid=page.locator('.payment-order .open-dispute');
  await page.locator('#payment-dispute-jump').click();
  await expect(unpaid).toBeFocused();
  await expect(unpaid).toContainText('Another order · 11-22222-33330');
  await expect(unpaid.locator('a')).toHaveCount(0);
  for(const width of [320,768,1440]) {
    await page.setViewportSize({width,height:930});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.locator('.payment-order').screenshot({path:`test-results/dispute-unpaid-${width}.png`});
  }
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
});

test('item price orders buyers and their visible lines independently of order totals and payment date', async t => {
  const page = await open(t);
  await page.clock.setFixedTime(new Date('2026-12-19T19:00:00Z'));
  await page.evaluate(() => {
    setupOrderSortOptions();
    state.orders.forEach((line,i) => {
      const price = [10,90,95,70,0,null,72,50][i];
      line.sold_for = price;
      line.total_price = price;
      line.order.paid_on_date = i===2 ? '2026-12-18T19:00:00Z' : '2026-12-19T07:25:00Z';
    });
    Object.assign(state.orders[3],{quantity:3,total_price:210});
    Object.assign(state.orders[6],{quantity:2,total_price:144,raw_payload:{
      source:'ebay_fulfillment_api',line:{lineItemCost:{currency:'USD',value:'120.00'}}}});
    applyOrderFilters();
  });
  const cards=page.locator('.buyer-order-card'), sort=page.locator('#order-sort');
  const buyers=()=>cards.evaluateAll(rows=>rows.map(row=>row.dataset.buyerUsername));
  const lines=()=>page.locator('[data-buyer-username="jewelrylover_28"] [data-line-id]').evaluateAll(rows=>rows.map(row=>row.dataset.lineId));
  await page.locator('#phone-order-filters').click();
  await sort.selectOption({label:'Item price high to low'});
  await expect(cards).toHaveCount(7);
  assert.deepEqual(await buyers(),['buyer_2','jewelrylover_28','buyer_3','buyer_6','buyer_7','buyer_4','buyer_5']);
  await expect(cards.nth(1).locator('.buyer-item-price')).toHaveText('Highest item $90.00');
  await expect(cards.nth(1).locator('.buyer-item-price')).toBeVisible();
  await expect(cards.nth(3).locator('.buyer-item-price')).toHaveText('Highest item $60.00');
  await expect(cards.last().locator('.buyer-item-price')).toHaveText('Item price unavailable');
  await page.locator('#queue-view-options').screenshot({path:'test-results/price-filters.png'});
  await cards.nth(1).locator('[data-buyer-expand-key]').click();
  assert.deepEqual(await lines(),['line-1','line-0']);
  await sort.selectOption('price_asc');
  assert.deepEqual(await buyers(),['buyer_4','jewelrylover_28','buyer_7','buyer_6','buyer_3','buyer_2','buyer_5']);
  assert.deepEqual(await lines(),['line-0','line-1']);
  await sort.selectOption('total_desc');
  await expect(cards.first()).toHaveAttribute('data-buyer-username','buyer_3');
  await expect(page.locator('.buyer-item-price')).toHaveCount(0);
  await page.locator('#order-date-basis').selectOption('paid_on_date');
  await page.locator('#orders-since-last-night').click();
  await sort.selectOption('price_desc');
  await expect(cards).toHaveCount(6);
  await expect(cards.first()).toHaveAttribute('data-buyer-username','jewelrylover_28');
  await expect(cards.first()).toContainText('Paid Dec 19, 2:25:00 AM EST');
  await cards.first().locator('[data-buyer-expand-key]').click();
  await expect(cards.first().locator('.buyer-sale-preview')).toContainText('$90.00 each');
  for (const width of [320,390,1440]) {
    await page.setViewportSize({width,height:900});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(cards.first().locator('.buyer-item-price')).toBeVisible();
    if (width!==320) {
      await cards.first().evaluate(node=>node.scrollIntoView({block:'center'}));
      await cards.first().screenshot({path:`test-results/price-card-${width}.png`});
    }
  }
  await page.locator('#all-sale-dates').click();
  await expect(cards.first()).toHaveAttribute('data-buyer-username','buyer_2');
  await sort.selectOption('created_asc');
  await expect(cards.first()).toHaveAttribute('data-buyer-username','jewelrylover_28');
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
});

test('pending payment sorts displayed prices both ways after searches and refreshes', async t => {
  const page = await open(t,{width:320});
  await page.evaluate(()=>{
    const orders=[null,20,0,109.95,20].map((total,i)=>({total,currency:'USD',number:String(i),buyer:'client-'+i,
      soldAt:`2026-12-0${i+1}T20:00:00Z`,items:[{title:i===3?'Gold watch':'Ring',quantity:1}]}));
    supabase.functions={invoke:async()=>({data:{orders,checkedAt:new Date().toISOString()}})};
  });
  await page.locator('#payment-tab').click();
  const sorted=()=>page.locator('.payment-buyer strong').allTextContents();
  const sort=page.locator('#payment-sort');
  await expect(page.locator('.payment-order')).toHaveCount(5);
  await sort.selectOption({label:'Price high to low'});
  assert.deepEqual(await sorted(),['client-3','client-1','client-4','client-2','client-0']);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.locator('#payment-search').fill('Ring');
  await sort.selectOption('price_asc');
  await page.locator('#payment-refresh').click();
  await expect(page.locator('#payment-refresh')).toBeEnabled();
  assert.deepEqual(await sorted(),['client-2','client-1','client-4','client-0']);
  await page.locator('#payment-search').fill('');
  await sort.selectOption('oldest');
  assert.deepEqual(await sorted(),['client-0','client-1','client-2','client-3','client-4']);
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
});

test('unpaid receipt finds the likely eBay show by sale time and prefers a saved screenshot link',async t=>{
  const page=await open(t);
  await page.evaluate(()=>{
    const item={ref:'123456789012-345',itemNumber:'123456789012',title:'#002 - WATCH AUCTION AS SEEN ON SCREEN',quantity:1};
    const order={number:item.ref,buyer:'Buyer',soldAt:'2026-12-18T05:30:15Z',total:2800,currency:'USD',items:[item]};
    supabase.functions={invoke:async()=>({data:{orders:[order],checkedAt:new Date().toISOString()}})};
    window.OGVideoReceipts={open:(_,options)=>window.replay=options};
    window.saved=[];
    const other=supabase.rpc;
    supabase.rpc=(name,args)=>{
      if(name==='payment_reviews')return {data:[{ref:item.ref,unpaid_order:item.ref,item_number:item.itemNumber,title:item.title,entries:saved}]};
      if(name==='pending_receipt_shows'){
        window.showInput=args;
        if(window.noMatch)return {error:'Unavailable'};
        return {data:[{ref:item.ref,item_number:item.itemNumber,event_id:'Show01',basis:'time'}]};
      }
      return other(name,args);
    };
  });
  await page.locator('#payment-tab').click();
  const button=page.locator('[data-action=open]');
  await expect(button).toContainText('Try video replay');
  await expect(page.locator('.payment-order .receipt-match-hint')).toBeVisible();
  await button.click();
  assert.deepEqual(await page.evaluate(()=>showInput),{_line_ids:[],_refs:['123456789012-345']});
  assert.equal(await page.evaluate(()=>replay.url),'https://www.ebay.com/ebaylive/events/Show01/stream?playback=true&selectedItemId=123456789012&itemIds=123456789012#og-time-match');
  for (const width of [320,390,1440]){
    await page.setViewportSize({width,height:915});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.locator('.payment-order').screenshot({path:`test-results/replay-payment-${width}.png`});
  }
  await page.evaluate(()=>saved.push({receipt_url:'https://www.ebay.com/ebaylive/events/Saved/stream?selectedItemId=123456789012'}));
  await page.locator('#payment-refresh').click();
  await expect(button).toHaveText('Video receipt');
  await button.click();
  assert.match(await page.evaluate(()=>replay.url),/events\/Saved\//);
  await page.evaluate(()=>{saved.length=0;window.noMatch=true});
  await page.locator('#payment-refresh').click();
  await expect(page.locator('[data-action=receipts]')).toHaveText('Upload receipt');
  await button.click();
  assert.equal(await page.evaluate(()=>replay.url),'');
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
});

test('unpaid overnight sales, team notes, receipt capture and tagged PDF on phone and desktop', async t => {
  const page = await open(t);
  await page.clock.setFixedTime(new Date("2026-12-19T20:30:00Z"));
  await page.evaluate(() => {
    const times = ["2026-12-18T22:59:59Z","2026-12-18T23:00:00Z","2026-12-19T12:59:59Z","2026-12-19T13:00:00Z"];
    const orders = times.map((soldAt,i) => ({
      buyer:"Repeat buyer", number:"123456789012-1234567890123"+i, soldAt, total:80, currency:"USD",
      items:[{ref:"123456789012-1234567890123"+i,itemNumber:"123456789012",transactionId:"1234567890123"+i,
        title:"007 · Gold watch — as seen on screen "+i,quantity:1,sku:"TAG-"+i}]
    }));
    window.records = orders.map(o => ({ref:o.number,unpaid_order:o.number,buyer:o.buyer,sold_at:o.soldAt,
      amount:o.total,currency:o.currency,quantity:1,title:o.items[0].title,sku:o.items[0].sku,
      item_number:o.items[0].itemNumber,event_id:"123",tagged:false,entries:[]}));
    window.OGVideoReceipts = {open:(_,options) => window.video=options};
    supabase.functions = {invoke:async () => ({data:{orders:orders.filter((_,i)=>!records[i].paid_order),checkedAt:new Date().toISOString()}})};
    const files = new Map();
    supabase.storage = {from:() => ({
      upload:async (path,blob) => {files.set(path,blob);return {};},
      createSignedUrl:async path=>({data:{signedUrl:URL.createObjectURL(files.get(path))}}),
      download:async path => ({data:files.get(path)})
    })};
    const other = supabase.rpc;
    supabase.rpc = (name,args) => {
      if(name==="payment_reviews") return {data:structuredClone(records.filter(r=>r.tagged||args._refs.includes(r.ref)))};
      if(name==="pending_receipt_shows") return {data:records.map(r=>({ref:r.ref,item_number:r.item_number,basis:"listing",event_id:r.event_id}))};
      if(name!=="save_payment_review") return other(name,args);
      const r = records.find(r=>r.ref===args._ref);
      if("_tagged" in args) r.tagged=args._tagged;
      else r.entries.push({note:args._note,media_path:args._media_path,mime:args._media_path?"image/png":null,
        email:"worker@example.test",created_at:new Date().toISOString()});
      return {};
    };
  });
  await page.locator("#payment-tab").click();
  const orders=page.locator(".payment-order");
  await expect(orders).toHaveCount(4);
  await page.locator("#payment-night").click();
  await expect(page.locator("#payment-range")).toContainText("Dec 18, 6 PM – Dec 19, 8 AM ET");
  await expect(orders).toHaveCount(2);
  await expect(orders.first()).toContainText("TAG-1");
  await expect(orders.last()).toContainText("TAG-2");
  await page.locator("#payment-date").fill("2026-12-18");
  await expect(orders).toHaveCount(0);
  await page.locator("#payment-date").fill("2026-12-19");
  await orders.first().locator('[data-action=open]').click();
  assert.equal(await page.evaluate(()=>video.transactionId),"12345678901231");
  assert.match(await page.evaluate(()=>video.url),/selectedItemId=123456789012/);
  await orders.first().locator('[data-action=notes]').click();
  await page.locator("#payment-note").fill("Check tray 4 · Pérez <b>watch</b>");
  await page.locator("#payment-save").click();
  await expect(page.locator("#payment-history")).toContainText("<b>watch</b>");
  await page.locator("#payment-close").click();
  await orders.first().locator('[data-action=tag]').click();
  await expect(page.locator("#payment-tagged")).toHaveText("Tagged for PDF (1)");
  await page.evaluate(async () => {
    const c=document.createElement('canvas'); c.width=360; c.height=160;
    const g=c.getContext("2d"); g.fillStyle="#f4d18d"; g.fillRect(0,0,360,160); g.fillStyle="#202521"; g.font="22px Arial"; g.fillText("Video receipt · watch",50,80);
    const payload={metadata:{itemNumber:"123456789012"}, screenshot:{dataUrl:c.toDataURL()}};
    let rejected=false;
    try {await attachVideoReceiptPhotoToPendingLine(payload);} catch { rejected=true; }
    if (!rejected) throw Error("Ambiguous receipt accepted");
    payload.metadata.orderNumber=video.orderNumber;
    await attachVideoReceiptPhotoToPendingLine(payload);
  });
  await page.locator("#payment-refresh").click();
  await expect(orders.first()).toContainText("Receipts (1)");
  await expect(orders.last()).toContainText("Notes (0)");
  for (const width of [1440,768,320,390]) {
    await page.setViewportSize({width,height:1000});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:`test-results/review-${width}.png`});
  }
  await orders.first().locator('[data-action=receipts]').click();
  await expect(page.locator("#payment-history img")).toBeVisible();
  await page.locator("#payment-editor").screenshot({path:'test-results/review-dialog.png'});
  await page.locator("#payment-close").click();
  await page.evaluate(()=>{
    Object.assign(records[1],{paid_order:"16-15429-83826",paid_at:"2026-12-19T10:04:23Z"});
    records[1].entries.push({...records[1].entries[0],note:"✓ Checked\n"+"test ".repeat(770)});
  });
  await page.locator("#payment-refresh").click();
  await expect(orders).toHaveCount(1);
  await page.locator("#payment-tagged").click();
  await expect(orders.first()).toContainText("16-15429-83826");
  await expect(orders.first()).toContainText("5:04:23 AM ET");
  const downloading=page.waitForEvent("download",{timeout:10000});
  await page.locator("#payment-export").click();
  const pdf=await downloading;
  assert.match(pdf.suggestedFilename(),/ebay-payment-review-2026-12-19.pdf/);
  const path="test-results/payment-review.pdf";
  await pdf.saveAs(path);
  const bytes=await readFile(path);
  assert.equal(bytes.toString("ascii",0,5),"%PDF-");
  assert.ok(await page.evaluate(async data=>(await PDFLib.PDFDocument.load(new Uint8Array(data))).getPageCount(),[...bytes])>1);
  await orders.first().locator('[data-action=tag]').click();
  await expect(orders).toHaveCount(0);
  await expect(page.locator("#payment-export")).toBeDisabled();
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
});

test('Pending payment loads only on selection, stays separate from All open and clears stale results', async t => {
  const page = await open(t, {width:1440});
  await page.evaluate(() => {
    window.lookups = [];
    const orders = [1, 2].map(i => ({
      buyer:'unpaid_buyer_' + i, number:'123456789012-1234567890123' + i,
      soldAt:`2026-12-0${i}T20:00:00Z`, total:120 * i, currency:'USD',
      items:[{title:i === 1 ? 'Gold bracelet & <em>heart</em> charm' : 'Seiko watch',
        itemNumber:'123456789012', sku:'TAG-A' + i, quantity:i}]
    }));
    supabase.functions = {invoke:async name => {
      lookups.push(name);
      if (lookups.length === 3) return {error:new Error('offline')};
      if (lookups.length === 4) await new Promise(resolve => window.finishLookup=resolve);
      return {data:{orders:lookups.length===2 ? [] : orders, checkedAt:'2026-12-03T18:00:00Z'}};
    }};
  });
  const pay = page.getByRole('tab',{name:'Pending payment',exact:true});
  const ship = page.getByRole('tab',{name:'Awaiting shipment'});
  const orders = page.locator('.payment-order');
  await page.locator('#order-status-filter').selectOption('all');
  await page.locator('#order-search').fill('jewelrylover_28');
  await expect(orders).toHaveCount(0);
  await expect(page.locator('#payment-view')).toBeHidden();
  assert.deepEqual(await page.evaluate(()=>lookups),[]);
  await pay.click();
  await expect(pay).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#packing-queue')).toBeHidden();
  await expect(page.locator('#pending-scan-next')).toBeHidden();
  await expect(page.locator('#payment-count')).toHaveText('2 orders · 3 items');
  await expect(orders.first()).toContainText('Gold bracelet & <em>heart</em> charm');
  await expect(orders.locator('em,button')).toHaveCount(0);
  await expect(orders.first().locator('a')).toHaveAttribute('href','https://www.ebay.com/mesh/ord/details?orderid=123456789012-12345678901231');
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({width, height:900});
    await expect(pay).toBeVisible();
    await expect(page.locator('#phone-checkout-dock')).toBeHidden();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth),{message:'overflow at '+width}).toBeLessThanOrEqual(width);
    if ([1440,390,320].includes(width)) await page.screenshot({path:`test-results/pending-payment-${width}.png`});
  }
  await page.locator('#payment-sort').selectOption('newest');
  await expect(orders.first()).toContainText('Seiko watch');
  await page.locator('#payment-search').fill('TAG-A1');
  await expect(orders).toHaveCount(1);
  await page.locator('#payment-refresh').click();
  await expect(orders).toHaveCount(0);
  await expect(page.locator('#payment-orders')).toContainText('No eBay orders');
  await page.locator('#payment-refresh').click();
  await expect(page.locator('#payment-status')).toContainText('Could not verify');
  await expect(page.locator('#payment-count')).toBeEmpty();
  await page.locator('#payment-refresh').click();
  await ship.click();
  await page.evaluate(()=>finishLookup());
  await expect(page.locator('#payment-view')).toBeHidden();
  await expect(orders).toHaveCount(0);
  await expect(page.locator('#packing-queue')).toBeVisible();
  await expect(page.locator('#order-search')).toHaveValue('jewelrylover_28');
  await page.locator('#order-search').fill('');
  await expect(page.locator('.buyer-order-card')).toHaveCount(7);
  assert.deepEqual(await page.evaluate(()=>[lookups,state.orders.length,state.filteredOrders.length,databaseWrites]),
    [Array(4).fill('ebay-pending-payment'),8,8,[]]);
});

test('known unpaid imports cannot be merged into All open or checked out, paid orders with seller holds stay visible', async t => {
  const page = await open(t, {width:1440});
  await page.locator('#order-status-filter').selectOption('all');
  const result = await page.evaluate(() => {
    const lines=['NOT_PAID','UNPAID','PENDING','PAYMENT_FAILED','PARTIALLY_PAID','PAID'].map(payment => ({
      id:payment, line_status:'pending', item_title:payment, quantity:1,
      order:{id:payment, buyer_username:'buyer', raw_payload:{orderPaymentStatus:payment,ebayFinance:{status:'FUNDS_ON_HOLD'}}}
    }));
    const added=mergePendingOrderLinesIntoState(lines);
    applyOrderFilters();
    return [added.map(l=>l.id),lines.slice(0,-1).map(getLineFulfillmentBlock)];
  });
  assert.deepEqual(result,[['PAID'],Array(5).fill('Payment not confirmed · do not ship')]);
});

test('sale date and overnight filters stay visible and show the active range on phones and desktop', async t => {
  const page = await open(t);
  await page.clock.setFixedTime(new Date('2026-10-01T16:00:00Z'));
  await page.evaluate(() => {
    state.orders[0].order.sale_date = '2026-10-01T01:30:00Z';
    state.orders[0].quantity = 3;
    state.orders[0].fulfilled_quantity = 1;
    applyOrderFilters();
  });
  const controls = page.locator('.queue-sale-filters');
  const date = page.locator('#order-sale-date-filter');
  const night = controls.locator('#orders-since-last-night');
  const all = controls.getByRole('button', {name:'All dates'});
  const status = controls.getByRole('status');
  await expect(page.locator('#queue-view-options')).toBeHidden();
  await expect(date).toBeVisible();
  await expect(date).toHaveAccessibleName('Sale date · Eastern time');
  await night.click();
  await expect(night).toHaveAttribute('aria-pressed','true');
  await expect(date).toHaveAccessibleName('Ending date · Eastern time');
  await expect(status).toHaveText('Active · Sep 30, 6 PM – Oct 1, 8 AM ET');
  await expect(page.locator('.buyer-order-card')).toHaveCount(1);
  await expect(page.locator('.buyer-sale-preview')).toHaveText('2 × Sterling silver bracelet with a heart charm');
  for (const width of [320, 390, 768, 1366, 1440]) {
    await page.setViewportSize({width, height:900});
    await expect(status).toBeVisible();
    const boxes = await controls.locator('button,input').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
    assert.ok(boxes.every(b => b.x >= 0 && b.right <= width && b.height >= 44), JSON.stringify(boxes));
    assert.equal(await controls.evaluate(el => el.scrollWidth > el.clientWidth), false);
    if ([320,390,1440].includes(width)) {
      await controls.evaluate(el => el.scrollIntoView({block:'center'}));
      await page.locator('.queue-controls').screenshot({path:`test-results/pending-sale-filters-${width}.png`});
      await page.locator('#sale-results').evaluate(el => el.scrollIntoView({block:'center'}));
      await page.locator('#sale-results').screenshot({path:`test-results/pending-sale-results-${width}.png`});
    }
  }
  await expect(page.locator('#sale-results-count')).toHaveText('Sep 30, 6 PM – Oct 1, 8 AM ET · 2 items');
  await page.locator('#refresh-orders').click();
  await expect(night).toHaveAttribute('aria-pressed','true');
  await date.fill('2026-09-30');
  await expect(night).toHaveAccessibleName('Overnight');
  await expect(status).toHaveText('Active · Sep 29, 6 PM – Sep 30, 8 AM ET');
  await expect(page.locator('.buyer-order-card')).toHaveCount(0);
  await page.locator('#clear-sale-results').click();
  await expect(page.locator('#sale-results')).toBeHidden();
  await date.fill('2026-10-01');
  await expect(night).toHaveAttribute('aria-pressed','false');
  await expect(status).toHaveText('Active · Full day · Oct 1, 2026 ET');
  await expect(page.locator('.buyer-order-card')).toHaveCount(6);
  await page.setViewportSize({width:390,height:900});
  await controls.evaluate(el => el.scrollIntoView({block:'center'}));
  await controls.screenshot({path:'test-results/pending-sale-date-phone.png'});
  await all.click();
  await expect(status).toBeHidden();
  await expect(date).toHaveValue('');
  await expect(page.locator('.buyer-order-card')).toHaveCount(7);
  assert.deepEqual(await page.evaluate(() => databaseWrites), []);
});

test('packing queue keeps scanners inline, discloses financial filters and surfaces actions for selected lines', async t => {
  const page = await open(t, {width: 1440, admin: true});
  await page.addScriptTag({url: origin + '/barcode-scanner.js'});
  const finance = page.locator('.queue-finance > summary');
  await expect(page.locator('#pending-hold-release-date')).toBeHidden();
  await finance.press('Enter');
  await expect(page.locator('#pending-hold-release-date')).toBeVisible();
  await page.locator('#buyer-refund-timing').selectOption('before_shipment');
  await page.evaluate(() => applyOrderFilters());
  await finance.press('Enter');
  await expect(finance).toContainText('1 active');
  const select = page.locator('#admin-select-visible-pending');
  await expect(page.locator('#admin-mark-cancelled')).toBeHidden();
  await page.locator('#order-search').fill('jewelrylover_28');
  await select.click();
  await expect(page.locator('#admin-open-ebay-labels')).toBeEnabled();
  assert.deepEqual(await page.evaluate(() => [...state.adminSelectedLineIds].sort()), ['line-0','line-1']);
  await page.locator('#admin-clear-order-selection').click();
  await expect(page.locator('#admin-mark-cancelled')).toBeHidden();
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({width, height: 900});
    await page.locator('#pending-bag-scan').scrollIntoViewIfNeeded();
    const boxes = await page.locator('#bag-scan-form input, #bag-scan-form button').evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON()));
    assert.equal(boxes.length, 3);
    assert.ok(boxes.every(b => b.width >= 44 && b.height >= 44 && b.x >= 0 && b.right <= width), `Bag scan targets at ${width}px: ${JSON.stringify(boxes)}`);
    assert.ok(Math.max(...boxes.map(b=>b.y)) - Math.min(...boxes.map(b=>b.y)) < 5, `Bag controls must align at ${width}px: ${JSON.stringify(boxes)}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (width === 1440) {
      await page.locator('.orders-panel > .panel-head').evaluate(el => el.scrollIntoView({block:'start'}));
      await page.screenshot({path:'test-results/pending-queue-layout.png'});
    }
  }
  assert.deepEqual(await page.evaluate(() => databaseWrites), []);
});

for (const width of [768, 1024, 1440]) {
  test(`${width}px: grouped card tools are reachable, keyboard accessible, and preserve the expanded buyer`, async t => {
    const page = await open(t, {width, admin: true});
    await page.locator('#order-search').fill('jewelrylover_28');
    const card = page.locator('.buyer-order-card');
    await expect(card.locator('[data-buyer-no-inventory-key]')).toBeVisible();
    await expect(card.locator('[data-buyer-task-key]')).toBeVisible();
    await expect(card.locator('[data-buyer-complete-key]')).toBeVisible();
    await expect(card.locator('[data-buyer-label-key]')).toBeVisible();
    await expect(card.locator('[data-buyer-shipping-labels]')).toBeVisible();
    await expect(card.locator('[data-buyer-select-all]')).toHaveCount(0);
    await expect(card.locator('[data-buyer-completion-photos]')).toBeHidden();
    await card.locator('.buyer-order-tools > summary').press('Enter');
    await expect(card.locator('[data-buyer-completion-photos]')).toBeVisible();
    await expect(card.locator('[data-buyer-expand-key]')).toHaveAttribute('aria-expanded', 'false');
    await card.locator('[data-buyer-completion-photos]').press('Escape');
    await expect(card.locator('.buyer-order-tools > summary')).toBeFocused();
    await expect(card.locator('[data-buyer-completion-photos]')).toBeHidden();
    await card.locator('[data-buyer-expand-key]').click();
    const selectAll = card.locator('.buyer-card-items-heading [data-buyer-select-all]');
    await expect(selectAll).toBeVisible();
    await selectAll.press('Enter');
    await expect(selectAll).toHaveText('Deselect all lines');
    await expect(selectAll).toHaveAttribute('aria-pressed', 'true');
    await expect(selectAll).toBeFocused();
    await expect(card.locator('[data-buyer-expand-key]')).toHaveAttribute('aria-expanded', 'true');
    assert.deepEqual(await page.evaluate(() => [...state.adminSelectedLineIds].sort()), ['line-0', 'line-1']);
    await selectAll.press('Enter');
    assert.deepEqual(await page.evaluate(() => [...state.adminSelectedLineIds]), []);
    const line = card.locator('[data-line-id="line-0"]');
    await expect(line.locator('[data-line-assign-task]')).toBeVisible();
    await expect(line.locator('[data-line-complete-order]')).toBeVisible();
    await expect(line.locator('[data-certificate-line]')).toBeVisible();
    await expect(line.locator('[data-item-found]')).toBeVisible();
    await expect(line.locator('[data-item-search]')).toBeVisible();
    await expect(line.locator('[data-line-cancel]')).toBeHidden();
    await line.locator('.buyer-item-tools > summary').click();
    await expect(line.locator('[data-line-cancel]')).toBeVisible();
    await expect(line.locator('[data-line-pack]')).toBeVisible();
    await card.locator('.buyer-order-tools > summary').click();
    await expect(card.locator('[data-admin-group-select]')).toBeVisible();
    await page.evaluate(() => renderOrders());
    await expect(line.locator('[data-line-cancel]')).toBeVisible();
    await expect(card.locator('[data-buyer-completion-photos]')).toBeVisible();
    await expect(card.locator('[data-buyer-expand-key]')).toHaveAttribute('aria-expanded', 'true');
    await card.locator('[data-admin-group-select]').check();
    assert.deepEqual(await page.evaluate(() => [...state.adminSelectedLineIds].sort()), ['line-0', 'line-1']);
    await card.locator('[data-admin-group-select]').uncheck();
    assert.deepEqual(await page.evaluate(() => [...state.adminSelectedLineIds]), []);
    await line.locator('[data-admin-line-select]').check();
    await expect(selectAll).toHaveAttribute('aria-pressed', 'mixed');
    await selectAll.click();
    await expect(card.locator('[data-admin-group-select]')).toBeChecked();
    assert.deepEqual(await page.evaluate(() => [...state.adminSelectedLineIds].sort()), ['line-0', 'line-1']);
    await selectAll.click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(await page.evaluate(() => databaseWrites), []);
    await card.screenshot({path: `test-results/pending-card-tools-${width}.png`});
    await line.locator('.buyer-item-tools > summary').click();
    await card.locator('.buyer-order-tools > summary').click();
    await card.screenshot({path: `test-results/pending-card-organized-${width}.png`});
  });
}

test('front task, watch and completion actions keep their scope with an existing task and closed tools', async t => {
  const page = await open(t, {width: 390});
  await page.locator('#order-search').fill('jewelrylover_28');
  await page.evaluate(() => {
    window.frontCalls = [];
    openOrderTaskModal = options => frontCalls.push({scope: options.scope, line: state.selectedLine.id});
    const previous = window.supabase.rpc;
    window.supabase.rpc = (name, args) => {
      if (name === 'list_pending_order_work') return {range: async () => ({data: []})};
      if (name === 'set_order_line_watch_brand') return Promise.resolve({data: {order_line_id: args._order_line_id, is_watch: args._is_watch, brand:args._brand, revision: 1}});
      return previous(name, args);
    };
    window.supabase.from = name => {
      if (name !== 'order_line_watch_flags') throw Error('Unexpected table: ' + name);
      return {select: () => ({in: async () => ({data: []})})};
    };
    rememberOrderTaskAssignment({id:'assigned-task', order_id:'order-0', order_line_ids:['line-0'], status:'assigned', assigned_to_email:'worker@example.test'});
  });
  for (const src of ['pending-watch-flags.js','pending-work-queue.js']) await page.addScriptTag({url: origin + '/' + src});
  await page.evaluate(async () => {await OGPendingWork.load(state.orders, {paint:false}); await OGOrderWatches.load(); OGOrderWatches.start(); renderOrders();});
  const card = page.locator('.buyer-order-card');
  await expect(card.locator('.buyer-card-alerts [data-view-order-task]')).toBeVisible();
  await card.locator('[data-buyer-task-key]').click();
  await expect.poll(() => page.evaluate(() => frontCalls.length)).toBe(1);
  if (await card.locator('[data-buyer-expand-key]').getAttribute('aria-expanded') !== 'true') await card.locator('[data-buyer-expand-key]').click();
  const line = card.locator('[data-line-id="line-0"]');
  await expect(line.locator('[data-line-view-task]')).toBeVisible();
  await line.locator('[data-line-assign-task]').click();
  await expect.poll(() => page.evaluate(() => frontCalls.length)).toBe(2);
  const calls = await page.evaluate(() => frontCalls);
  assert.equal(calls[0].scope, 'order'); assert.ok(['line-0','line-1'].includes(calls[0].line));
  assert.deepEqual(calls[1], {scope:'line',line:'line-0'});
  await expect(line.locator('[data-work-missing-add]')).toHaveCount(0);
  await line.locator('[data-watch-toggle]').click();
  await page.getByRole('dialog',{name:'Choose a watch brand'}).getByRole('button',{name:'Cartier'}).click();
  await expect(line.locator('[data-watch-toggle]')).toHaveAttribute('aria-pressed','true');
  await expect(line.locator('[data-work-missing-add]')).toBeVisible();
  await expect(line.locator('[data-work-cgl-add]')).toBeVisible();
  await expect(line.locator('[data-certificate-line]')).toBeVisible();
  await expect(line.locator('[data-work-cancel-add]')).toBeHidden();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await card.screenshot({path:'test-results/pending-front-actions-mobile.png'});
  await line.locator('[data-line-complete-order]').click();
  await expect(page.locator('#worker-no-inventory-modal')).toBeVisible();
  assert.deepEqual(await page.evaluate(() => state.workerNoInventoryCandidates.map(l => l.id).sort()), ['line-0','line-1']);
  assert.deepEqual(await page.evaluate(() => databaseWrites), []);
});

test('relocated order and item actions keep their buyer/line scope without submitting', async t => {
  const page = await open(t, {width: 1440, admin: true});
  await page.locator('#order-search').fill('jewelrylover_28');
  await page.evaluate(() => {
    window.actionCalls = [];
    openCompletionPhotos = lines => actionCalls.push(['photos', lines.map(line => line.id).sort()]);
    sendOrderToPhone = lines => actionCalls.push(['phone', lines.map(line => line.id).sort()]);
    openOrderShippingLabels = lines => actionCalls.push(['labels', lines.map(line => line.id).sort()]);
    openBuyerGroupSelectedEbayLabelPages = group => actionCalls.push(['create-label', group.lines.map(line => line.id).sort()]);
    openWorkerCancelOrderModal = options => actionCalls.push(['cancel-review', options]);
    openSavedEvidenceVideosModal = (id, options) => actionCalls.push(['videos', id, options]);
    setItemMissing = (id, missing) => actionCalls.push(['missing', id, missing]);
  });
  const card = page.locator('.buyer-order-card');
  await card.locator('[data-buyer-expand-key]').click();
  await card.locator('[data-buyer-select-all]').click();
  await card.locator('[data-buyer-label-key]').click();
  await card.locator('[data-buyer-shipping-labels]').click();
  await card.locator('.buyer-order-tools > summary').click();
  await card.locator('[data-buyer-completion-photos]').click();
  await card.locator('[data-phone-camera=buyer]').click();
  const line = card.locator('[data-line-id="line-0"]');
  await line.locator('[data-item-found]').click();
  await line.locator('[data-item-search]').click();
  await line.locator('.buyer-item-tools > summary').click();
  await line.locator('[data-line-view-videos]').click();
  await expect.poll(() => page.evaluate(() => actionCalls.length)).toBe(7);
  await line.locator('[data-line-refund]').click();
  await line.locator('[data-line-cancel]').click();
  assert.deepEqual(await page.evaluate(() => actionCalls), [
    ['create-label', ['line-0', 'line-1']], ['labels', ['line-0', 'line-1']],
    ['photos', ['line-0', 'line-1']], ['phone', ['line-0', 'line-1']],
    ['missing', 'line-0', false], ['missing', 'line-0', true],
    ['videos', 'line-0', {scope: 'line'}],
    ['cancel-review', {lineIds: ['line-0'], mode: 'refunded'}],
    ['cancel-review', {lineIds: ['line-0'], openEbayCancel: true}],
  ]);
  assert.deepEqual(await page.evaluate(() => databaseWrites), []);
});

test('packing opens without the keyboard, back preserves the staged bundle, resume and review do not submit', async t => {
  const page = await open(t);
  await page.locator('[data-buyer-expand-key]').first().click();
  await page.locator('[data-buyer-complete-key]').first().click();
  await expect(page.locator('#fulfillment-workflow')).toBeVisible();
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'item-scan');
  await page.evaluate(() => {
    state.stagedFulfillments.set('line-0', {line: state.orders[0], item: {title: state.orders[0].item_title}, mode: 'without_inventory', qty: 1, row: {locationLabel: 'Without inventory'}});
    renderBuyerBundlePanel();
  });
  await expect(page.locator('#phone-checkout-count')).toHaveText('1 item staged');
  await page.locator('#close-mobile-order-detail').click();
  await expect(page.locator('#fulfillment-workflow')).toBeHidden();
  assert.equal(await page.evaluate(() => state.stagedFulfillments.size), 1);
  await expect(page.locator('#phone-review-checkout')).toHaveText('Resume packing →');
  await page.locator('#phone-review-checkout').click();
  await expect(page.locator('#fulfillment-workflow')).toBeVisible();
  await page.screenshot({path: 'test-results/pending-mobile-checkout.png'});
  await page.locator('#phone-review-checkout').click();
  await expect(page.locator('#bundle-review-modal')).toBeVisible();
  assert.deepEqual(await page.evaluate(() => databaseWrites), []);
  await page.locator('#cancel-bundle-review').click();
  assert.equal(await page.evaluate(() => state.stagedFulfillments.size), 1);
});

test('no-inventory review keeps screenshot eligibility and fits the phone', async t => {
  const page = await open(t);
  await page.locator('[data-buyer-expand-key]').first().click();
  await page.locator('[data-buyer-no-inventory-key]').first().click();
  await expect(page.locator('#worker-no-inventory-modal')).toBeVisible();
  assert.deepEqual(await page.evaluate(() => [...state.workerNoInventoryLineIds]), ['line-0']);
  await expect(page.locator('[data-no-inventory-line="line-1"]')).not.toBeChecked();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({path: 'test-results/pending-mobile-no-inventory.png'});
  assert.deepEqual(await page.evaluate(() => databaseWrites), []);
});

test('missing checkout store opens tools and choosing the store enables packing', async t => {
  const page = await open(t);
  await page.evaluate(() => {state.checkoutStoreId = ''; renderCheckoutStoreSelect();});
  await page.locator('[data-buyer-expand-key]').first().click();
  await page.locator('[data-buyer-complete-key]').first().click();
  await expect(page.locator('#phone-packing-tools-modal')).toBeVisible();
  await page.locator('#checkout-store-select').selectOption('main');
  await page.locator('#phone-close-packing-tools').click();
  await expect(page.locator('#fulfillment-workflow')).toBeVisible();
  await expect(page.locator('#phone-review-checkout')).toHaveText('Find an item →');
  await page.locator('#phone-review-checkout').click();
  await expect(page.locator('#item-scan')).toBeFocused();
  assert.deepEqual(await page.evaluate(() => databaseWrites), []);
});
test('watch directory opens the matching brands from all pending orders on phone and desktop', async t=>{
  const page=await open(t,{width:390});
  for(const file of ['pending-watch-flags.js','pending-work-queue.js']) await page.addScriptTag({url:origin+'/'+file});
  await page.evaluate(async()=>{
    const tags=['cartier','rolex','ap','other','omega'];
    supabase.from=()=>({select:()=>({in:async()=>({data:tags.map((brand,i)=>({order_line_id:'line-'+i,is_watch:true,brand,revision:1}))})})});
    supabase.rpc=(name)=>({range:async()=>({data:[]})});
    OGPendingWork.start();await OGPendingWork.load(state.orders,{paint:false});await OGOrderWatches.load();applyOrderFilters();
  });
  for(const width of [390,1440]){
    await page.setViewportSize({width,height:844});
    const brand=page.locator('[data-watch-filter="cartier"]');
    await expect(brand).toBeVisible();
    await expect(brand.locator('strong')).toHaveText('1');
    await page.locator('#order-search').fill('not-a-buyer');
    await brand.click();await expect(brand).toHaveAttribute('aria-pressed','true');
    assert.deepEqual(await page.evaluate(()=>state.filteredOrders.map(r=>r.id)),['line-0']);
    await page.locator('[data-watch-filter="rolex"]').click();
    assert.deepEqual(await page.evaluate(()=>state.filteredOrders.map(r=>r.id)),['line-1']);
    await page.locator('[data-watch-filter="omega"]').click();
    assert.deepEqual(await page.evaluate(()=>state.filteredOrders.map(r=>r.id)),['line-4']);
    await page.locator('[data-watch-filter="all"]').click();
    assert.equal(await page.evaluate(()=>state.filteredOrders.length),5);
    await page.locator('[data-watch-filter="all"]').click();
    await expect(page.locator('.buyer-order-card')).toHaveCount(7);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
});

for(const width of [320,390,1366])test('personal Latest found stays mine after jumping to a teammate at '+width+'px',async t=>{
  const page=await open(t,{width});
  await page.evaluate(()=>{
    state.orderTaskAssignees=[{user_id:'coworker',display_name:'Alex Rivera',email:'alex@example.test'}];
    const found=(index,user,email,time)=>{state.orders[index].item_search={
      order_line_id:'line-'+index,is_missing:false,updated_by:user,updated_by_email:email,
      updated_at:'2026-12-27T10:'+time+':00Z'};};
    found(0,'worker','worker@example.test','06');
    found(1,null,'WORKER@example.test','03');
    found(2,null,'ALEX@example.test','08');
    found(3,'coworker','alex@example.test','10');
    found(4,null,'team@example.test','09');
    found(5,'coworker','alex@example.test','11');state.orders[5].item_search.is_missing=true;
    found(6,'coworker','alex@example.test','12');state.orders[6].line_status='fulfilled';
    applyOrderFilters();
  });
  const mine=page.locator('#jump-latest-found'), staff=page.locator('#found-by-staff');
  await expect(mine.locator('small')).toContainText('jewelrylover_28');
  await expect(staff).toBeVisible();
  await staff.click();
  const dialog=page.locator('#found-by-dialog');
  await expect(dialog.locator('#found-by-me button')).toHaveCount(1);
  await expect(dialog.locator('#found-by-others button')).toHaveCount(2);
  const alex=dialog.locator('#found-by-others button').first();
  await expect(alex).toContainText('Alex Rivera');
  await expect(alex).toContainText('buyer_3');
  assert.equal(await dialog.evaluate(el=>el.scrollWidth>el.clientWidth),false);
  if(width===390)await dialog.screenshot({path:'test-results/latest-by-staff.png'});
  await alex.click();
  await expect(page.locator('[data-line-id="line-3"]').first()).toBeFocused();
  await expect(mine.locator('small')).toContainText('jewelrylover_28');
  await mine.click();
  await expect(page.locator('[data-line-id="line-0"]').first()).toBeFocused();
  await page.evaluate(()=>{
    state.orders[0].item_search.is_missing=true;
    state.orders[1].item_search=null;
    repaintItemSearch(state.orders.slice(0,2));
  });
  await expect(mine).toBeDisabled();await expect(staff).toBeEnabled();
  await staff.click();
  await expect(dialog.locator('#found-by-me')).toContainText('No finds by you');
  await page.evaluate(()=>{state.orders[3].item_search.is_missing=true;repaintItemSearch([state.orders[3]]);});
  await expect(dialog.locator('button').filter({hasText:'Alex Rivera'})).toContainText('buyer_2');
  await dialog.locator('button').filter({hasText:'Alex Rivera'}).click();
  await expect(page.locator('[data-line-id="line-2"]').first()).toBeFocused();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
});

test('shared batch activity follows each worker across buyer cards, packing, idle and disconnects',async t=>{
  const tabs=new Map(),clients=[];
  async function worker(id,name,width){
    const page=await open(t,{width});
    await page.exposeFunction('batchRpc',async args=>{
      if(args._tab_id){
        if(args._line_id)tabs.set(args._tab_id,{staff_id:id,staff_name:name,seconds_left:75,
          buyer_key:['line-0','line-1'].includes(args._line_id)?'jewelrylover_28':'buyer_'+args._line_id.slice(5)});
        else tabs.delete(args._tab_id);
        for(const peer of clients)if(peer!==page&&!peer.isClosed())await peer.evaluate(()=>window.notifyBatch({kind:'batch_activity'}));
      }
      return {data:Array.from(tabs.values())};
    });
    await page.addScriptTag({url:origin+'/pending-batch-activity.js'});
    await page.evaluate(id=>{
      state.user.id=id;
      window.OGOrderLiveUpdates={subscribe:(_,fn)=>{window.notifyBatch=fn;}};
      const old=supabase.rpc;
      supabase.rpc=(name,args)=>{
        if(name!=='sync_pending_batch_activity')return old(name,args);
        if(window.testOffline)return Promise.resolve({error:{message:'offline'}});
        return batchRpc(args);
      };
      const set=window.setInterval;
      window.setInterval=(fn,ms)=>{if(ms===5000)window.batchTick=fn;else return set(fn,ms);};
      OGPendingBatches.start();
      window.setInterval=set;
      const now=Date.now;
      window.timeOffset=0;
      Date.now=()=>now()+timeOffset;
    },id);
    clients.push(page);
    return page;
  }
  const phone=await worker('alex','Alex',390),desktop=await worker('jordan','Jordan',1440);
  const card=(p,key='jewelrylover_28')=>p.locator('.buyer-order-card[data-buyer-key="'+key+'"]');
  const badge=(p,key)=>card(p,key).locator('[data-batch-activity]');
  const toggle=(p,key)=>card(p,key).locator('[data-buyer-expand-key]').first();
  assert.equal(tabs.size,0,'loading the queue should not publish any batch');
  await toggle(phone).click();
  await expect(badge(phone)).toContainText('Working now · You');
  await expect(badge(desktop)).toContainText('Alex');
  await expect(badge(desktop,'buyer_2')).toBeHidden();
  await expect(toggle(desktop)).toHaveAttribute('aria-expanded','false');
  await toggle(desktop).click();
  await expect(badge(phone)).toContainText('You, Jordan');
  await expect(badge(desktop)).toContainText('You, Alex');
  await phone.evaluate(()=>{renderOrders();window.keepRow=document.querySelector('[data-line-id="line-0"]');});
  await expect(badge(phone)).toContainText('You, Jordan');
  await phone.locator('.buyer-order-card[data-buyer-key="jewelrylover_28"] .buyer-card-head').screenshot({path:'test-results/batch-active-mobile.png'});
  await toggle(desktop,'buyer_2').click();
  await expect(badge(phone,'buyer_2')).toContainText('Jordan');
  await expect(badge(phone)).not.toContainText('Jordan');
  assert.equal(await phone.evaluate(()=>keepRow===document.querySelector('[data-line-id="line-0"]')),true);
  await badge(phone).getByRole('button',{name:'Step away'}).click();
  await expect(badge(desktop)).toBeHidden();
  await expect(toggle(phone)).toHaveAttribute('aria-expanded','true');
  await phone.evaluate(()=>selectOrderLine('line-1'));
  await expect(phone.locator('#packing-batch-activity')).toContainText('Working now · You');
  await expect(badge(desktop)).toContainText('Alex');
  await phone.locator('#close-mobile-order-detail').click();
  await expect(badge(desktop)).toBeHidden();
  await toggle(desktop,'buyer_2').click();
  await expect(badge(phone,'buyer_2')).toBeHidden();
  await desktop.evaluate(()=>selectOrderLine('line-2'));
  await expect(badge(phone,'buyer_2')).toContainText('Jordan');
  await phone.evaluate(()=>{
    state.orders[2].item_search={is_missing:false,updated_by:'jordan',updated_by_email:'jordan@example.test',updated_at:new Date().toISOString()};
    repaintItemSearch([state.orders[2]]);
  });
  await phone.locator('#found-by-staff').click();
  await phone.locator('#found-by-others [data-finder="id:jordan"]').click();
  await expect(phone.locator('[data-line-id="line-2"]').first()).toBeFocused();
  await expect(badge(phone,'buyer_2')).toHaveText('Working now · Jordan');
  assert.equal(tabs.size,1,'looking up a teammate does not join their batch');
  await desktop.evaluate(()=>{timeOffset+=181000;batchTick();});
  await expect(badge(phone,'buyer_2')).toBeHidden();
  await phone.evaluate(()=>{OGPendingBatches.activate('buyer_3');});
  await expect(badge(desktop,'buyer_3')).toContainText('Alex');
  await desktop.evaluate(()=>{window.testOffline=true;timeOffset+=76000;batchTick();});
  await expect(badge(desktop,'buyer_3')).toBeHidden();
  await expect(desktop.locator('#batch-activity-status')).toBeVisible();
  await desktop.evaluate(()=>{window.testOffline=false;window.notifyBatch({kind:'reconnected'});});
  await expect(badge(desktop,'buyer_3')).toContainText('Alex');
  await phone.evaluate(()=>{state.orders[3].line_status='fulfilled';applyOrderFilters();});
  await expect(badge(desktop,'buyer_3')).toBeHidden();
  assert.equal(tabs.size,0);
  for(const p of clients)assert.deepEqual(await p.evaluate(()=>databaseWrites),[]);
});

async function openWorkingNow(t,width){
  const page=await open(t,{width});
  await page.addScriptTag({url:origin+'/pending-batch-activity.js'});
  await page.evaluate(()=>{
    const row=(buyer_key,staff_id,staff_name)=>({buyer_key,staff_id,staff_name,seconds_left:75});
    window.liveStaff=[row('jewelrylover_28','alex','Alex Rivera'),row('jewelrylover_28','alex','Alex Rivera'),
      row('jewelrylover_28','jordan','Jordan'),row('buyer_2','alex','Alex Rivera')];
    window.OGOrderLiveUpdates={subscribe:(_,fn)=>{window.updateWorkers=()=>fn({kind:'batch_activity'});}};
    const old=supabase.rpc;
    supabase.rpc=(name,args)=>{
      if(name!=='sync_pending_batch_activity'||args?._tab_id)return old(name,args);
      return window.testOffline?{error:{message:'offline'}}:{data:structuredClone(liveStaff)};
    };
    state.orders[0].total_price=144.55;
    state.orders[0].item_search={is_missing:false,updated_by:'alex',updated_at:'2026-12-27T10:04:00Z'};
    state.orders[1].total_price=800.47;
    state.orders[2].total_price=1890.99;
    applyOrderFilters();
    OGPendingBatches.start();
  });
  await expect(page.locator('#working-now [data-worker-count]')).toHaveText('2');
  return page;
}

for(const width of [320,390,1366])test('Working now lists each worker and full shared batch amount and locates the buyer at '+width+'px',async t=>{
  const page=await openWorkingNow(t,width);
  const button=page.locator('#working-now'),dialog=page.locator('#working-dialog');
  const cards=dialog.locator('.working-batch');
  const alex=dialog.locator('section').filter({hasText:'Alex Rivera'});
  const target=page.locator('.buyer-order-card[data-buyer-key="jewelrylover_28"]');
  await expect(button).toBeVisible();
  await expect(target.locator('.buyer-card-value')).toHaveText('$945.02');
  if(width===390)await page.screenshot({path:'test-results/working-now-page.png'});
  await button.click();
  await expect(dialog.locator('h3')).toHaveCount(2);
  await expect(alex.locator('a')).toHaveCount(2);
  await expect(cards.filter({hasText:'Shared batch'})).toHaveCount(2);
  await expect(cards.filter({hasText:'$945.02'})).toHaveCount(2);
  await expect(alex).toContainText('$1,890.99');
  await expect(alex).toContainText('1 of 2 lines found');
  assert.equal(await dialog.evaluate(el=>el.scrollWidth>el.clientWidth),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await dialog.screenshot({path:'test-results/working-now-'+width+'.png'});
  const search=dialog.locator('#working-search');
  await search.fill('Jordan');
  await expect(cards).toHaveCount(1);
  await search.fill('BUYER_2');
  await expect(cards).toHaveCount(1);
  await search.fill('11-22222-33331');
  await expect(cards).toHaveCount(2);
  await search.fill('absent');
  await expect(dialog).toContainText('No matching');
  await search.fill('');
  await page.evaluate(()=>{state.orders[1].item_search={is_missing:false};repaintItemSearch([state.orders[1]]);});
  await expect(alex).toContainText('2 of 2 lines found');
  await page.evaluate(()=>{liveStaff=liveStaff.filter(person=>person.staff_id!=='jordan');updateWorkers();});
  await expect(dialog.locator('h3')).toHaveCount(1);
  await expect(button.locator('[data-worker-count]')).toHaveText('1');
  await expect(dialog).not.toContainText('Shared batch');
  await alex.locator('[data-working-buyer="jewelrylover_28"]').click();
  await expect(target).toBeFocused();
  await expect(target.locator('[data-buyer-expand-key]')).toHaveAttribute('aria-expanded','true');
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('#fulfillment-workflow')).toBeHidden();
  await page.locator('#found-by-staff').click();
  await page.locator('#working-from-team').click();
  await expect(dialog).toBeVisible();
  await page.evaluate(()=>{liveStaff=[];updateWorkers();});
  await expect(dialog).toContainText('No one is working');
  await expect(cards).toHaveCount(0);
  await page.locator('#working-close').click();
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
});

test('Working now keeps the full amount across filters and opens the exact hidden batch without taking it over',async t=>{
  const page=await openWorkingNow(t,390);
  await page.locator('#order-search').fill('buyer_3');
  await page.locator('#working-now').click();
  const hidden=page.locator('#working-list [data-working-user="alex"][data-working-buyer="jewelrylover_28"]');
  await expect(hidden).toContainText('$945.02');
  await expect(hidden).toHaveAttribute('target','_blank');
  const href=await hidden.getAttribute('href');
  assert.equal(href,'pending-orders.html#batch=jewelrylover_28');
  const [second]=await Promise.all([page.context().waitForEvent('page',{timeout:7000}),hidden.click()]);
  await second.waitForURL(origin+'/'+href,{timeout:7000});
  for(const file of ['pending-orders.js','pending-batch-activity.js'])await second.addScriptTag({url:origin+'/'+file});
  await second.evaluate(orders=>{
    window.databaseWrites=[];
    window.supabase={rpc:(name,args)=>{databaseWrites.push({name,args});return {data:[]};}};
    state.orders=orders;
    state.orders[2].order.buyer_username='jewelrylover_280';
    state.orders[2].searchText+=' jewelrylover_280';
    for(const line of state.orders){
      state.queueVideoReceiptLoadedOrderIds.add(line.order_id);
      state.sharedOrderNoteHistory.set(line.order_id,{data:{tasks:[],events:[]}});
    }
    watchQueueCompletionPhotos=watchQueueShippingLabels=scheduleQueueVideoReceiptEvidenceHydration=()=>{};
    hydrateBuyerGroupNotes=async()=>{};
    OGPendingBatches.openLinkedBatch();
  },await page.evaluate(()=>state.orders));
  await expect(second.locator('.buyer-order-card')).toHaveCount(1);
  await expect(second.locator('.buyer-order-card[data-buyer-key="jewelrylover_28"]')).toBeFocused();
  await expect(second.locator('[data-buyer-expand-key]')).toHaveAttribute('aria-expanded','true');
  assert.deepEqual(await second.evaluate(()=>databaseWrites),[]);
  await second.close();
  await expect(page.locator('#order-search')).toHaveValue('buyer_3');
  await page.evaluate(()=>{
    state.orders[1].line_status='fulfilled';
    state.orders[2].sold_for=null;state.orders[2].total_price=null;
    applyOrderFilters();
  });
  await expect(hidden).toContainText('$144.55');
  await expect(page.locator('[data-working-buyer="buyer_2"]')).toContainText('Total unavailable');
  await page.evaluate(()=>{window.testOffline=true;updateWorkers();});
  await expect(page.locator('#working-status')).toContainText('unavailable');
  await expect(page.locator('#working-list a')).toHaveCount(0);
  await page.evaluate(()=>{window.testOffline=false;updateWorkers();});
  await expect(hidden).toContainText('$144.55');
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
});

test('Working now protects staged packing and counts a shared batch only once per person',async t=>{
  const page=await openWorkingNow(t,390);
  await page.evaluate(()=>{
    state.activeBuyerKey='buyer_3';
    state.selectedLine=state.orders[3];
    state.stagedFulfillments.set('line-3',{line:state.orders[3],mode:'without_inventory',qty:1});
    state.orders[2].raw_payload={line:{total:{currency:'EUR',value:'89'}}};
    liveStaff.push({...liveStaff[0],staff_id:'worker',staff_name:'Sky'});
    liveStaff.push({...liveStaff[0],staff_id:'worker',staff_name:'Sky'});
    updateWorkers();
  });
  await page.locator('#found-by-staff').click();
  await page.locator('#working-from-team').click();
  await expect(page.locator('#working-list')).toContainText('Sky (you)');
  await expect(page.locator('[data-working-user="worker"]')).toHaveCount(1);
  await expect(page.locator('[data-working-buyer="buyer_2"]')).toContainText('Total unavailable');
  const alex=page.locator('#working-list [data-working-user="alex"]').first();
  await expect(alex).toHaveAttribute('target','_blank');
  await page.locator('#working-close').click();
  assert.deepEqual(await page.evaluate(()=>[state.selectedLine.id,...state.stagedFulfillments.keys()]),['line-3','line-3']);
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
});

test('Working now can read an open batch while looking at Fulfilled without changing that queue',async t=>{
  const page=await openWorkingNow(t,390);
  await page.evaluate(()=>{
    const pending=structuredClone(state.orders);
    state.orders=state.orders.filter(l=>l.id==='line-7');
    state.orders[0].line_status='fulfilled';
    document.getElementById('order-status-filter').value='fulfilled';
    fetchOrderLineQueue=async status=>status==='pending'?pending:[];
    applyOrderFilters();
  });
  await page.locator('#working-now').click();
  await expect(page.locator('#working-list')).toContainText('$945.02');
  await expect(page.locator('#working-list')).toContainText('$1,890.99');
  await expect(page.locator('#order-status-filter')).toHaveValue('fulfilled');
  assert.deepEqual(await page.evaluate(()=>state.orders.map(o=>o.id)),['line-7']);
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
});

async function openFoundWatches(t){
  const page=await open(t,{width:390});
  for(const file of ['pending-watch-details.js','pending-watch-flags.js','pending-work-queue.js'])await page.addScriptTag({url:origin+'/'+file});
  await page.evaluate(async()=>{
    state.orders[0].item_title='Watch with receipt screenshot';
    state.orders[1].item_title='Another watch from the same buyer';
    const fallback=supabase.rpc;
    let holds=[];
    window.mockWatches={};window.mockUploads={};
    supabase.from=table=>table==='order_line_watch_flags'
      ? {select:()=>({in:async()=>({data:Object.values(mockWatches)})})}
      : {select:()=>({in:()=>({is:()=>({order:async()=>({data:[]})})})})};
    supabase.storage={from:bucket=>({
      upload:async(path,blob)=>{
        if(bucket!=='order-evidence-photos'||blob.type!=='image/jpeg'||mockUploads[path])throw Error('Unexpected upload');
        if(window.failUpload&&/\/2-of-/.test(path))return {error:{message:'Upload failed'}};
        mockUploads[path]=URL.createObjectURL(blob);
        return {data:{path}};
      },createSignedUrl:async path=>({data:{signedUrl:mockUploads[path]}})
    })};
    supabase.rpc=(name,args)=>{
      if(name==='list_pending_order_work')return {range:async()=>({data:holds})};
      const id=args?._order_line_id, item_search={order_line_id:id,is_missing:args?._is_missing??false,updated_at:new Date().toISOString()};
      if(name==='set_pending_order_item_missing')return {data:item_search};
      if(name==='set_order_line_watch_brand')return {data:mockWatches[id]={order_line_id:id,is_watch:true,brand:args._brand,revision:1}};
      if(name==='create_pending_order_work'&&args._kind==='watch_missing'){
        holds=[{id:args._id,kind:'watch_missing',buyer_key:getBuyerKey(state.orders[0]),line_ids:args._line_ids,active:true,revision:1}];
        return {data:args._id};
      }
      if(name==='record_pending_watch'){
        const prev=mockWatches[id];
        if(!prev?.watch_serial&&!prev?.watch_model&&!prev?.watch_photo_paths){
          if(!args._photo_paths&&!args._model&&!args._serial)return {data:{needs_details:true}};
          mockWatches[id]={order_line_id:id,is_watch:true,brand:args._brand||prev.brand,revision:2,
            watch_serial:args._serial,watch_model:args._model,watch_photo_paths:args._photo_paths};
          databaseWrites.push(args);
        }
        const watch=mockWatches[id];
        if(args._action==='watch_found')holds=holds.filter(h=>h.id!==args._work_id);
        if(args._action==='cgl'){
          const reason='Pending CGL · '+(watch.watch_photo_paths?'Serial number not visible':'Serial number '+watch.watch_serial);
          holds.push({id:args._work_id,kind:'cgl',reason,buyer_key:getBuyerKey(state.orders[0]),line_ids:[id],active:true,revision:1});
        }
        return {data:{watch,item_search,work_id:args._work_id}};
      }
      return fallback(name,args);
    };
    OGPendingWork.start();await OGPendingWork.load(state.orders,{paint:false});await OGOrderWatches.load();OGOrderWatches.start();applyOrderFilters();
  });
  const toggle=page.locator('.buyer-order-card').filter({hasText:/jewelrylover_28/i}).first().locator('[data-buyer-expand-key]').first();
  const expand=async()=>{if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();};
  await expand();
  const first=page.locator('[data-line-id="line-0"]'),second=page.locator('[data-line-id="line-1"]');
  const identify=page.locator('#pending-cgl-dialog'),brand=page.locator('[data-watch-choice="rolex"]');
  const choose=async()=>{await first.locator('[data-watch-toggle]').click();await brand.click();};
  const testPhoto=async name=>{
    const png=await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]);
    return {name,mimeType:'image/png',buffer:Buffer.from(png,'base64')};
  };
  return {page,first,second,identify,choose,brand,expand,testPhoto};
}

test('found watch before brand prompts on brand, preserves cancel and reuses the serial for CGL',async t=>{
  const {page,first,identify,choose,brand}=await openFoundWatches(t);
  await first.locator('[data-item-found]').click();
  await expect(first.locator('[data-item-found]')).toHaveAttribute('aria-pressed','true');
  await expect(identify).toBeHidden();
  await choose();await expect(identify).toBeVisible();
  await page.locator('#pending-cgl-cancel').click();
  await expect(brand).toBeEnabled();assert.deepEqual(await page.evaluate(()=>mockWatches),{});
  await brand.click();await identify.getByLabel('Serial number').fill('R750509');
  await page.locator('#pending-cgl-submit').click();await expect(identify).toBeHidden();
  await expect(first).toContainText('R750509');
  await first.locator('[data-work-cgl-add]').click();
  await expect(page.locator('[data-work-view="waiting"] [data-work-count]')).toHaveText('1');
  await expect(identify).toBeHidden();
  await page.locator('#pending-work-cgl').click();
  await page.locator('#pending-cgl-search').fill('750509');
  await expect(page.locator('.pending-work-summary')).toContainText('R750509');
  assert.equal(await page.evaluate(()=>databaseWrites.length),1);
});

for(const count of [2,3])test(count+' watch photos from camera and gallery replace numbers on found, independent of screenshots',async t=>{
  const {page,first,second,identify,choose,expand,testPhoto}=await openFoundWatches(t);
  await choose();await expect(first.locator('[data-watch-toggle]')).toContainText('Rolex');
  await first.locator('[data-item-search]').click();
  await expect(first.locator('[data-item-search]')).toHaveAttribute('aria-pressed','true');
  await expect(identify).toBeHidden();
  await first.locator('[data-item-found]').click();
  await expect(identify).toBeVisible();
  await expect(page.locator('#watch-camera')).toHaveAttribute('capture','environment');
  await expect(page.locator('#watch-file')).not.toHaveAttribute('capture','environment');
  const pick=async (button,files)=>{
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.locator(button).click()]);
    await picker.setFiles(files);
  };
  const front=await testPhoto('front.png'), back=await testPhoto('back.png'), side=await testPhoto('side.png');
  const preview=page.locator('#watch-photo-preview img');
  await pick('#watch-choose-photo',[front,back,side,await testPhoto('extra.png')]);
  await expect(identify.getByRole('status')).toContainText('Use up to 3 photos');
  await expect(preview).toHaveCount(0);
  await pick('#watch-choose-photo',[front,back,side]);await expect(preview).toHaveCount(3);
  await page.locator('#pending-cgl-cancel').click();
  await expect(first.locator('[data-item-found]')).toHaveAttribute('aria-pressed','false');
  assert.deepEqual(await page.evaluate(()=>Object.keys(mockUploads)),[]);
  await first.locator('[data-item-found]').click();await expect(preview).toHaveCount(0);
  await pick('#watch-take-photo',front);await expect(preview).toHaveCount(1);
  await pick('#watch-choose-photo',back);await expect(preview).toHaveCount(2);
  await expect(page.locator('#watch-take-photo')).toBeEnabled();
  await pick('#watch-take-photo',side);await expect(preview).toHaveCount(3);
  await expect(page.locator('#watch-take-photo')).toBeDisabled();
  await expect(page.locator('#watch-choose-photo')).toBeDisabled();
  await identify.getByRole('button',{name:'Remove photo 2'}).click();await expect(preview).toHaveCount(2);
  await expect(page.locator('#watch-choose-photo')).toBeEnabled();
  if(count===3)await pick('#watch-choose-photo',back);
  await expect(preview).toHaveCount(count);
  assert.equal(await identify.evaluate(el=>el.scrollWidth>el.clientWidth),false);
  assert.equal(await preview.evaluateAll(images=>new Set(images.map(i=>i.offsetTop)).size),1);
  await identify.screenshot({path:'test-results/watch-photos-'+count+'-mobile.png'});
  await page.evaluate(()=>{window.failUpload=true;});
  await page.locator('#pending-cgl-submit').click();await expect(identify.getByRole('status')).toContainText('Upload failed');
  assert.equal(await page.evaluate(()=>state.orders[0].item_search.is_missing),true);
  await page.evaluate(()=>{window.failUpload=false;});
  await page.locator('#pending-cgl-submit').click();
  await expect(first.locator('[data-item-found]')).toHaveAttribute('aria-pressed','true');
  await expect(second.locator('[data-watch-photo]')).toHaveCount(0);
  const paths=await page.evaluate(()=>Object.keys(mockUploads));
  assert.equal(paths.length,count);
  assert.match(paths[0],/^watch-identification\/line-0\/[a-f0-9-]+\/1-of-[23]\.jpg$/);
  for(let i=0;i<count;i++)assert.equal(paths[i],paths[0].replace(/1-of-\d/,(i+1)+'-of-'+count));
  const photos=page.locator('#pending-work-photo');
  await expect(photos).toContainText('Serial number not visible 1');
  await photos.click();await expand();
  await expect(second).toHaveCount(0);
  await first.locator('[data-watch-photo]').click();
  await expect(page.locator('#watch-photo-images img')).toHaveCount(count);
  await page.locator('#watch-photo-close').click();
  await first.locator('[data-work-cgl-add]').click();
  await expect(page.locator('[data-work-view="waiting"] [data-work-count]')).toHaveText('1');
  await expect(identify).toBeHidden();
  await page.locator('#pending-work-cgl').click();
  await expect(photos).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#pending-work-cgl')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.pending-work-summary [data-watch-photo]')).toHaveCount(1);
  await expect(second).toHaveCount(0);
  assert.equal(await page.evaluate(()=>databaseWrites.length),1);
});

test('watch photos are also accepted when clearing the separate missing-watch alert',async t=>{
  const {page,first,identify,choose,expand,testPhoto}=await openFoundWatches(t);
  await choose();await first.locator('[data-work-missing-add]').click();
  await expect(page.locator('[data-work-view="waiting"] [data-work-count]')).toHaveText('1');
  await expect(identify).toBeHidden();
  await page.locator('#pending-work-missing').click();await expand();
  await first.locator('[data-work-missing-manage]').click();
  await page.locator('[id^="found-"][type="checkbox"]').check();
  await page.locator('[data-work-found]').click();
  await expect(identify).toBeVisible();
  await page.locator('#watch-file').setInputFiles(await testPhoto('watch.png'));
  await expect(page.locator('#watch-photo-preview img')).toHaveCount(1);
  await page.locator('#pending-cgl-submit').click();
  await expect(page.locator('#pending-work-dialog')).toBeHidden();
  await expect(page.locator('#pending-work-photo span')).toHaveText('1');
  assert.equal(await page.evaluate(()=>databaseWrites[0]._action),'watch_found');
  await page.locator('#pending-work-photo').click();await expand();
  await first.locator('[data-watch-photo]').click();
  await expect(page.locator('#watch-photo-images img')).toHaveCount(1);
});

for(const width of [390,1440])test('missing CGL accepts a model or serial on the selected watch at '+width+'px',async t=>{
  const page=await open(t,{width});
  for(const file of ['pending-watch-details.js','pending-watch-flags.js','pending-work-queue.js'])await page.addScriptTag({url:origin+'/'+file});
  await page.evaluate(async()=>{
    state.orders[0].item_title='Cartier Santos watch';
    state.orders[1].item_title='Second watch';
    const fallback=supabase.rpc;
    let holds=[];
    supabase.from=table=>table==='order_line_watch_flags'
      ? {select:()=>({in:async()=>({data:state.orders.slice(0,2).map(row=>({order_line_id:row.id,is_watch:true,brand:'cartier',revision:1}))})})}
      : {select:()=>({in:()=>({is:()=>({order:async()=>({data:[]})})})})};
    supabase.rpc=(name,args)=>{
      if(name==='list_pending_order_work')return {range:async()=>({data:holds})};
      if(name==='record_pending_watch'&&args._action==='cgl'){
        if(!args._model&&!args._serial)return {data:{needs_details:true}};
        databaseWrites.push(args);
        if(window.failNextCgl){window.failNextCgl=false;return {error:{message:'Offline'}};}
        const watch={order_line_id:args._order_line_id,is_watch:true,brand:'cartier',revision:2,watch_model:args._model,watch_serial:args._serial};
        const reason='Pending CGL · '+(args._model?'Model number '+args._model:'Serial number '+args._serial);
        holds=[{id:args._work_id,kind:'cgl',reason,buyer_key:getBuyerKey(state.orders[0]),line_ids:[args._order_line_id],active:true,revision:1}];
        return {data:{watch,work_id:args._work_id}};
      }
      return fallback(name,args);
    };
    OGPendingWork.start();await OGPendingWork.load(state.orders,{paint:false});await OGOrderWatches.load();applyOrderFilters();
  });
  const toggle=page.locator('.buyer-order-card').filter({hasText:/jewelrylover_28/i}).first().locator('[data-buyer-expand-key]').first();
  const expand=async()=>{if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();};
  const first=page.locator('[data-line-id="line-0"]'),second=page.locator('[data-line-id="line-1"]');
  const dialog=page.getByRole('dialog',{name:'Missing CGL'});
  const model=dialog.getByLabel('Model number'),serial=dialog.getByLabel('Serial number');
  const save=dialog.getByRole('button',{name:'Set Pending CGL'});
  await expand();await second.locator('[data-work-cgl-add]').click();
  await expect(dialog).toContainText('Second watch');
  await model.fill('discard');await dialog.getByRole('button',{name:'Cancel'}).click();
  await first.locator('[data-work-cgl-add]').click();
  await expect(dialog).toContainText('Cartier Santos watch');await expect(model).toHaveValue('');
  assert.equal(await dialog.evaluate(el=>el.scrollWidth>el.clientWidth),false);
  if(width===390)await dialog.screenshot({path:'test-results/missing-cgl-mobile.png'});
  await model.fill('   ');await save.click();
  await expect(dialog.getByRole('status')).toContainText('Enter a model number or serial number');
  assert.deepEqual(await page.evaluate(()=>databaseWrites),[]);
  const reference=width===390?'Serial number J 085794 7202':'Model number 001-WSSA/61';
  if(width===390){
    await serial.fill(' J 085794 7202 ');
    await page.evaluate(()=>{window.failNextCgl=true;});
    await save.click();await expect(dialog.getByRole('status')).toContainText('Offline');
    await expect(serial).toHaveValue(' J 085794 7202 ');
    await save.click();
  }else{
    await model.fill(' 001-WSSA/61 ');await model.press('Enter');
  }
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-work-view="waiting"] [data-work-count]')).toHaveText('1');
  const writes=await page.evaluate(()=>databaseWrites);
  assert.equal(writes.length,width===390?2:1);
  assert.equal(new Set(writes.map(r=>r._work_id)).size,1);
  assert.equal(writes[0]._order_line_id,'line-0');
  assert.deepEqual([writes[0]._serial,writes[0]._model],width===390?['J 085794 7202',null]:[null,'001-WSSA/61']);
  await expect(page.locator('[data-work-undo]')).toBeVisible();
  await page.locator('[data-work-dismiss]').click();
  await page.evaluate(async()=>{OGPendingWork.reset();await OGPendingWork.load();});
  await page.locator('#pending-work-cgl').click();
  await expect(page.locator('#pending-work-cgl span')).toHaveText('1');
  await expect(page.locator('.pending-work-summary')).toContainText(reference);
  const lookup=page.getByLabel('Find a pending CGL');
  const number=width===390?'j08579-47202':'001 wssa61';
  await lookup.fill('unmatched');
  await expect(page.locator('.buyer-order-card')).toHaveCount(0);
  await expect(page.locator('#pending-cgl-results')).toContainText('No matching watches');
  await lookup.fill(number);
  await expect(page.locator('#pending-work-cgl')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.pending-work-summary mark')).toHaveText(reference);
  await expect(page.locator('#pending-cgl-results')).toHaveText('1 matching watch · 1 buyer');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(width===390)await page.locator('.queue-work').screenshot({path:'test-results/pending-cgl-search-mobile.png'});
  await page.locator('#pending-cgl-clear').click();await expect(lookup).toHaveValue('');
  await page.locator('#pending-work-cgl').click();await expect(lookup).toBeHidden();
  await page.locator('#order-search').fill(number);
  await expect(page.locator('.buyer-order-card')).toHaveCount(1);
  await expect(page.locator('.pending-work-summary')).toContainText(reference);
  await page.locator('#order-search').fill('');
  await page.locator(width===390?'#pending-work-cgl':'#summary-cgl-button').click();
  await expect(lookup).toBeVisible();
  await expand();await expect(first.locator('.pending-cgl-reference')).toHaveText(reference);
  await expect(second.locator('[data-work-cgl-add]')).toBeVisible();await expect(second).not.toContainText(reference);
  await first.locator('[data-work-cgl-manage]').click();
  await expect(page.locator('#pending-work-existing')).toContainText(reference);
});

for(const width of [390,1440])test('CGL remake quick reason, custom reason, filtering and completion at '+width+'px',async t=>{
  const page=await open(t,{width});
  for(const file of ['pending-watch-flags.js','pending-work-queue.js'])await page.addScriptTag({url:origin+'/'+file});
  await page.evaluate(async()=>{
    const fallback=supabase.rpc;
    let holds=[];
    supabase.from=()=>({select:()=>({in:async()=>({data:[]})})});
    supabase.rpc=(name,args)=>{
      if(name==='list_pending_order_work')return {range:async()=>({data:holds})};
      if(name==='create_pending_order_work'&&args._kind==='cgl_remake'){
        databaseWrites.push(args);
        holds=[{id:args._id,kind:args._kind,reason:args._reason,buyer_key:getBuyerKey(state.orders[0]),line_ids:args._line_ids,active:true,revision:1}];
        return Promise.resolve({data:args._id});
      }
      if(name==='release_pending_order_work'&&args._reason==='CGL remake complete'&&args._id===holds[0].id&&args._expected_revision===1){
        holds=[];return Promise.resolve({data:null});
      }
      return fallback(name,args);
    };
    OGPendingWork.start();await OGPendingWork.load(state.orders,{paint:false});await OGOrderWatches.load();applyOrderFilters();
  });
  const line=page.locator('[data-line-id="line-0"]');
  const toggle=page.locator('.buyer-order-card').filter({hasText:/jewelrylover_28/i}).first().locator('[data-buyer-expand-key]').first();
  const expand=async()=>{if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();};
  const prefix=width===390?'#phone-summary-':'#summary-';
  const dialog=page.locator('#cgl-remake-dialog');
  const reason=width===390?'Bracelet changed during show':'Other · Change <dial> & crown';
  await expand();await line.getByRole('button',{name:'CGL remake',exact:true}).click();
  await expect(dialog).toBeVisible();
  if(width===390){
    await dialog.screenshot({path:'test-results/cgl-remake-mobile.png'});
    await dialog.getByText(reason,{exact:true}).click();
  }else{
    await dialog.getByRole('button',{name:'Other'}).click();
    await dialog.locator('textarea').fill('   ');
    await dialog.getByText('Save remake request').click();
    await expect(dialog).toContainText('Enter a reason');
    await dialog.locator('textarea').fill(' Change <dial> & crown ');
    await dialog.getByText('Save remake request').click();
  }
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(prefix+'cgl-remake')).toHaveText('1');
  await expect(page.locator('#pending-work-remake span')).toHaveText('1');
  assert.deepEqual(await page.evaluate(()=>databaseWrites.map(r=>[r._line_ids,r._reason])),[[['line-0'],reason]]);
  await page.locator(prefix+'remake-button').click();
  await expect(page.locator('#pending-work-remake')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.pending-work-summary')).toContainText(reason);
  await expect(page.locator('.pending-work-summary')).toContainText('11-22222-33330');
  assert.deepEqual(await page.evaluate(()=>state.filteredOrders.map(r=>r.id)),['line-0']);
  await expand();await expect(line.locator('.remake-reason')).toContainText(reason);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await line.getByRole('button',{name:'Remake complete'}).click();
  await expect(page.locator(prefix+'cgl-remake')).toHaveText('0');
  assert.equal(await page.evaluate(()=>state.orders[0].line_status),'pending');
});

for(const width of [390,1440])test('missing box, Omega and box found on '+width+'px screens',async t=>{
  const page=await open(t,{width});
  for(const file of ['pending-watch-flags.js','pending-work-queue.js']) await page.addScriptTag({url:origin+'/'+file});
  await page.evaluate(async()=>{
    const fallback=supabase.rpc;
    let boxes=[];
    supabase.from=()=>({select:()=>({in:async()=>({data:[]})})});
    supabase.rpc=(name,args)=>{
      if(name==='list_pending_order_work')return{range:async()=>({data:boxes})};
      if(name==='set_order_line_watch_brand')return Promise.resolve({data:{order_line_id:args._order_line_id,is_watch:true,brand:args._brand,revision:1}});
      if(name==='create_pending_order_work'){
        boxes=[{id:args._id,kind:args._kind,buyer_key:getBuyerKey(state.orders[0]),line_ids:args._line_ids,revision:1,active:true}];
        return Promise.resolve({data:args._id});
      }
      if(name==='release_pending_order_work'&&args._reason==='Box found'&&boxes[0].id===args._id&&args._expected_revision===1){
        boxes=[];return Promise.resolve({data:null});
      }
      return fallback(name,args);
    };
    OGPendingWork.start();await OGPendingWork.load(state.orders,{paint:false});await OGOrderWatches.load();OGOrderWatches.start();applyOrderFilters();
  });
  const line=page.locator('[data-line-id="line-0"]');
  const expand=async()=>{
    const toggle=page.locator('.buyer-order-card').filter({hasText:/jewelrylover_28/i}).first().locator('[data-buyer-expand-key]').first();
    if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
  };
  await expand();
  await line.locator('[data-watch-toggle]').click();
  await page.locator('[data-watch-choice="omega"]').click();
  await expect(line.locator('[data-watch-toggle]')).toContainText('Omega');
  await line.getByRole('button',{name:'Missing box',exact:true}).click();
  const prefix=width===390?'#phone-summary-':'#summary-';
  await expect(page.locator(prefix+'missing-boxes')).toHaveText('1');
  await page.locator(prefix+'boxes-button').click();
  await expect(page.locator('.pending-work-badges')).toContainText('Missing box');
  assert.deepEqual(await page.evaluate(()=>state.filteredOrders.map(r=>r.id)),['line-0']);
  await expand();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await line.getByRole('button',{name:'Box found',exact:true}).click();
  await expect(page.locator(prefix+'missing-boxes')).toHaveText('0');
  assert.equal(await page.evaluate(()=>OGOrderWatches.matches(state.orders[0],'omega')),true);
  assert.equal(await page.evaluate(()=>state.orders[0].line_status),'pending');
});
