import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test,before,after} from 'node:test';
import {chromium,expect} from '@playwright/test';
let server,browser,origin;
const root=new URL('../',import.meta.url);
const orders=['a','b','c','d','e','f','g'].map(order_id=>({platform:'ebay',order_id,order_number:'order-'+order_id}));
const packages=orders.map((o,i)=>({id:'package-'+i,orders:['ebay:'+o.order_id],state:i===2?'stopped':[1,3,5,6].includes(i)?'delivered':'moving',accepted_at:i===4?null:'2026-12-01',marketplace_delivered:[1,3,5,6].includes(i),delivered_at:i===6?'2026-12-03T13:00Z':[1,3,5].includes(i)?'2026-11-20T15:00Z':null,stopped_at:i===2?'2026-12-03':null}));
const financials=orders.map((o,i)=>({key:'ebay:'+o.order_id,...o,currency:'USD',net_sales:[100,50,0,200,300,65,25][i],sales_complete:true,payment:i===4?{}:{fund:'held',credit:[90,40,0,170,270,60,20][i],held:i===3?null:[90,40,0,170,270,60,20][i],checked:'2026-12-03T23:00:00Z',source:'Finances API'}}));
const followup=orders.map(o=>({key:'ebay:'+o.order_id,buyer:'buyer-'+o.order_id,ebay_shipping:{status:o.order_id==='b'?'label_created':'no_tracking',checked:'2026-12-04T00:00:00Z'},issues_checked_at:'2026-12-04T01:00Z',exclusions:o.order_id==='f'?['Open return']:[],hold_memos:['Estimated release on Dec 4']}));
before(async()=>{
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/initSupabase.js'){
   res.setHeader('Content-Type','text/javascript');return res.end(`window.supabaseClient={rpc:async(name,args)=>{window.calls.push({name,args});if(name==='shipment_funds_account')return {data:window.accountFixture||null};if(name==='shipment_watch_index')return {data:${JSON.stringify({packages,orders,settings:{can_finance:true}})}};if(name==='shipment_watch_financials')return window.failFinance?{error:{message:'Unavailable'}}:{data:${JSON.stringify(financials)}};if(name==='shipment_funds_followup')return window.failFollowup?{error:{message:'Unavailable'}}:{data:[...${JSON.stringify(followup)},...(window.accountFollowups||[])]};throw Error('Unexpected RPC');},auth:{getSession:async()=>({data:{session:{user:{id:'test'}}}}),onAuthStateChange:fn=>{window.signOut=()=>fn('SIGNED_OUT');}}};window.calls=[];`);
  }
  if(!/^\/[\w./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();
  try{res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL('.'+path,root)));}catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;browser=await chromium.launch();
});
for(const width of [390,1366])test(`account credits include pending labels, reconcile exclusions and clear on sign-out at ${width}px`,async t=>{
 const context=await browser.newContext({viewport:{width,height:950}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-04T02:00Z')});
 await page.addInitScript(()=>{
  window.accountFixture={verified_at:'2026-12-04T01:30Z',ledger_cents:33000,api_at:'2026-12-04T01:40Z',api_cents:33000,api_available_cents:7,api_processing_cents:1000,api_total_cents:34007,entries:[
   {kind:'sale',ref:'p',oid:'pending-order',order_id:'p',order_status:'pending',label_status:'awaiting_label',cents:10000},
   {kind:'sale',ref:'l',oid:'labeled-order',order_id:'l',order_status:'pending',label_status:'label_uploaded',saved_tracking:'123456789012',cents:12000},
   {kind:'sale',ref:'f',oid:'order-f',order_id:'f',order_status:'fulfilled',cents:6000},
   {kind:'return',ref:'return-reserve',cents:5000}
  ]};
  window.accountFollowups=['p','l'].map(id=>({key:'ebay:'+id,buyer:'buyer-'+id,issues_checked_at:'2026-12-04T01:00Z',exclusions:[]}));
 });
 await page.goto(origin+'/shipment-funds-report.html');await expect(page.locator('#report-status')).toContainText('Report ready');
 const account=page.locator('#report-account');await expect(account.locator('.account-amount')).toHaveText('$220.00');
 await expect(account).toContainText('Pending orders · awaiting label');await expect(account).toContainText('Label saved · packing not completed');
 await account.getByText('Label saved · packing not completed · 1 orders · $120.00',{exact:true}).click();
 await expect(account).toContainText('123456789012');await expect(account.getByRole('link',{name:'labeled-order'})).toHaveAttribute('href','pending-orders.html?orderId=labeled-order');
 await account.getByText('Reconcile with the eBay dashboard · $330.00 held',{exact:true}).click();
 await expect(account).toContainText('Excluded sale credits');await expect(account).toContainText('$60.00');await expect(account).toContainText('$50.00');
 await expect(account).toContainText('$0.07 available');await expect(account).toContainText('$10.00 processing');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
 await page.screenshot({path:new URL(`../outputs/shipment-funds-report/account-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1'),fullPage:true});
 await page.locator('#report-platform').selectOption('tiktok');await expect(account).toBeHidden();
 await expect(page.locator('#refresh-holds')).toBeHidden();
 await expect(page.locator('#report-refresh')).toBeEnabled();
 await page.locator('#report-platform').selectOption('ebay');await expect(account.locator('.account-amount')).toHaveText('$220.00');
 await page.evaluate(()=>window.signOut());await expect(account).toBeHidden();await expect(account).toBeEmpty();
 assert.deepEqual(errors,[]);
});
after(async()=>{await browser?.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});});
test('live holds use only the signed-in holds reader, keep the prior list on failure and reconcile releases',async t=>{
 const context=await browser.newContext({viewport:{width:390,height:900}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];context.on('weberror',e=>errors.push(e.error().message));
 await page.clock.install({time:new Date('2026-12-04T02:00Z')});
 await context.addInitScript(()=>{
  const sale={kind:'sale',ref:'order-b',oid:'order-b',order_id:'b',order_status:'fulfilled',cents:4000};
  window.accountFixture={verified_at:'2026-12-04T01:30Z',ledger_cents:4000,entries:[sale]};
  window.addEventListener('DOMContentLoaded',()=>{
   if(!location.pathname.endsWith('ebay-report-refresh.html'))return;
   document.documentElement.dataset.invstoReportWorker='1';
   window.supabaseClient.rpc=async(name,args)=>{
    if(name!=='refresh_ebay_hold_ledger')throw Error('Unexpected job '+name);
    if(opener.mode==='reject')return {error:true};
    if(opener.mode!=='stale')opener.accountFixture={verified_at:args._at,ledger_cents:args._total,entries:args._rows};
    return {error:null};
   };
   window.addEventListener('message',e=>{
    if(e.data?.channel!=='invstoReportRequest')return;
    opener.jobs.push(e.data.type);
    if(opener.mode==='wait')return;
    if(opener.mode==='release'&&opener.jobs.length===5){
     window.postMessage({channel:'invstoReportResult',id:e.data.id,reply:{ok:false,message:'Seller Hub changed during the check. Refresh again.'}},location.origin);
     return;
    }
    const keep=opener.mode==='keep'||opener.mode==='missing';
    const packet={at:'2026-12-04T01:5'+opener.jobs.length+':00Z',count:keep?1:0,total:keep?4000:0,rows:keep?[sale]:[]};
    window.postMessage({channel:'invstoReportResult',id:e.data.id,reply:{ok:true,packet}},location.origin);
   });
  });
  window.jobs=[];
 });
 await page.goto(origin+'/shipment-funds-report.html');
 const button=page.getByRole('button',{name:'Refresh eBay holds'}),card=page.locator('#overdue-holds');
 const feedback=page.locator('#holds-feedback'), amount=card.locator('.amount');
 await expect(amount).toHaveText('$40.00');await expect(button).toBeVisible();
 await expect(page.locator('#holds-checked')).toContainText('8:30 PM ET');
 await page.evaluate(()=>{window.originalOpen=window.open;window.open=()=>null;});
 await button.click();await expect(feedback).toContainText('Allow pop-ups');
 await page.evaluate(()=>window.open=window.originalOpen);
 for(const mode of ['reject','stale','missing','keep','release']){
  await page.evaluate(mode=>{window.mode=mode;window.failFollowup=mode==='missing';},mode);
  await button.click();
  if(mode==='release')await expect(feedback).toContainText('Rechecking the complete list');
  await expect(button).toBeEnabled({timeout:10000});
  if(mode==='release')break;
  await expect(feedback).toContainText({keep:'Overdue total unchanged',missing:'order checks were incomplete',stale:'verify a newer',reject:'did not reconcile'}[mode]);
  await expect(amount).toHaveText('$40.00');
  await expect(page.locator('#report-held-rows')).toContainText('order-b');
 }
 await expect(feedback).toContainText('down $40.00 · 1 fewer order');
 await expect(amount).toHaveText('$0.00');
 await expect(page.locator('#report-held-count')).toContainText('0 unique orders');
 await expect(page.locator('#report-call-export')).toBeDisabled();
 await expect(page.locator('#report-account .account-amount')).toHaveText('$0.00');
 assert.deepEqual(await page.evaluate(()=>jobs),Array(6).fill('OG_READ_ACCOUNT_HOLDS'));
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.name==='shipment_watch_index').length),1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.evaluate(()=>window.mode='wait');
 const pending=page.waitForEvent('popup');await button.click();const helper=await pending;
 await expect(button).toBeDisabled();
 await expect(page.locator('#report-status')).toHaveText('Checking eBay holds in Seller Hub…');
 await page.evaluate(()=>window.signOut());await expect(card).toHaveCount(0);
 await expect.poll(()=>helper.isClosed()).toBe(true);
 assert.deepEqual(errors,[]);
});
for(const width of [390,1366])test(`shipment report renders accurate totals and exports all unique orders at ${width}px`,async t=>{
 const context=await browser.newContext({viewport:{width,height:950}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-04T02:00Z')});
 await page.goto(origin+'/shipment-funds-report.html');await expect(page.locator('#report-status')).toContainText('Report ready');
 const cards=page.locator('#report-summary article');await expect(cards.nth(0)).toContainText('1 order');await expect(cards.nth(0)).toContainText('$100.00');
 await expect(cards.nth(1)).toContainText('2 orders');await expect(cards.nth(1)).toContainText('$400.00');
 await expect(cards.nth(1)).toContainText('Delivery not confirmed');
 await expect(page.locator('#report-breakdown')).toContainText('1 orders · $300.00');
 await expect(page.locator('#report-breakdown')).toContainText('Tracking status unconfirmed');
 await expect(page.locator('#report-breakdown')).toContainText('Missing tracking does not prove');
 await expect(cards.nth(2)).toContainText('Delivered · under 2 days');
 await expect(cards.nth(3)).toContainText('2 days after delivery · still on hold');
 await expect(cards.nth(2)).toContainText('$20.00');await expect(cards.nth(2)).toContainText('1 of 1 amounts verified');
 await expect(page.locator('#report-coverage')).toContainText('1 stopped packages excluded');
 await expect(cards.nth(3)).toContainText('$40.00');await expect(page.locator('#report-held-rows tr:not(.tracking-group)')).toHaveCount(1);
 await expect(page.locator('#report-held-rows .tracking-group')).toContainText('No tracking number');
 await expect(page.locator('#report-followup-notes')).toContainText('1 delivered orders with returns');
 const callDownload=page.waitForEvent('download');await page.locator('#report-call-export').click();const callCsv=await readFile(await(await callDownload).path(),'utf8');
 assert.match(callCsv,/eBay shipping status/);assert.match(callCsv,/Label created/);
 await expect(page.locator('#report-held-rows .ebay-label_created')).toContainText('Label created');
 await expect(page.locator('#report-held-rows .ebay-label_created')).toHaveAttribute('href','https://www.ebay.com/mesh/ord/details?orderid=order-b');
 await page.locator('#report-ebay-status').selectOption('no_tracking');
 await expect(page.locator('#report-held-count')).toContainText('0 unique orders');
 await expect(page.locator('#report-call-export')).toBeDisabled();
 await page.locator('#report-ebay-status').selectOption('all');
 await expect(page.locator('#report-call-export')).toBeEnabled();
 assert.match(callCsv,/order-b/);assert.doesNotMatch(callCsv,/order-f/);assert.equal(callCsv.split('\r\n').length,2);
 await expect(page.locator('#report-missing-tracking')).toBeHidden();
 await cards.nth(2).getByRole('button',{name:'View waiting orders'}).click();
 await expect(page.locator('#report-held-view')).toHaveValue('waiting');
 await expect(page.locator('#report-held-count')).toContainText('1 unique order · $20.00');
 await expect(page.locator('#report-held-rows')).toContainText('order-g');
 await expect(page.locator('#report-held-rows')).not.toContainText('order-b');
 const waitingDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Download waiting orders'}).click();
 const waitingCsv=await readFile(await(await waitingDownload).path(),'utf8');
 assert.match(waitingCsv,/48 hours after delivery UTC/);
 assert.match(waitingCsv,/2026-12-05T13:00:00.000Z/);
 await expect(page.locator('#report-held-rows')).toContainText('48 hours · Dec 5, 2026, 8:00 AM ET');
 assert.match(waitingCsv,/order-g/);assert.doesNotMatch(waitingCsv,/order-[bdf]/);
 await page.locator('#report-missing-tracking').click();
 await expect(page.locator('#report-held-view')).toHaveValue('waiting');
 await expect(page.locator('#report-ebay-status')).toHaveValue('no_tracking');
 await page.locator('#report-held-view').selectOption('verification');
 await expect(page.locator('#report-ebay-status')).toHaveValue('all');
 await expect(page.locator('#report-held-rows tr:not(.tracking-group)')).toHaveCount(1);
 await expect(page.locator('#report-held-rows')).toContainText('order-d');
 await expect(page.locator('#report-held-rows')).toContainText('Needs verification');
 await expect(page.locator('#report-held-rows .tracking-group')).toContainText('Amount unverified');
 await cards.nth(3).getByRole('button',{name:'View eBay call list'}).click();
 await expect(page.locator('#report-held-view')).toHaveValue('overdue');
 await expect(page.locator('#report-held-count')).toContainText('1 unique order · $40.00');
 await expect(page.locator('#report-held-rows')).not.toContainText('order-f');
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);
 await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
 await page.screenshot({path:new URL(`../outputs/shipment-funds-report/report-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1'),fullPage:true});
 const download=page.waitForEvent('download');await page.locator('#report-export').click();const csv=await readFile(await(await download).path(),'utf8');
 assert.equal(csv.split('\r\n').length,7);assert.doesNotMatch(csv,/order-c/);assert.match(csv,/excluded_issue/);
 assert.deepEqual([...new Set(await page.evaluate(()=>calls.map(c=>c.name)))],['shipment_funds_account','shipment_watch_index','shipment_watch_financials','shipment_funds_followup']);
 await page.evaluate(()=>window.failFollowup=true);await page.locator('#report-refresh').click();await expect(page.locator('#report-status')).toContainText('unverified');
 await expect(cards.nth(2)).toContainText('0 orders');await expect(page.locator('#report-call-export')).toBeDisabled();
 await page.evaluate(()=>window.failFinance=true);await page.locator('#report-refresh').click();await expect(page.locator('#report-status')).toContainText('unverified amounts');
 await expect(page.locator('#report-coverage')).toContainText('Financial loading failed for 6 orders');assert.deepEqual(errors,[]);
});
test('held orders sort before pagination and the complete CSV follows the selected sort',async t=>{
 const context=await browser.newContext({viewport:{width:1366,height:900}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage();
 await page.clock.install({time:new Date('2026-12-04T02:00Z')});
 await page.addInitScript(()=>{
  const rows=Array.from({length:53},(_,i)=>({platform:'ebay',order_id:String(i),order_number:'sale-'+i,key:'ebay:'+i}));
  const packs=['FDX10','FDX2'].map((tracking_number,i)=>({id:'pack'+i,tracking_number,carrier:'FedEx',state:'delivered',
    delivered_at:'2026-11-20T15:00Z',orders:rows.filter((_,j)=>i===0?j>=51:j<51).map(r=>r.key)}));
  window.holdTestRpc=async(name,args)=>{
    if(name==='shipment_funds_account')return {data:null};
    if(name==='shipment_watch_index')return {data:{packages:packs,orders:rows,settings:{can_finance:true}}};
    const selected=args._orders.map(o=>rows[Number(o.order_id)]);
    if(name==='shipment_watch_financials')return {data:selected.map(o=>({...o,currency:'USD',payment:{
      fund:'held',credit:1+Number(o.order_id),held:1+Number(o.order_id),checked:'2026-12-04T01:00Z'}}))};
    if(name==='shipment_funds_followup')return {data:selected.map(o=>({key:o.key,issues_checked_at:'2026-12-04T01:00Z',
      ebay_shipping:{status:o.order_id==='52'?'no_tracking':'label_created',checked:'2026-12-04T00:00:00Z'}}))};
    throw Error(name);
  };
 });
 await page.route(origin+'/initSupabase.js',r=>r.fulfill({contentType:'text/javascript',
  body:'window.supabaseClient={rpc:window.holdTestRpc,auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange:()=>{}}};'}));
 await page.goto(origin+'/shipment-funds-report.html');
 const sort=page.locator('#report-held-sort'),headers=page.locator('.tracking-group'),amounts=page.locator('#report-held-rows td:nth-child(2)');
 await expect(sort).toHaveValue('largest');
 await expect(page.locator('#report-held-count')).toHaveText('53 unique orders · $1,431.00');
 await expect(headers.first()).toContainText('Tracking FDX10');
 await expect(amounts.first()).toHaveText('$53.00');await expect(amounts.nth(1)).toHaveText('$52.00');
 await expect(headers.last()).toContainText('Tracking FDX2');
 await expect(amounts.nth(2)).toHaveText('$51.00');
 const firstDownload=page.waitForEvent('download');await page.locator('#report-call-export').click();
 const firstCSV=await readFile(await(await firstDownload).path(),'utf8');
 assert.deepEqual(firstCSV.split('\r\n').slice(1,4).map(line=>line.split(',')[1]),['"sale-52"','"sale-51"','"sale-50"']);
 await sort.selectOption('tracking');
 await expect(headers).toHaveCount(1);await expect(headers).toContainText('Tracking FDX2');
 await expect(headers).toContainText('$1,326.00 held');await expect(headers).toContainText('Highest hold $51.00');
 await expect(amounts.first()).toHaveText('$51.00');await expect(amounts.last()).toHaveText('$2.00');
 await page.locator('#report-next').click();
 await expect(headers.first()).toContainText('FDX2 · continued');
 await expect(headers.last()).toContainText('FDX10');
 await expect(amounts).toHaveText(['$1.00','$53.00','$52.00']);
 const dl=page.waitForEvent('download');await page.locator('#report-call-export').click();
 const csv=await readFile(await(await dl).path(),'utf8');
 const exported=csv.split('\r\n').slice(1).map(line=>line.split(',')[1]);
 assert.deepEqual(exported,[...Array.from({length:51},(_,i)=>'"sale-'+(50-i)+'"'),'"sale-52"','"sale-51"']);
 await sort.selectOption('largest');
 await expect(page.locator('#report-page')).toHaveText('1–50 of 53');
 await expect(headers.first()).toContainText('FDX10');await expect(amounts.first()).toHaveText('$53.00');
 await page.locator('#report-ebay-status').selectOption('label_created');
 await expect(headers.first()).toContainText('1 order');await expect(amounts.first()).toHaveText('$52.00');
 await sort.selectOption('amount');await expect(headers).toHaveCount(0);
 await expect(amounts.first()).toHaveText('$52.00');
 await page.locator('#report-refresh').click();await expect(amounts.first()).toHaveText('$52.00');
 await expect(sort).toHaveValue('amount');
});
