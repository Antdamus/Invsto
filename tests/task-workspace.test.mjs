import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test, before, after} from 'node:test';
import {chromium, webkit, expect} from '@playwright/test';

let server, browser, browserServer, origin;
const root = new URL('../', import.meta.url);
before(async () => {
  server = createServer(async (req, res) => {
    const name = new URL(req.url, 'http://localhost').pathname.slice(1);
    if (!/^[\w./-]+$/.test(name) || name.includes('..')) return res.writeHead(404).end();
    try {
      let body = await readFile(new URL(name, root));
      if (name.endsWith('.html')) body = body.toString().replace(/<script\b[\s\S]*?<\/script>/gi, '');
      res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html');
      res.end(body);
    } catch {res.writeHead(404).end();}
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browserServer = await (process.env.INVSTO_ITEM_BROWSER === 'webkit' ? webkit : chromium).launchServer();
  browser = await (process.env.INVSTO_ITEM_BROWSER === 'webkit' ? webkit : chromium).connect(browserServer.wsEndpoint());
  await mkdir(new URL('../test-results', import.meta.url), {recursive: true});
});
after(async () => {
  // Windows WebKit occasionally leaves its close transport pending after every
  // context has closed. Stop only the isolated process launched by this suite.
  const timer = setTimeout(() => browserServer?.kill().catch(() => {}), 5000);
  try {await browser?.close(); await browserServer?.close();}
  finally {clearTimeout(timer);}
  await new Promise(resolve => {server.close(resolve); server.closeAllConnections();});
});

async function open(t, width = 390, {admin = true, direct = false, ready = true} = {}) {
  const context = await browser.newContext({viewport: {width, height: 900}, hasTouch: width < 800});
  t.after(() => context.close());
  await context.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(`${origin}/team-tasks.html${direct ? '?taskId=00000000-0000-4000-8000-000000000001' : ''}`);
  await page.addScriptTag({url: `${origin}/task-workflow.js`});
  await page.addScriptTag({url: `${origin}/team-tasks.js`});
  await page.evaluate(({admin, ready, direct}) => {
    window.writes = []; window.readWrites = [];
    window.supabase = {rpc: async (...args) => {(args[0] === 'mark_task_seen' ? readWrites : writes).push(args); return {data: [], error: null};}, from: table => {throw Error('Unexpected DB request: ' + table);}};
    state.user = {id: 'me', email: 'alex@example.test'};
    state.employee = {id: 'me', user_id: 'me', name: 'Alex', role: admin ? 'admin' : 'employee', active: true};
    state.assignees = [{user_id: 'me', name: 'Alex', email: 'alex@example.test', role: 'admin'}, {user_id: 'teammate', name: 'Sandra', email: 'sandra@example.test', role: 'employee'}];
    const today = new Date(); today.setHours(23, 59, 0, 0);
    const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
    state.tasks = Array.from({length: 48}, (_, i) => ({
      id: i === 0 && direct ? '00000000-0000-4000-8000-000000000001' : `task-${i}`, source: 'team', title: i === 0 ? 'Confirm the watch certificate before shipping' : i === 1 ? 'Review the bracelet photos' : `Follow up on ${String(i).padStart(2, '0')}`,
      description: 'Check the certificate matches the serial number. Add a clear photo before packing.',
      latest_note: i === 0 ? 'The certificate is still missing. Sandra has the watch ready.\nWaiting for the matching card before this can ship.' : 'The item is ready for review. Please check the photos and confirm the next step.',
      assigned_to_user_id: i % 2 ? 'teammate' : 'me', assigned_to_email: i % 2 ? 'sandra@example.test' : 'alex@example.test',
      created_by: 'me', created_by_email: 'alex@example.test', task_type: 'shipping', metadata: {},
      status: i === 1 ? 'completed_by_employee' : i === 2 ? 'blocked' : 'in_progress', priority: i === 0 ? 'urgent' : 'normal',
      due_at: i === 0 ? yesterday.toISOString() : i === 3 ? today.toISOString() : '',
      created_at: '2026-10-05T10:00:00Z', updated_at: '2026-10-06T13:00:00Z',
    }));
    state.eventsByTask.set('team:task-0', [{id: 'update-0', task_id: 'task-0', action: 'progress', new_status: 'in_progress', notes: 'Certificate is still missing. Sandra has the watch ready. Waiting for the matching card before this can ship.', signed_by_email: 'sandra@example.test', created_at: '2026-10-06T14:00:00Z'}]);
    if (ready) state.tasks.forEach(task => state.taskEvidenceLoads.set(getUnifiedTaskKey(task), {status: 'ready', promise: Promise.resolve()}));
    loadTaskFollowers = async () => [];
    loadCaptureStations = async () => [];
    setupListeners(); renderAssigneeSelect(); updateTaskScopeChrome(); renderTasks();
  }, {admin, ready, direct});
  await page.addScriptTag({url: `${origin}/admin-nav.js`});
  await page.evaluate(admin => OGRoleNavigation.render(admin ? 'admin' : 'worker'), admin);
  return page;
}

for (const width of [320, 390, 430, 768, 1366]) test(`Tasks at ${width}px: readable queue, filters, details, modal and no overflow`, async t => {
  const page = await open(t, width);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(await overflow(), false);
  const card = page.locator('.team-task-card').first();
  if (width < 900) {
    const header = await page.locator('.mobile-header').boundingBox();
    const hero = await page.locator('.team-task-hero').boundingBox();
    assert.ok(hero.y >= header.y + header.height, 'Tasks heading and New task must be below the phone header');
  }
  if ([320, 390, 1366].includes(width)) await page.screenshot({path: `test-results/tasks-${width}-local.png`});
  const cardTop = (await card.boundingBox()).y;
  assert.ok(cardTop < 630, `work visible in the first screen below the inbox and status controls (${cardTop}px)`);
  await expect(page.locator('.team-task-card')).toHaveCount(20);
  await expect(page.locator('.team-task-card-details > *')).toHaveCount(0);
  await expect(card.locator('.team-task-summary-preview')).toContainText('Certificate is still missing');
  await page.getByRole('button', {name: 'Filters', exact: true}).click();
  await expect(page.locator('#task-filters-panel')).toBeVisible();
  assert.equal(await overflow(), false);
  await page.getByRole('button', {name: 'Filters', exact: true}).click();
  await card.locator('[data-team-task-toggle]').click();
  await expect(card.locator('.team-task-card-details')).toBeVisible();
  await card.locator('.team-task-action-menu summary').click();
  await expect(card.locator('[data-team-task-progress]')).toBeVisible();
  assert.equal(await overflow(), false);
  await card.locator('[data-team-task-progress]').click();
  await expect(page.locator('#team-task-modal')).toBeVisible();
  await expect(page.locator('#team-task-note')).toBeVisible();
  assert.equal(await overflow(), false);
  await page.locator('#submit-team-task').focus(); await page.keyboard.press('Tab');
  await expect(page.locator('#close-team-task-modal')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#team-task-modal')).toBeHidden();
  assert.deepEqual(await page.evaluate(() => writes), []);
});

test('search and status filters compose, reset, and page within the selected inbox', async t => {
 const page=await open(t);
 await page.locator('#task-search').fill('matching card');await expect(page.locator('.team-task-card')).toHaveCount(1);
 await page.locator('#task-search').fill('nothing matches 987');
 await page.getByRole('button',{name:'Reset filters',exact:true}).click();
 await expect(page.locator('.team-task-card')).toHaveCount(20);
 await page.locator('#task-load-more').click();await expect(page.locator('.team-task-card')).toHaveCount(24);
 await page.locator('[data-task-focus=overdue]').click();await expect(page.locator('.team-task-card')).toHaveCount(1);
 await page.locator('[data-task-focus=blocked]').click();await expect(page.locator('.team-task-card')).toHaveCount(1);
 await page.locator('[data-task-owner-filter=following]').click();
 await expect(page.locator('[data-task-focus=blocked]')).toHaveAttribute('aria-pressed','false');
 await page.locator('#task-search').fill('Review the bracelet');await expect(page.locator('.team-task-card')).toHaveCount(0);
 await page.locator('[data-task-owner-filter=approvals]').click();await expect(page.locator('.team-task-card')).toHaveCount(1);
 assert.deepEqual(await page.evaluate(()=>writes),[]);
});

test('evidence is loaded only on demand, reused, and detail buttons are keyboard accessible', async t => {
  const page = await open(t, 390, {ready: false});
  await page.evaluate(() => {
    window.mediaReads = [];
    for (const name of ['photos', 'returns', 'receipts', 'events']) mediaReads[name] = 0;
    hydrateReturnComplaintImages = async () => {mediaReads.photos++;};
    hydrateReturnMessages = async () => {mediaReads.returns++;};
    hydrateOrderVideoReceiptEvidence = async () => {mediaReads.receipts++;};
    hydrateEventPhotoUrls = async () => {mediaReads.events++;};
  });
  const toggle = page.locator('[data-team-task-toggle="team:task-0"]');
  await toggle.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('[data-task-next="complete"]')).toBeVisible();
  await expect(page.locator('#task-details-team-task-0')).toBeVisible();
  assert.deepEqual(await page.evaluate(() => ({...mediaReads})), {photos: 1, returns: 1, receipts: 1, events: 1});
  await toggle.click(); await toggle.click();
  assert.deepEqual(await page.evaluate(() => ({...mediaReads})), {photos: 1, returns: 1, receipts: 1, events: 1});
  assert.deepEqual(await page.evaluate(() => writes), []);
});

test('deep links retain the requested task regardless of filters and give a way back', async t => {
  const page = await open(t, 390, {direct: true});
  await expect(page.locator('.team-task-card')).toHaveCount(1);
  await expect(page.locator('#task-back-to-list')).toBeVisible();
  await expect(page.locator('#task-overview')).toBeHidden();
  await page.evaluate(() => {state.taskSearch = 'unrelated'; state.taskFocus = 'review'; renderTasks();});
  await expect(page.locator('.team-task-card')).toHaveCount(1);
});

test('history keeps completed records searchable and excludes active-only overview', async t => {
  const page = await open(t);
  await page.evaluate(() => {
    state.taskView = 'history'; state.tasks = state.tasks.map(task => ({...task, status: 'resolved'}));
    updateTaskScopeChrome(); renderTasks();
  });
  await expect(page.locator('#task-overview')).toBeHidden();
  await page.locator('#task-search').fill('certificate');
  await expect(page.locator('.team-task-card')).toHaveCount(20);
  await page.locator('#task-search').fill('matching card');
  await expect(page.locator('.team-task-card')).toHaveCount(1);
});

test('worker view and admin worker preview preserve permissions', async t => {
  const page = await open(t, 390, {admin: false});
  await page.getByRole('button', {name: 'Filters', exact: true}).click();
  await expect(page.locator('#team-task-scope-control')).toBeHidden();
  await expect(page.locator('[data-task-owner-filter=approvals]')).toBeVisible();
  await page.evaluate(() => {
    state.employee.role = 'admin'; state.viewedWorkerUserId = 'teammate'; updateTaskScopeChrome(); renderTasks();
  });
  await expect(page.locator('#new-team-task')).toBeDisabled();
  await page.locator('[data-team-task-toggle="team:task-3"]').click();
  await expect(page.locator('[data-task-assignment-action]')).toHaveCount(0);
  assert.deepEqual(await page.evaluate(() => writes), []);
  assert.deepEqual(await page.evaluate(() => readWrites), []);
});

test('task content is escaped rather than interpreted as markup', async t => {
  const page = await open(t);
  await page.evaluate(() => {state.tasks[0].title = '<img src=x onerror=alert(1)>'; state.eventsByTask.clear(); state.tasks[0].latest_note = '<script>alert(2)</script>'; renderTasks();});
  await expect(page.locator('.team-task-card').first()).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('.team-task-card img')).toHaveCount(0);
});

test('initial loading renders work without signing or requesting evidence for closed cards', async t => {
  const page = await open(t);
  await page.evaluate(async () => {
    const fixtures = state.tasks;
    window.mediaCalls = 0;
    loadTeamTaskRecords = async () => fixtures;
    loadOrderTaskRecords = async () => [];
    loadReturnTaskRecords = async () => [];
    hydrateTaskLines = async () => {};
    hydrateOrderWorkflowChildren = async () => {};
    loadEventsForTasks = async () => {};
    loadTaskReadStates = async () => {};
    hydrateEventPhotoUrls = async () => {mediaCalls++;};
    hydrateOrderVideoReceiptEvidence = async () => {mediaCalls++;};
    await loadTasks();
  });
  await expect(page.locator('.team-task-card')).toHaveCount(20);
  assert.equal(await page.evaluate(() => mediaCalls), 0);
  await page.locator('[data-team-task-toggle="team:task-0"]').click();
  await expect(page.locator('[data-task-next="complete"]')).toBeVisible();
  assert.equal(await page.evaluate(() => mediaCalls), 2);
});

test('order approval keeps item decisions, evidence and workflow actions on a phone', async t => {
  const page = await open(t, 390);
  await page.evaluate(() => {
    const task = normalizeOrderTask({id: 'review-order', order_id: 'order-1', order_line_ids: ['line-1'], task_type: 'pending_admin_review',
      title: 'Review the gold bracelet for buyer_42', question: 'Confirm the bracelet matches the sale photo.', status: 'ready_for_admin_approval', priority: 'high',
      metadata: {workflow_type: 'pending_order_approval'}, assigned_to_user_id: 'me', assigned_to_email: 'alex@example.test',
      ebay_orders: {order_number: '11-22222-33333', buyer_username: 'buyer_42', buyer_name: 'Test Buyer', status: 'pending', total_price: 125, raw_payload: {orderPaymentStatus: 'PAID'}},
    });
    task.lineDetails = [{id: 'line-1', order_id: 'order-1', item_number: '123456789012', item_title: 'Gold bracelet', quantity: 1, line_status: 'pending', total_price: 125}];
    state.tasks = [task]; state.taskOwnerFilter = 'approvals'; state.taskEvidenceLoads.set('order:review-order', {status: 'ready'}); renderTasks();
    state.eventsByTask.set('order:review-order', [{id: 'evidence-1', action: 'progress', notes: 'Bracelet photographed', photo_attachments: [{bucket: 'team-task-evidence', path: 'bracelet.png', label: 'Bracelet close-up', url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4boAAAAASUVORK5CYII='}]}]);
  });
  await page.locator('[data-team-task-toggle]').click();
  await expect(page.locator('.team-task-card-details')).toContainText('Confirm the bracelet matches');
  await expect(page.locator('.team-task-approval-line').first()).toBeVisible();
  await expect(page.locator('[data-order-workflow-action="assign-shipping"]')).toBeVisible();
  await expect(page.locator('[data-order-workflow-action="send-back-order"]')).toBeVisible();
  await page.getByRole('button', {name: 'Open Bracelet close-up', exact: true}).first().click();
  await expect(page.locator('#team-task-photo-viewer-modal')).toBeVisible();
  await expect(page.locator('#team-task-photo-viewer-image')).toHaveAttribute('alt', 'Bracelet close-up');
  await page.getByRole('button', {name: 'Done', exact: true}).click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({path: 'test-results/tasks-order-review-phone.png'});
  assert.deepEqual(await page.evaluate(() => writes), []);
});

test('saving a progress note retains the existing status-update contract', async t => {
  const page = await open(t, 390);
  await page.locator('[data-team-task-toggle="team:task-0"]').click();
  await page.locator('.team-task-action-menu summary').click();
  await page.locator('[data-team-task-progress="task-0"]').click();
  await page.locator('#team-task-note').fill('Waiting for the matching certificate; recheck tomorrow.');
  await page.locator('#team-task-status-input').selectOption('blocked');
  await page.evaluate(() => { loadTasks = async () => {}; });
  await page.locator('#submit-team-task').click();
  await expect(page.locator('#team-task-modal')).toBeHidden();
  const writes = await page.evaluate(() => window.writes);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], 'respond_team_task');
  assert.equal(writes[0][1]._status, 'blocked');
  assert.equal(writes[0][1]._task_id, 'task-0');
  assert.equal(writes[0][1]._assigned_to_user_id, null);
  assert.match(writes[0][1]._note, /matching certificate/);
});

test('next-action queues are exclusive; completion and informational replies do not inflate my workload', async t => {
 const page=await open(t);
 await page.evaluate(()=>{
   state.assignees.push({user_id:'boss',display_name:'Boss',active:true,role:'admin'});
   const base=state.tasks[0];const task=(id,values)=>({...base,id,title:id,metadata:{},...values});
   state.tasks=[
    task('my work',{assigned_by:'boss',created_by:'boss',created_by_email:'',status:'assigned'}),
    task('my completed work',{assigned_by:'boss',created_by:'boss',created_by_email:'',status:'completed_by_employee'}),
    task('delegated review',{assigned_to_user_id:'teammate',assigned_to_email:'',assigned_by:'me',status:'completed_by_employee'}),
    task('other admin work',{assigned_to_user_id:'boss',assigned_to_email:'',assigned_by:'boss',created_by:'boss',created_by_email:'',status:'waiting_on_admin'}),
    task('delegated active work',{assigned_to_user_id:'teammate',assigned_by:'me',status:'assigned'}),
    task('my decision',{assigned_by:'boss',status:'waiting_on_admin'}),
   ];
   state.eventsByTask.clear();
   state.eventsByTask.set('team:my work',[{action:'commented',signed_by:'me',notes:'Still working.',created_at:new Date().toISOString()}]);
   renderTasks();
 });
 await expect(page.locator('.team-task-card')).toHaveCount(1);
 await expect(page.locator('[data-task-stat=overdue]')).toHaveText('1');
 await expect(page.locator('.team-task-card')).toContainText('my work');
 await page.locator('[data-task-owner-filter=following]').click();await expect(page.locator('.team-task-card')).toHaveCount(2);
 await expect(page.locator('[data-team-task-card="my completed work"] .task-card-owner')).toHaveText('Review: Boss');
 await expect(page.locator('[data-team-task-card="my completed work"]')).not.toContainText('Overdue');
 await page.locator('[data-task-owner-filter=approvals]').click();await expect(page.locator('.team-task-card')).toHaveCount(2);
 await expect(page.locator('[data-task-stat=overdue]')).toHaveText('1');
 await expect(page.locator('#team-task-list')).not.toContainText('other admin work');
 assert.deepEqual(await page.evaluate(()=>writes),[]);
});

test('History is a single section containing finished work from every relationship',async t=>{
 const page=await open(t);
 await page.evaluate(()=>{loadTasks=async()=>{state.tasks=state.tasks.slice(0,2).map(task=>({...task,status:'resolved',resolved_by:'me',assigned_by:'me'}));renderTasks();};});
 await page.getByRole('button',{name:'History',exact:true}).click();
 await expect(page.locator('[data-task-owner-filter=history]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.team-task-card')).toHaveCount(2);
 await expect(page.locator('#team-task-list-title')).toHaveText('History');
 await expect(page.locator('[data-task-view]')).toHaveCount(0);
 await expect(page.locator('#task-overview')).toBeHidden();
});

test('task loading includes delegated and reviewed records and reads beyond one page', async t => {
  const page = await open(t);
  const result = await page.evaluate(async () => {
    const activeFilter = getTaskLoadVisibilityFilter();
    state.taskView = 'history';
    const historyFilter = getTaskLoadVisibilityFilter();
    const pages = [];
    const rows = await readTaskPages({range: async (start, end) => {
      pages.push([start, end]);
      return {data: Array.from({length: Math.min(200, 205 - start)}, (_, i) => ({id: start+i})), error: null};
    }});
    return {activeFilter, historyFilter, pages, length: rows.length};
  });
  assert.match(result.activeFilter, /assigned_by.eq.me/);
  assert.match(result.activeFilter, /or\(assigned_to_user_id.not.is.null,assigned_to_email.not.is.null\)/);
  assert.match(result.activeFilter, /status.in.\(waiting_on_admin,completed_by_employee/);
  assert.match(result.historyFilter, /resolved_by.eq.me/);
  assert.deepEqual(result.pages, [[0,199],[200,399]]);
  assert.equal(result.length, 205);
});

test('order groups have a short summary while retaining all order numbers in detail', async t => {
  const page = await open(t);
  await page.evaluate(() => {
    state.tasks = [{...state.tasks[0], source: 'order', task_type: 'admin_review',
      title: 'Closed order group 01-11111-11111, 02-22222-22222 - buyer_42', buyer_username: 'buyer_42',
      metadata: {source: 'order_history', order_numbers: ['01-11111-11111','02-22222-22222']}}];
    renderTasks();
  });
  await expect(page.locator('.team-task-summary-title-row')).toHaveText('buyer_42 · 2 orders');
  await expect(page.locator('[data-team-task-toggle]')).toHaveAttribute('aria-label', /01-11111-11111, 02-22222-22222/);
});

test('cards show the latest assignment date in both inboxes, with an honest legacy fallback', async t => {
  const page = await open(t);
  await page.evaluate(() => {
    state.tasks = [{...state.tasks[0], assigned_by: 'me', updated_at: '2026-10-07T18:00:00Z'}];
    state.eventsByTask.set('team:task-0', [
      {action: 'assigned', new_assigned_to_user_id: 'me', created_at: '2026-10-05T10:00:00Z'},
      {action: 'progress', notes: 'Followed up', created_at: '2026-10-07T18:00:00Z'},
      {action: 'assigned', new_assigned_to_user_id: 'me', created_at: '2026-10-06T14:30:00Z'},
    ]);
    renderTasks();
  });
  await expect(page.locator('.task-card-assigned time')).toHaveAttribute('datetime', '2026-10-06T14:30:00.000Z');
  await expect(page.locator('.task-card-assigned')).toContainText('Assigned');
  await page.evaluate(()=>{state.tasks[0].assigned_to_user_id='teammate';state.tasks[0].assigned_to_email='sandra@example.test';state.tasks[0].assigned_by='me';state.eventsByTask.get('team:task-0').forEach(event=>{if(event.action==='assigned')event.new_assigned_to_user_id='teammate';});renderTasks();});
  await page.locator('[data-task-owner-filter=following]').click();
  await expect(page.locator('.task-card-assigned time')).toHaveAttribute('datetime', '2026-10-06T14:30:00.000Z');
  await page.evaluate(() => {state.eventsByTask.clear(); renderTasks();});
  await expect(page.locator('.task-card-assigned')).toContainText('Created');
  await expect(page.locator('.task-card-assigned')).toHaveAttribute('title', /Assignment date not recorded/);
});

test('filters have three primary controls and keep team oversight collapsed', async t => {
  const page = await open(t);
  await page.getByRole('button', {name: 'Filters', exact: true}).click();
  const filters = page.locator('#task-filters-panel');
  await expect(filters.getByRole('combobox')).toHaveCount(3);
  await expect(page.locator('#team-task-scope')).toBeHidden();
  await expect(page.getByRole('button', {name: 'Refresh tasks', exact: true})).toHaveCount(1);
  await filters.getByLabel('Source', {exact: true}).selectOption('order');
  await expect(page.locator('.team-task-card')).toHaveCount(0);
  await filters.getByLabel('Read status', {exact: true}).selectOption('unread');
  await expect(page.locator('#task-filter-count')).toHaveText('2');
  await filters.getByRole('button', {name: 'Reset filters', exact: true}).click();
  await expect(filters.getByLabel('Source', {exact: true})).toHaveValue('all');
  await expect(filters.getByLabel('Read status', {exact: true})).toHaveValue('all');
  await expect(page.locator('[data-task-owner-filter=assigned]')).toHaveAttribute('aria-pressed', 'true');
  await filters.getByText('Team oversight', {exact: true}).click();
  await expect(page.locator('#team-task-scope')).toBeVisible();
  await expect(page.locator('#team-task-worker-view')).toBeVisible();
});

async function updateFilterFixture(page) {
  await page.evaluate(() => {
    const base = state.tasks[0];
    state.tasks = ['seen', 'progress', 'reply', 'decision', 'mine', 'unrelated'].map(id => ({...base, id, title: id,
      assigned_to_user_id: id === 'mine' ? 'me' : 'teammate', assigned_by: id === 'unrelated' ? 'other' : 'me',
      created_by: id === 'unrelated' ? 'other' : 'me', created_by_email: '',
      status: id === 'decision' ? 'completed_by_employee' : 'in_progress',
      metadata: id === 'reply' ? {source: 'ebay_conversation_message'} : {},
      created_at: '2026-10-01T10:00:00Z', updated_at: '2026-10-01T10:00:00Z'}));
    state.eventsByTask.clear(); state.taskReadStates.clear(); state.taskEvidenceLoads.clear();
    state.tasks.forEach(task => {
      state.taskReadStates.set(getUnifiedTaskKey(task), {last_seen_at: '2026-10-02T10:00:00Z'});
      state.taskEvidenceLoads.set(getUnifiedTaskKey(task), {status: 'ready'});
    });
    state.eventsByTask.set('team:progress', [{id: 'progress-event', action: 'progress', notes: 'Packing finished', signed_by: 'teammate', created_at: '2026-10-03T10:00:00Z'}]);
    state.eventsByTask.set('team:decision', [{id: 'completion-event', action: 'completed', new_status: 'completed_by_employee', signed_by: 'teammate', created_at: '2026-10-03T10:00:00Z'}]);
    state.notifications = ['one', 'two'].map(id => ({id, source: 'team', task_id: 'reply', recipient_user_id: 'me', notification_type: 'task_progress_update', created_at: '2026-10-03T11:00:00Z'}));
    state.taskReadStates.delete('team:decision');
    loadTasks = async () => renderTasks();
    renderTasks();
  });
}

test('Following counts tasks with unread activity once and filters updates across source and search', async t => {
  const page = await open(t); await updateFilterFixture(page);
  const following = page.locator('[data-task-owner-filter=following]');
  await expect(following.locator('[data-inbox-count]')).toHaveText('3');
  await expect(following.locator('[data-inbox-unread]')).toHaveText('2 new');
  await expect(page.locator('[data-task-owner-filter=approvals] [data-inbox-unread]')).toHaveText('1 new');
  await expect(page.locator('[data-task-owner-filter=assigned] [data-inbox-unread]')).toBeHidden();
  await following.click();
  await expect(page.locator('[data-task-read=unread] [data-update-count]')).toHaveText('2');
  await expect(page.locator('[data-task-read=read] [data-update-count]')).toHaveText('1');
  await page.locator('[data-task-read=unread]').click();
  await expect(page.locator('.team-task-card')).toHaveCount(2);
  await expect(page.locator('#task-read-filter')).toHaveValue('unread');
  await page.locator('[data-task-source=ebay_triage]').click();
  await expect(page.locator('.team-task-card')).toHaveCount(1);
  await expect(page.locator('[data-task-read=all] [data-update-count]')).toHaveText('1');
  await expect(following.locator('[data-inbox-unread]')).toHaveText('2 new');
  await page.locator('[data-task-source=all]').click();
  await page.locator('#task-search').fill('Packing finished');
  await expect(page.locator('.team-task-card')).toHaveCount(1);
  await expect(page.locator('[data-task-read=unread] [data-update-count]')).toHaveText('1');
  await page.locator('#task-search').fill('');
  await page.locator('[data-task-read=read]').click();
  await expect(page.locator('.team-task-card')).toHaveCount(1);
  await expect(page.locator('.team-task-card .task-read-label')).toHaveText('Read');
  assert.deepEqual(await page.evaluate(() => readWrites), []);
});

test('your new assignments and own notes have no updates until someone else responds', async t => {
  const page = await open(t); await updateFilterFixture(page);
  await page.evaluate(() => {
    const base = state.tasks[0];
    state.tasks = ['team', 'order', 'return'].map(source => ({...base, id: `new-${source}`, source,
      title: `New ${source} assignment`, assigned_by: 'me', created_by: 'me',
      status: 'assigned', updated_at: '2026-10-04T10:00:00Z'}));
    state.taskReadStates.clear(); state.eventsByTask.clear(); state.notifications = [];
    state.tasks.forEach(task => {
      state.eventsByTask.set(getUnifiedTaskKey(task), [
        {action: 'created', signed_by: 'me', created_at: task.created_at},
        {action: 'progress', signed_by_email: 'ALEX@example.test', notes: 'My extra instructions', created_at: task.updated_at},
      ]);
      state.taskEvidenceLoads.set(getUnifiedTaskKey(task), {status: 'ready'});
      state.notifications.push({id: `assignment-${task.source}`, source: task.source, task_id: task.id,
        notification_type: 'task_assigned', actor_user_id: 'me', created_at: task.created_at});
    });
    renderTasks();
  });
  await page.locator('[data-task-owner-filter=following]').click();
  await expect(page.locator('[data-task-read=unread] [data-update-count]')).toHaveText('0');
  await expect(page.locator('[data-task-read=read] [data-update-count]')).toHaveText('3');
  await expect(page.locator('.task-read-label')).toHaveText(['No updates', 'No updates', 'No updates']);
  await page.locator('[data-team-task-toggle="team:new-team"]').click();
  const card = page.locator('[data-team-task-card=new-team]');
  await expect(card.locator('.task-read-saved')).toHaveText('No updates');
  assert.deepEqual(await page.evaluate(() => readWrites), [], 'creating and opening tasks must not fake a manual acknowledgment');
  await page.evaluate(() => {
    state.eventsByTask.get('team:new-team').push({action: 'progress', signed_by: 'teammate', notes: 'I have started', created_at: '2026-10-05T10:00:00Z'});
    renderTasks();
  });
  await expect(card.locator('.task-read-label')).toHaveText('Updated');
  await expect(page.locator('[data-task-read=unread] [data-update-count]')).toHaveText('1');
  await card.getByRole('button', {name: 'Mark read', exact: true}).click();
  await expect(card.locator('.task-read-saved')).toHaveText('✓ Read');
  await page.evaluate(() => {
    const future = new Date(Date.now() + 10000).toISOString();
    state.tasks[0].updated_at = future;
    state.eventsByTask.get('team:new-team').push({action: 'progress', signed_by: 'me', notes: 'My own follow-up', created_at: future});
    renderTasks();
  });
  await expect(card.locator('.task-read-label')).toHaveText('Read');
  await page.evaluate(() => {
    state.eventsByTask.get('team:new-team').push({action: 'completed', signed_by: 'teammate', created_at: new Date(Date.now() + 20000).toISOString()});
    renderTasks();
  });
  await expect(card.locator('.task-read-label')).toHaveText('Updated');
  assert.equal(await page.evaluate(() => getTaskReadInfo({id: 'received', source: 'team', created_by: 'someone-else', assigned_to_user_id: 'me'}).status), 'unread', 'incoming assignments must still alert their recipient');
});

test('opening preserves unread updates; only Mark read acknowledges them and keeps details open', async t => {
  const page = await open(t); await updateFilterFixture(page);
  await page.locator('[data-task-owner-filter=following]').click();
  await page.locator('[data-task-read=unread]').click();
  await page.locator('[data-team-task-toggle="team:progress"]').click();
  const card = page.locator('[data-team-task-card=progress]');
  await expect(card.locator('.task-read-label')).toHaveText('Updated');
  await expect(card.locator('.team-task-card-details')).toBeVisible();
  await expect(page.locator('[data-task-owner-filter=following] [data-inbox-unread]')).toHaveText('2 new');
  await expect(page.locator('[data-task-read=unread] [data-update-count]')).toHaveText('2');
  assert.deepEqual(await page.evaluate(() => readWrites), []);
  await card.locator('[data-team-task-toggle]').click();
  await card.locator('[data-team-task-toggle]').click();
  await expect(card.locator('.task-read-label')).toHaveText('Updated');
  assert.deepEqual(await page.evaluate(() => readWrites), []);
  await card.getByRole('button', {name: 'Mark read', exact: true}).click();
  await expect(card.locator('.task-read-label')).toHaveText('Read');
  await expect(card.locator('.task-read-saved')).toHaveText('✓ Read');
  await expect(card.locator('.task-read-saved')).toBeVisible();
  await expect(card.getByRole('button', {name: 'Mark unread', exact: true})).toBeHidden();
  await expect(card.locator('.team-task-card-details')).toBeVisible();
  await expect(page.locator('[data-task-owner-filter=following] [data-inbox-unread]')).toHaveText('1 new');
  await expect(page.locator('[data-task-read=unread] [data-update-count]')).toHaveText('1');
  assert.equal((await page.evaluate(() => readWrites))[0][1]._task_id, 'progress');
  await card.locator('[data-team-task-toggle]').click();
  await expect(card).toHaveCount(0);
  await page.locator('[data-task-read=read]').click();
  await expect(card.locator('.task-read-label')).toHaveText('Read');
  await page.evaluate(() => {
    const notifications = [...state.notifications, {id: 'new-progress', source: 'team', task_id: 'progress', recipient_user_id: 'me', notification_type: 'task_progress_update'}];
    document.dispatchEvent(new CustomEvent('og-task-notifications-changed', {detail: {userId: 'me', notifications, unreadCount: 3}}));
  });
  await expect(card).toHaveCount(0);
  await expect(page.locator('[data-task-owner-filter=following] [data-inbox-unread]')).toHaveText('2 new');
  await page.locator('[data-task-read=unread]').click();
  await expect(card.locator('.task-read-label')).toHaveText('New update');
});

test('read confirmation survives rerenders during saving and keeps undo behind a separate menu', async t => {
  const page = await open(t); await updateFilterFixture(page);
  await page.evaluate(() => {
    supabase.rpc = async (...args) => {
      readWrites.push(args);
      await new Promise(resolve => {window.finishReadSave = resolve;});
      return {data: [], error: null};
    };
  });
  await page.locator('[data-task-owner-filter=following]').click();
  await page.locator('[data-team-task-toggle="team:progress"]').click();
  const card = page.locator('[data-team-task-card=progress]');
  await card.getByRole('button', {name: 'Mark read', exact: true}).click();
  await expect(card.getByRole('button', {name: /Saving/})).toBeDisabled();
  // Evidence loading and notification refreshes can rebuild an expanded card
  // while its read RPC is pending. They must not expose an inverse action.
  await page.evaluate(() => renderTasks());
  await expect(card.getByRole('button', {name: /Saving/})).toBeDisabled();
  await expect(card.locator('[data-team-task-mark-unread]')).toHaveCount(0);
  await page.evaluate(() => finishReadSave());
  await expect(card.locator('.task-read-saved')).toHaveText('✓ Read');
  await expect(card.getByRole('button', {name: 'Mark read', exact: true})).toHaveCount(0);
  await expect(card.getByRole('button', {name: 'Mark unread', exact: true})).toBeHidden();
  assert.equal((await page.evaluate(() => readWrites)).length, 1);
  await expect(card.locator('.task-read-options summary')).toHaveAttribute('aria-label', 'Read options');
  await card.locator('.task-read-options summary').click();
  await expect(card.getByRole('button', {name: 'Mark unread', exact: true})).toBeVisible();
  const undoBounds = await card.getByRole('button', {name: 'Mark unread', exact: true}).boundingBox();
  assert.ok(undoBounds.x >= 0 && undoBounds.x + undoBounds.width <= 390, 'read options must remain on screen');
  await expect(card.locator('.task-read-label')).toHaveText('Read');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await card.screenshot({path: 'test-results/task-read-confirmation-local.png'});
});

test('marking notification updates read clears the badge and remains read after reloading read states', async t => {
  const page = await open(t); await updateFilterFixture(page);
  await page.evaluate(() => {
    window.notificationReads = [];
    supabase.from = table => ({update: values => ({in: async (column, ids) => {notificationReads.push({table, column, ids, values}); return {error: null};}})});
  });
  await page.locator('[data-task-owner-filter=following]').click();
  await page.locator('[data-team-task-toggle="team:reply"]').click();
  const card = page.locator('[data-team-task-card=reply]');
  await expect(card.locator('.task-read-label')).toHaveText('New update');
  assert.deepEqual(await page.evaluate(() => notificationReads), []);
  assert.deepEqual(await page.evaluate(() => readWrites), []);
  await card.getByRole('button', {name: 'Mark read', exact: true}).click();
  await expect(card.locator('.task-read-label')).toHaveText('Read');
  assert.deepEqual((await page.evaluate(() => notificationReads))[0].ids, ['one', 'two']);
  await page.evaluate(() => {
    state.taskReadStates.clear(); loadLocalTaskReadStatesForTasks(state.tasks); renderTasks();
  });
  await expect(card.locator('.task-read-label')).toHaveText('Read');
  await page.locator('[data-task-read=read]').click();
  await expect(card).toBeVisible();
  await card.locator('[data-team-task-toggle]').click();
  await page.locator('[data-task-read=unread]').click();
  await expect(card).toHaveCount(0);
});

test('pending order links target the order queue, while closed orders keep their history link', async t => {
  const page = await open(t);
  const links = await page.evaluate(() => {
    const task = {id: 'task-123', order_id: 'order-1', ebay_orders: {order_number: '20-15235-74943'}};
    return [normalizeOrderTask(task).actionHref, normalizeOrderTask({...task, metadata: {source: 'order_history'}}).actionHref];
  });
  assert.equal(links[0], 'pending-orders.html?orderTaskId=task-123#orders-list');
  assert.match(links[1], /^ebay-order-history.html\?historySearch=20-15235-74943/);
});

test('packaging tasks open their package and cannot use the older Mark Shipped shortcut',async t=>{
  const page=await open(t);
  const result=await page.evaluate(()=>{
    const base={id:'task-pack',source:'order',order_id:'order-1',status:'in_progress',task_type:'pending_packaging',metadata:{packaging_order_handoff:true}};
    const task=normalizeOrderTask(base);
    const issue=normalizeOrderTask({...base,task_type:'coordination',metadata:{source:'order_history',packaging_shipment_id:'package-1'}});
    return {href:task.actionHref,issueHref:issue.actionHref,actions:renderTaskActions(task,false),legacy:renderOrderTaskActions(task,false)};
  });
  assert.equal(result.href,'packaging.html?order=order-1');assert.equal(result.issueHref,'packaging.html?package=package-1');
  assert.match(result.actions,/Open Packaging/);assert.doesNotMatch(result.actions+result.legacy,/shipping-complete|shipping-ready-packaging/);
});

async function replyFixture(page, source='team') {
  await page.evaluate(source => {
    state.assignees.forEach(employee => {employee.display_name = employee.name; employee.active = true;});
    const task = {...state.tasks[0], source, status:'assigned', task_type:source==='order'?'coordination':'general',
      assigned_by:'teammate', assigned_by_email:'sandra@example.test', created_by:'teammate', created_by_email:'sandra@example.test'};
    state.tasks=[task];state.taskEvidenceLoads.set(getUnifiedTaskKey(task),{status:'ready'});
    state.eventsByTask.clear(); loadTasks=async()=>renderTasks(); renderTasks();
  },source);
  await page.locator('[data-team-task-toggle]').click();
}

for(const width of [320,390,1366]) test(`reply and handoff form is clear and fits at ${width}px`,async t=>{
  const page=await open(t,width,{admin:false});await replyFixture(page);
  await page.getByRole('button',{name:'Add update',exact:true}).click();
  await expect(page.getByRole('radio',{name:/Add update/})).toBeChecked();
  await expect(page.locator('#task-response-summary')).toContainText('Next: You. Responsibility stays the same');
  await expect(page.locator('#team-task-assignee')).toBeHidden();await expect(page.locator('.task-attachments')).toBeVisible();
  await page.getByRole('radio',{name:/Send instructions & hand back/}).check();
  await expect(page.locator('#task-response-summary')).toContainText('Sandra will be responsible next');
  await expect(page.getByRole('button',{name:'Send & hand back'})).toBeVisible();
  await page.locator('#team-task-note').fill('Please locate the CGL certificate and attach a photo so I can continue.');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(width===390)await page.screenshot({path:'test-results/task-reply-handoff-phone.png'});
  if(width===1366)await page.screenshot({path:'test-results/task-reply-handoff-desktop.png'});
  await page.keyboard.press('Escape');await expect(page.locator('#team-task-modal')).toBeHidden();
  assert.deepEqual(await page.evaluate(()=>writes),[]);
  await page.locator('.team-task-action-menu summary').click();
  await page.locator('[data-team-task-progress]').click();
  await expect(page.locator('#task-response-options')).toBeHidden();
  await expect(page.locator('.task-attachments')).toBeVisible();
});

for(const source of ['team','order','return'])test(`${source} replies send a note only; handoff explicitly changes responsibility`,async t=>{
  const page=await open(t,390,{admin:false});await replyFixture(page,source);
  await page.getByRole('button',{name:'Add update',exact:true}).click();
  await page.getByRole('button',{name:'Send update',exact:true}).click();
  await expect(page.locator('#team-task-modal-error')).toContainText('Write an update');
  await page.locator('#team-task-note').fill('I checked the order and still need the certificate.');
  await page.getByRole('button',{name:'Send update',exact:true}).click();
  await expect(page.locator('#team-task-modal')).toBeHidden();
  let writes=await page.evaluate(()=>window.writes);
  assert.equal(writes.length,1);assert.equal(writes[0][0],'respond_task_request');
  assert.deepEqual(writes[0][1],{_photos:[],_source:source,_task_id:'task-0',_note:'I checked the order and still need the certificate.',_mode:'update',_expected_updated_at:'2026-10-06T13:00:00Z',_expected_assignee:'me',_expected_assigner:'teammate'});
  await page.getByRole('button',{name:'Ask for a decision',exact:true}).click();
  await page.locator('#task-response-handoff-option input').check();
  await page.locator('#team-task-note').fill('Please locate the certificate so I can continue.');
  await page.evaluate(()=>{supabase.rpc=async(...args)=>{writes.push(args);const task=state.tasks[0];task.assigned_to_user_id='teammate';task.assigned_to_email='sandra@example.test';task.assigned_by='me';task.assigned_by_email='alex@example.test';task.status='assigned';return {data:{},error:null};};});
  await page.getByRole('button',{name:'Send & hand back',exact:true}).click();
  await expect(page.locator('#team-task-modal')).toBeHidden();
  await expect(page.locator('[data-task-owner-filter=following]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.team-task-card')).toHaveCount(1);
  await expect(page.locator('.task-card-owner')).toContainText('Sandra');
  writes=await page.evaluate(()=>window.writes);assert.equal(writes.length,2);assert.equal(writes[1][1]._mode,'work');
});

test('customer promise update uploads a photo and retains it when the update save fails',async t=>{
 const page=await open(t,390,{admin:false});await replyFixture(page);
 await page.evaluate(()=>{state.tasks[0].metadata={source:'buyer_followup',buyer_username:'buyer.one'};window.uploads=[];window.failPhotoUpdate=true;supabase.storage={from:bucket=>({upload:async(path,blob)=>{uploads.push({bucket,path,size:blob.size});return {};}})};supabase.rpc=async(...args)=>{writes.push(args);return failPhotoUpdate?{error:{message:'Update unavailable'}}:{};};renderTasks();});
 await page.getByRole('button',{name:'Add update',exact:true}).click();await page.locator('.task-attachments summary').click();
 await page.locator('#team-task-photo-file').setInputFiles({name:'certificate.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFQAAAABJRU5ErkJggg==','base64')});
 await page.locator('#team-task-note').fill('Certificate photo for the next order');await page.getByRole('button',{name:'Send update',exact:true}).click();
 await expect(page.locator('#team-task-modal-error')).toContainText('Update unavailable');await page.evaluate(()=>failPhotoUpdate=false);await page.getByRole('button',{name:'Send update',exact:true}).click();await expect(page.locator('#team-task-modal')).toBeHidden();
 const result=await page.evaluate(()=>({uploads,writes}));assert.equal(result.uploads.length,1);assert.equal(result.writes[1][1]._photos[0].label,'certificate.png');assert.deepEqual(result.writes[0],result.writes[1]);
});

test('customer promise instructions stay prominent after a conversation link or photo update',async t=>{
 const page=await open(t,390);await replyFixture(page);
 await page.evaluate(()=>{
  const task=state.tasks[0];task.metadata={source:'buyer_followup',buyer_username:'buyer.one'};
  task.latest_note='Original conversation linked to this customer promise.';
  state.eventsByTask.set(getUnifiedTaskKey(task),[{action:'commented',notes:task.latest_note,created_at:new Date().toISOString()}]);
  renderTasks();
 });
 await expect(page.locator('.team-task-summary-preview')).toContainText('Check the certificate matches the serial number.');
 await expect(page.locator('.team-task-instruction.is-current')).toContainText('Check the certificate matches the serial number.');
 await expect(page.locator('.team-task-instruction.is-current')).not.toContainText('Original conversation linked');
});

test('failed reply keeps the draft and owner; completion review cannot be handed off',async t=>{
  const page=await open(t,390,{admin:false});await replyFixture(page);
  await page.getByRole('button',{name:'Ask for a decision',exact:true}).click();
  await page.locator('#task-response-handoff-option input').check();
  await page.locator('#team-task-note').fill('Need the certificate.');
  await page.evaluate(()=>{supabase.rpc=async()=>({error:{message:'The assignment changed. Refresh the task before replying.'}});});
  await page.getByRole('button',{name:'Send & hand back',exact:true}).click();
  await expect(page.locator('#team-task-modal-error')).toContainText('assignment changed');
  await expect(page.locator('#team-task-note')).toHaveValue('Need the certificate.');
  assert.equal(await page.evaluate(()=>state.tasks[0].assigned_to_user_id),'me');
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{state.tasks[0].status='completed_by_employee';state.taskOwnerFilter='following';renderTasks();});
  await expect(page.getByRole('button',{name:'Ask for a decision',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Add update',exact:true}).click();
  await expect(page.locator('#task-response-handoff-option')).toBeHidden();
});

for (const source of ['team','order','return']) test(source + ': Complete my part stays in My work, Following remains available, and acceptance finishes only the task', async t => {
 const page=await open(t,source==='team'?1366:390,{admin:false});await replyFixture(page,source);
 await expect(page.getByRole('button',{name:'Complete my part',exact:true})).toHaveCount(1);
 await expect(page.getByRole('button',{name:'Add update',exact:true})).toHaveCount(1);
 await page.getByRole('button',{name:'Complete my part',exact:true}).click();
 await expect(page.locator('#team-task-modal-subtitle')).toContainText('Sandra will review your work');
 await expect(page.locator('#team-task-modal-subtitle')).toContainText('does not close the order');
 await expect(page.locator('#team-task-assignee')).toBeHidden();
 await expect(page.locator('#task-response-options')).toBeHidden();
 await page.locator('#team-task-note').fill('Certificate verified. Please review.');
 await page.evaluate(()=>{supabase.rpc=async(...args)=>{writes.push(args);const task=state.tasks[0];task.status='completed_by_employee';task.metadata.task_workflow={reviewer_user_id:'teammate',completed_by:'me'};return {data:{task},error:null};};});
 await page.locator('#submit-team-task').click();
 await expect(page.locator('[data-task-owner-filter=assigned]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('[data-task-owner-filter=following]')).toHaveAttribute('aria-pressed','false');
 await expect(page.locator('.team-task-card')).toHaveCount(0);
 await page.locator('[data-task-owner-filter=following]').click();
 await expect(page.locator('[data-task-owner-filter=following]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.task-card-owner')).toHaveText('Review: Sandra');
 await expect(page.locator('[data-task-stat=overdue]')).toHaveText('0');
 await expect(page.getByRole('button',{name:'Complete my part',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Accept & finish',exact:true})).toHaveCount(0);
 const call=await page.evaluate(()=>writes[0]);assert.equal(call[0],'advance_task_workflow');assert.equal(call[1]._source,source);assert.equal(call[1]._action,'complete');assert.equal(call[1]._expected_assignee,'me');assert.equal(call[1]._expected_status,'assigned');
 await page.evaluate(()=>{state.user={id:'teammate',email:'sandra@example.test'};state.employee={user_id:'teammate',role:'employee'};state.taskOwnerFilter='approvals';renderTasks();});
 await expect(page.getByRole('button',{name:'Accept & finish',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Request changes',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Accept & finish',exact:true}).click();
 await expect(page.locator('#team-task-modal-subtitle')).toContainText('order stays unchanged');
 await page.locator('#team-task-note').fill('Verified and accepted.');
 await page.evaluate(()=>{supabase.rpc=async(...args)=>{writes.push(args);state.tasks[0].status='resolved';return {data:{},error:null};};});
 await page.locator('#submit-team-task').click();await expect(page.locator('.team-task-card')).toHaveCount(0);
 assert.equal((await page.evaluate(()=>writes[1]))[1]._action,'accept');
});

test('a stale completion keeps the draft open without claiming it moved queues',async t=>{
 const page=await open(t);await replyFixture(page);
 await page.getByRole('button',{name:'Complete my part',exact:true}).click();await page.locator('#team-task-note').fill('Checked the certificate.');
 await page.evaluate(()=>{supabase.rpc=async()=>({error:{message:'This task changed. Refresh it before taking the next step.'}});});
 await page.locator('#submit-team-task').click();await expect(page.locator('#team-task-modal-error')).toContainText('task changed');
 await expect(page.locator('#team-task-note')).toHaveValue('Checked the certificate.');assert.equal(await page.evaluate(()=>state.tasks[0].status),'assigned');
});

test('source loaders include former participants in bounded requests without fetching finished work',async t=>{
 const page=await open(t);
 const result=await page.evaluate(async()=>{
  const rows=Array.from({length:160},(_,i)=>({id:'follow-'+i,title:'Follow-up',status:'assigned',assigned_to_user_id:'teammate',assigned_by:'someone-else',metadata:{}}));
  rows.push({...rows[0],id:'finished',status:'resolved'});
  state.followingTasks=rows.map(task=>({source:'team',task_id:task.id}));
  const requests=[];
  supabase.from=()=>{
   let ids=null,statuses=[],scoped=false;
   const q={select:()=>q,order:()=>q,or:()=>{scoped=true;return q;},in:(field,values)=>{if(field==='id')ids=values;else statuses=values;return q;},range:async(start,end)=>{
    requests.push({ids,scoped});return {data:(scoped?[]:rows.filter(row=>ids.includes(row.id)&&statuses.includes(row.status))).slice(start,end+1),error:null};
   }};return q;
  };
  const loaded=await loadTeamTaskRecords();return {count:loaded.length,finished:loaded.some(row=>row.id==='finished'),sizes:requests.filter(r=>r.ids).map(r=>r.ids.length)};
 });
 assert.equal(result.count,160);assert.equal(result.finished,false);assert.deepEqual(result.sizes,[75,75,11]);
});

test('an admin decision has one clear handback action even when the worker remains the assignee',async t=>{
 const page=await open(t);
 await page.evaluate(()=>{
  const task=state.tasks[0];task.assigned_to_user_id='teammate';task.assigned_to_email='sandra@example.test';task.assigned_by='me';task.status='waiting_on_admin';
  state.tasks=[task];state.taskOwnerFilter='approvals';state.eventsByTask.clear();renderTasks();
 });
 await page.locator('[data-team-task-toggle]').click();
 await expect(page.getByRole('button',{name:'Send instructions & hand back',exact:true})).toHaveCount(1);
 await expect(page.getByRole('button',{name:'Complete my part',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Send instructions & hand back',exact:true}).click();
 await expect(page.locator('#team-task-modal-subtitle')).toContainText('responsible for carrying out these instructions');
 await expect(page.locator('#team-task-assignee')).toBeHidden();
 assert.deepEqual(await page.evaluate(()=>writes),[]);
});

test('saved receipt records stay evidence, while assigned photo work remains a task; an empty inbox has no redundant reset',async t=>{
 const page=await open(t);
 const result=await page.evaluate(()=>{
  const receipt={source:'order',question:'Video receipt screenshot captured manually for eBay item 287370877729.',metadata:{},status:'open'};
  state.tasks=state.tasks.filter(task=>task.assigned_to_user_id!=='me');renderTasks();
  return [isTaskHiddenFromTaskPage(receipt),isTaskHiddenFromTaskPage({...receipt,assigned_to_user_id:'me'}),isTaskHiddenFromTaskPage({...receipt,question:'Please capture a video receipt screenshot.'}), getTaskResponsibility({...receipt,id:'draft',created_by:'me',question:'Unassigned draft'})];
 });
 assert.deepEqual(result,[true,false,false,null]);
 await expect(page.locator('.task-empty')).toContainText("You're caught up");
 await expect(page.locator('.task-empty')).toContainText('Decisions');
 await expect(page.locator('#task-reset-empty')).toHaveCount(0);
});

for(const width of [320,390,1366]) test('explicit Work / Decision creation fits '+width+'px and saves the chosen intent',async t=>{
 const page=await open(t,width);await page.evaluate(()=>{loadTasks=async()=>{};});
 await page.getByRole('button',{name:'New task',exact:true}).click();
 await expect(page.locator('#team-task-request-kind input[value=work]')).toBeChecked();
 await expect(page.locator('#team-task-type')).toBeHidden();await expect(page.locator('#team-task-status-field')).toBeHidden();
 await page.locator('#team-task-title-input').fill('Confirm certificate requirements');
 await page.locator('#team-task-note').fill('Can we use the white certificate for this watch?');
 await page.locator('#team-task-assignee').selectOption('teammate');
 await page.locator('#team-task-request-kind input[value=decision]').check();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 if(width===390)await page.screenshot({path:'test-results/task-request-phone-local.png'});
 await page.locator('#submit-team-task').click();await expect(page.locator('#team-task-modal')).toBeHidden();
 const writes=await page.evaluate(()=>window.writes);assert.equal(writes.length,1);assert.equal(writes[0][0],'create_task_request');
 assert.equal(writes[0][1]._request_kind,'decision');assert.equal(writes[0][1]._source,'team');assert.equal(writes[0][1]._details._assigned_to_user_id,'teammate');
 await page.getByRole('button',{name:'New task',exact:true}).click();await expect(page.locator('#team-task-request-kind input[value=work]')).toBeChecked();
});
test('decision inbox follows intent for workers and admins; completion always routes to a different reviewer',async t=>{
 const page=await open(t);const buckets=await page.evaluate(()=>{
 const people=[{user_id:'worker',role:'employee',active:true},{user_id:'admin',role:'admin',active:true}];
 const task={id:'a',source:'team',status:'assigned',assigned_to_user_id:'admin',assigned_by:'worker',created_by:'worker',metadata:{request_kind:'work'}};
 return [OGTaskWorkflow.bucket(task,'admin',people),OGTaskWorkflow.bucket({...task,assigned_to_user_id:'worker',assigned_by:'admin',metadata:{request_kind:'decision'}},'worker',people),OGTaskWorkflow.bucket({...task,status:'completed_by_employee'},'worker',people)];
 });assert.deepEqual(buckets,['assigned','approvals','approvals']);
});
test('asking a decision explicitly hands off, while a decision shows answer/finish instead of complete work',async t=>{
 const page=await open(t,390,{admin:false});await replyFixture(page);
 await page.getByRole('button',{name:'Add update',exact:true}).click();
 await page.locator('#task-response-decision-option input').check();
 await expect(page.locator('#task-response-summary')).toContainText('Decisions');
 await page.locator('#team-task-note').fill('Can we proceed without the card?');
 await page.getByRole('button',{name:'Ask for decision',exact:true}).click();
 const writes=await page.evaluate(()=>window.writes);assert.equal(writes[0][1]._mode,'decision');
 await page.evaluate(()=>{state.tasks[0].metadata.request_kind='decision';state.taskOwnerFilter='approvals';renderTasks();});
 await expect(page.getByRole('button',{name:'Complete my part',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Record decision & finish',exact:true})).toBeVisible();
});
