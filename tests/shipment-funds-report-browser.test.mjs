import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test,before,after} from 'node:test';
import {chromium,expect} from '@playwright/test';
let server,browser,origin;
const root=new URL('../',import.meta.url);
const orders=['a','b','c','d','e','f','g'].map(order_id=>({platform:'ebay',order_id,order_number:'order-'+order_id}));
const packages=orders.map((o,i)=>({id:'package-'+i,tracking_number:i===0?'9400000000000000000000':null,orders:['ebay:'+o.order_id],state:i===2?'stopped':[1,3,5,6].includes(i)?'delivered':'moving',accepted_at:i===4?null:'2026-12-01',marketplace_delivered:[1,3,5,6].includes(i),delivered_at:i===6?'2026-12-03T13:00Z':[1,3,5].includes(i)?'2026-11-20T15:00Z':null,stopped_at:i===2?'2026-12-03':null}));
Object.assign(packages[0],{accepted_at:'2026-12-01T01:00Z',last_movement_at:'2026-12-02T22:00Z',movement_checked_at:'2026-12-04T01:00Z'});
const financials=orders.map((o,i)=>({key:'ebay:'+o.order_id,...o,currency:'USD',net_sales:[100,50,0,200,300,65,25][i],sales_complete:true,payment:i===4?{}:{fund:'held',credit:[90,40,0,170,270,60,20][i],held:i===3?null:[90,40,0,170,270,60,20][i],checked:'2026-12-03T23:00:00Z',source:'Finances API'}}));
const followup=orders.map(o=>({key:'ebay:'+o.order_id,buyer:'buyer-'+o.order_id,ebay_shipping:{status:o.order_id==='b'?'label_created':'no_tracking',checked:'2026-12-04T00:00:00Z'},issues_checked_at:'2026-12-04T01:00Z',exclusions:o.order_id==='f'?['Open return']:[],hold_memos:['Estimated release on Dec 4']}));
before(async()=>{
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/initSupabase.js'){
   res.setHeader('Content-Type','text/javascript');return res.end(`window.supabaseClient={rpc:async(name,args)=>{window.calls.push({name,args});if(name==='shipment_carrier_day')return window.scanError?{error:{message:'Unavailable'}}:{data:window.scansFixture?window.scansFixture(args):{day:'2026-12-03',today:'2026-12-03',as_of:'2026-12-04T01:30Z',packages:[],issues:[],active:0,enabled:true,webhook:true}};if(name==='shipment_funds_account')return {data:window.accountFixture||null};if(name==='shipment_funds_worklist')return {data:{...${JSON.stringify({packages,orders,settings:{can_finance:true},packing:[]})},queue:window.failQueue?null:window.queue||[{platform:'ebay',order_id:'a',order_number:'order-a',package_id:'package-0',is_open:false}]}};if(name==='shipment_watch_financials')return window.failFinance?{error:{message:'Unavailable'}}:{data:${JSON.stringify(financials)}};if(name==='shipment_funds_followup')return window.failFollowup?{error:{message:'Unavailable'}}:{data:[...${JSON.stringify(followup)},...(window.accountFollowups||[])]};throw Error('Unexpected RPC');},auth:{getSession:async()=>({data:{session:{user:{id:'test'}}}}),onAuthStateChange:fn=>{window.signOut=()=>fn('SIGNED_OUT');}}};window.calls=[];`);
  }
  if(!/^\/[\w./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();
  try{res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL('.'+path,root)));}catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;browser=await chromium.launch();
});
for (const width of [375,1366]) test(`daily carrier activity at ${width}px shows verified first scans, full event history and tracking gaps`,async t=>{
 const context=await browser.newContext({viewport:{width,height:960},timezoneId:'America/Los_Angeles'});
 t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-04T02:00Z')});
 await page.addInitScript(()=>{
   const order=order_id=>({order_id,order_number:'order-'+order_id,platform:'ebay'});
   const event=(at,kind,details)=>({at:'2026-12-04T0'+at+':00:00Z',kind,details});
   const first=event(0,'package_accepted','Accepted <script>cash()</script>');
   const p={id:'one',tracking_number:'9400100000001234567890',carrier:'usps',first_scan:first.at,
      orders:[order('a'),order('b')],scans:[first,event(1,'package_departed','Departed') ]};
   const split={...p,id:'two',tracking_number:'94111',orders:[order('a')],scans:[first]};
   const done={...p,id:'three',tracking_number:'94333',orders:[order('d')],first_scan:'2026-11-30T21:00Z',scans:[event(1,'delivered')]};
   window.scansFixture=({_platform,_day})=>({today:'2026-12-03',day:_day||'2026-12-03',as_of:'2026-12-04T01:33Z',active:3,
     enabled:true,webhook:true,latest_check:'2026-12-04T01:30Z',issues:[{id:'four',tracking_number:'949999',issue:'Carrier unverified'}],
     packages:_platform!=='all'?[]:_day?[{...done,orders:[order('missing')],scans:[{at:_day+'T13:15:00Z',kind:'transit'}]}]:window.changed?[done]:[p,split,done]});
 });
 await page.goto(origin+'/shipment-funds-report.html#carrier-day');
 const host=page.locator('#carrier-day'),first=host.locator('[data-group=first]'),all=host.locator('[data-group=all]');
 await expect(first).toContainText('$150.00');
 await expect(first).toContainText('2 orders · 2 packages');
 await expect(all).toContainText('$350.00');
 await expect(host.locator('[data-group=delivered]')).toContainText('$200.00');
 await expect(host.locator('[data-issues] summary')).toContainText('1 active package');
 await expect(host.locator('input[type=date]')).toHaveValue('2026-12-03');
 await all.click();
 await expect(host.locator('ol li')).toHaveCount(4);
 await expect(host.locator('ol')).toContainText('7:00:00 PM');
 await expect(host.locator('ol script')).toHaveCount(0);
 await expect(host.locator('ol a[href="shipment-watch.html?shipment=one"]')).toHaveCount(2);
 assert.ok(await host.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && document.documentElement.scrollWidth<=window.innerWidth+1));
 await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
 await host.screenshot({path:new URL(`../outputs/shipment-funds-report/day-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 const search=host.locator('input[type=search]');
 await search.fill('order-b');
 await expect(host.locator('ol li')).toHaveCount(2);
 await page.evaluate(()=>{window.changed=true;});
 await page.clock.fastForward(21000);
 await expect(first).toContainText('$0.00');
 await expect(all).toContainText('$200.00');
 await expect(search).toHaveValue('order-b');
 await expect(host.locator('.carrier-log-count')).toContainText('No scans match');
 await host.locator('[type=date]').fill('2026-12-02');
 await expect(all).toContainText('Unverified');
 await expect(host.locator('ol li')).toHaveCount(1);
 await host.locator('[data-today]').click();
 await expect(all).toContainText('$200.00');
 await page.evaluate(()=>{window.scanError=true;});
 await page.clock.fastForward(21000);
 await expect(host.locator('[data-scan-status]')).toContainText('Previous results');
 await page.evaluate(()=>{window.scanError=false;});
 await page.selectOption('#report-platform','whatnot');
 await expect(all).toContainText('$0.00');
 await page.evaluate(()=>window.signOut());
 await expect(host).toBeEmpty();
 assert.deepEqual(errors,[]);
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
 await expect(account.locator('.handoff-row td:first-child')).toHaveText(['No tracking number','Tracking saved · packing open','Awaiting first carrier scan','Awaiting carrier update']);
 await account.getByText('Tracking saved · packing open · 1 order · $120.00',{exact:true}).click();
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
for (const width of [375,1366]) test(`saved label acceptance, packing warnings and carrier returns refresh once at ${width}px`,async t=>{
 const page=await browser.newPage({viewport:{width,height:900}});t.after(()=>page.close());
 await page.route('https://**',route=>route.abort());
 await page.clock.install({time:new Date('2026-12-24T18:45:00Z')});
 await page.addInitScript(()=>{
  const ids=['a','b','c'];
  const order=id=>({platform:'ebay',order_id:id,order_number:'ord-'+id,buyer:'user-'+id});
  window.stage=0;
  window.rpc=async (name,args)=>{
   if(name==='shipment_funds_account')return {data:null};
   if(name==='shipment_funds_worklist')return {data:{orders:ids.map(order),settings:{can_finance:true},
    packing:window.stage?[]:['a','b'].map(id=>({...order(id),tracking:'9400111000222000333001',due_at:'2026-12-25T06:00Z'})),
    packages:[{id:'p',carrier:'usps',tracking_number:'9400111000222000333001',orders:['ebay:a','ebay:b'],label_orders:['ebay:a','ebay:b'],
      last_checked_at:'2026-12-24T18:30:00Z',state:window.stage?'moving':'awaiting',accepted_at:window.stage?'2026-12-24T18:44:00Z':null},
      {id:'d',carrier:'usps',tracking_number:'9400111000222000333002',orders:['ebay:c'],label_orders:['ebay:c'],marketplace_delivered:true,state:'delivered'}],
    queue:ids.filter(id=>id==='c'||window.stage).map(id=>({...order(id),package_id:id==='c'?'d':'p',is_open:true,
       packing_note:id==='a'?'Active hold: missing watch <img>':id==='b'?'Reopened: send certificate':null}))}};
   if(name==='shipment_watch_financials')return {data:args._orders.map(o=>({...o,key:'ebay:'+o.order_id,sales_complete:true,currency:'USD',net_sales:150,payment:{fund:'held',held:100,checked:'2026-12-24T18:00Z'}}))};
   if(name==='shipment_funds_followup')return {data:args._orders.map(o=>({key:'ebay:'+o.order_id,issues_checked_at:'2026-12-24T18:40Z',
    exclusions:window.stage===2&&o.order_id!=='c'?['Carrier return to sender']:[]}))};
   throw Error(name);
  };
 });
 await page.route(origin+'/initSupabase.js',r=>r.fulfill({contentType:'text/javascript',
  body:'window.supabaseClient={rpc:window.rpc,auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange:()=>{}}};'}));
 await page.goto(origin+'/shipment-funds-report.html#shipping-handoff');
 const handoff=page.locator('#shipping-handoff .handoff-total dd'),scan=page.locator('#carrier-scans');
 await expect(handoff).toHaveText(['2','$300.00']);
 await expect(page.locator('#packing-open')).toContainText('Carrier awaiting parcel');
 await expect(page.locator('#first-scan .amount')).toHaveText('$0.00');
 await expect(scan.locator('[data-queue=deliveredOpen]')).toContainText('Marketplace reports delivery');
 await page.evaluate(()=>window.stage=1);await page.clock.fastForward(60000);
 await expect(handoff).toHaveText(['0','$0.00']);
 await expect(scan.locator('.amount')).toHaveText('$300.00');
 await scan.locator('[data-queue=open] summary').click();
 await expect(scan).toContainText('Active hold: missing watch <img>');
 await expect(scan).toContainText('Reopened: send certificate');
 await expect(scan.locator('img')).toHaveCount(0);
 await expect(scan.locator('[data-queue=open] li')).toHaveCount(2);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.evaluate(()=>window.stage=2);await page.clock.fastForward(60000);
 await expect(scan.locator('.amount')).toHaveText('$0.00');
 await expect(page.locator('#shipping-issues')).toContainText('Carrier return to sender');
 await expect(page.locator('#waiting-holds .amount')).toHaveText('$0.00');
});
for(const width of [375,1366])test(`shipping handoff separates packing, pickup and exceptions at ${width}px`,async t=>{
 const context=await browser.newContext({viewport:{width,height:940}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-24T01:10:00Z')});
 await page.addInitScript(()=>{
  const identity=id=>({platform:'ebay',order_id:id,order_number:'Order-'+id,buyer:'buyer-'+id});
  const entries=['A','B','C','D','E'].map(id=>({kind:'sale',ref:id,oid:'Order-'+id,order_id:id,order_status:'pending',cents:900}));
  const due_at='2026-12-25T07:59:59Z';
  window.handoffFixture=async(name,args)=>{
   if(name==='shipment_funds_account')return {data:{entries,ledger_cents:4500,verified_at:'2026-12-24T01:09Z'}};
   if(name==='shipment_funds_followup')return window.offline?{error:{message:'unavailable'}}:{data:entries.map(e=>({
     key:'ebay:'+e.order_id,issues_checked_at:'2026-12-24T01:08Z',
     issues:window.issueIds?.includes(e.order_id)?[{kind:'payment_dispute',case_id:'dispute-'+e.order_id,
       reference:'D-'+e.order_id,status:'ACTION_NEEDED',action_required:true,due_at:'2026-12-24T07:59:59Z'}]:[]
   }))};
   if(name==='shipment_funds_worklist')return {data:{settings:{can_finance:true},orders:['C','D'].map(identity),
    packing:[{...identity('A'),due_at:'2026-12-24T07:59:59Z'},{...identity('B'),tracking:'00012',due_at},
      {...identity('E'),tracking:'00033',due_at:'2026-12-20T07:59:59Z'},{...identity('C'),tracking:'00099',due_at}],
    packages:['C','D'].map(id=>({id,carrier:'usps',tracking_number:id==='C'?'00099':'00051',orders:['ebay:'+id],
      state:id==='C'?'awaiting':'unavailable',last_checked_at:'2026-12-24T01:08Z',due_at,
      accepted_at:window.scanned&&id==='D'?'2026-12-24T01:10Z':null})),
    queue:window.scanned?[{...identity('D'),package_id:'D',is_open:false}]:[]}};
   if(name==='shipment_watch_financials')return {data:args._orders.map(o=>({...o,key:'ebay:'+o.order_id,
     sales_complete:true,currency:'USD',net_sales:({A:100,B:125,C:175,D:200,E:220})[o.order_id]}))};
   throw Error(name);
  };
 });
 await page.route(origin+'/initSupabase.js',r=>r.fulfill({contentType:'text/javascript',
  body:'window.supabaseClient={rpc:window.handoffFixture,auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange:()=>{}}};'}));
 await page.goto(origin+'/shipment-funds-report.html#shipping-handoff');
 const handoff=page.locator('#shipping-handoff');
 await expect(handoff).toBeInViewport();
 await expect(handoff.locator('.handoff-total dd')).toHaveText(['4','$600.00']);
 await expect(page.locator('#report-account .handoff-held-total th')).toHaveText(['Shipping handoff ↓','4','$36.00']);
 await expect(page.locator('#report-account h3').first()).toContainText('4 orders · $36.00 held');
 await expect(handoff.locator('article h2')).toHaveText(['No tracking number','Tracking saved · packing open','Awaiting first carrier scan','Awaiting carrier update']);
 await expect(handoff.locator('.amount')).toHaveText(['$100.00','$125.00','$175.00','$200.00']);
 await expect(page.locator('#report-account .account-amount')).toHaveText('$45.00');
 await expect(page.locator('#report-account .handoff-row td:last-child')).toHaveText(['$9.00','$9.00','$9.00','$9.00']);
 await expect(page.locator('.handoff-review')).toContainText('Order-E');
 await expect(handoff).not.toContainText('Order-E');
 await expect(page.locator('#no-tracking summary')).toContainText('Due today');
 await expect(page.locator('#report-breakdown .report-total')).toContainText('$375.00');
 const exported=page.waitForEvent('download');
 await page.locator('#report-export').click();
 const csv=await readFile(await(await exported).path(),'utf8');
 assert.equal(csv.split('\r\n').length,6);
 assert.match(csv,/No tracking number/);
 assert.match(csv,/Tracking saved · packing open/);
 assert.doesNotMatch(csv,/NaN/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
 await handoff.screenshot({path:new URL(`../outputs/shipment-funds-report/handoff-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await page.locator('#no-tracking summary').click();
 await expect(page.locator('#no-tracking a')).toHaveAttribute('href','pending-orders.html?orderId=Order-A');
 await page.evaluate(()=>window.scanned=true);
 await page.clock.fastForward(60000);
 await expect(page.locator('#carrier-scans .amount')).toHaveText('$200.00');
 await expect(page.locator('#tracking-review .amount')).toHaveText('$0.00');
 await expect(handoff.locator('.handoff-total dd')).toHaveText(['3','$400.00']);
 await expect(page.locator('#report-account .handoff-held-total th')).toHaveText(['Shipping handoff ↓','3','$27.00']);
 await expect(page.locator('#no-tracking a')).toBeVisible();
 await page.evaluate(()=>window.issueIds=['A','C','D']);
 await page.clock.fastForward(60000);
 const aside=page.locator('#shipping-issues');
 await expect(aside.locator('summary b')).toHaveText(['$275.00','$200.00']);
 await expect(handoff.locator('.handoff-total dd')).toHaveText(['1','$125.00']);
 await expect(page.locator('#carrier-scans .amount')).toHaveText('$0.00');
 await expect(page.locator('#report-breakdown .report-total')).toContainText('$0.00');
 await expect(page.locator('#report-account .handoff-held-total th')).toHaveText(['Shipping handoff ↓','1','$9.00']);
 await expect(page.locator('#report-account .account-amount')).toHaveText('$18.00');
 await expect(page.locator('#first-scan')).not.toContainText('Order-C');
 await expect(page.locator('#carrier-scans')).not.toContainText('Order-D');
 await aside.locator('summary').first().click();
 await expect(aside.locator('a[href*="caseId=dispute-C"]')).toBeVisible();
 await expect(aside).toContainText('Due Dec 24, 2026, 2:59 AM ET');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 const exportRegular=page.waitForEvent('download');await page.locator('#report-export').click();
 const exportedRegular=await readFile(await(await exportRegular).path(),'utf8');
 assert.doesNotMatch(exportedRegular,/Order-[ACD]/);
 assert.equal(exportedRegular.split('\r\n').length,3);
 const exportAside=page.waitForEvent('download');await page.locator('#export-shipping-issues').click();
 const exportedAside=await readFile(await(await exportAside).path(),'utf8');
 assert.equal(exportedAside.split('\r\n').filter(l=>l.includes('Set aside · order issue')).length,3);
 assert.equal(exportedAside.split('\r\n').length,4);
 await aside.screenshot({path:new URL(`../outputs/shipment-funds-report/set-aside-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await page.evaluate(()=>window.offline=true);
 await page.clock.fastForward(60000);
 await expect(aside).toContainText('Issue checks unavailable');
 await expect(handoff.locator('.handoff-total dd')).toHaveText(['0','$0.00']);
 await page.evaluate(()=>{window.issueIds=[];window.offline=false;});
 await page.clock.fastForward(60000);
 await expect(aside).toBeHidden();
 await expect(handoff.locator('.handoff-total dd')).toHaveText(['3','$400.00']);
 await expect(page.locator('#carrier-scans .amount')).toHaveText('$200.00');
 await expect(page.locator('#report-account .account-amount')).toHaveText('$45.00');
 assert.deepEqual(errors,[]);
});
for(const width of [320,390,1366])test(`carrier forecasts show dated orders, switch to held dollars and keep selection after refresh at ${width}px`,async t=>{
 const context=await browser.newContext({viewport:{width,height:980}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-28T18:59Z')});
 await page.clock.pauseAt(new Date('2026-12-28T19:00Z'));
 await page.addInitScript(()=>{
   const ids=Array.from({length:18},(_,i)=>String(i));
   const checked='2026-12-28T18:50Z';
   const order=id=>({platform:'ebay',order_id:id,order_number:'order-'+id,delivery_windows:id==='13'?null:[['2026-12-29','2027-01-04']],
     release_estimates:id==='1'?['2027-01-02T12:00Z']:null});
   window.rpc=async(name,args)=>{
     if(name==='shipment_funds_account')return {data:null};
     if(name==='shipment_funds_worklist')return {data:{settings:{can_finance:true},orders:ids.map(order),packing:[],
       packages:ids.map((id,i)=>({id,carrier:'usps',tracking_number:'USPS-'+id,orders:['ebay:'+id],state:'moving',
         accepted_at:'2026-12-25T12:00Z',last_checked_at:checked,movement_checked_at:i===15?null:checked,
         last_movement_at:i===16?'2026-12-25T12:00Z':i>=15?'2026-12-26T12:00Z':checked,
         estimated_delivery_date:window.revised&&i===1?'2027-01-03':i<2?'2026-12-28':i<7?'2026-12-29':i<10?'2026-12-30':i===10?'2027-01-04':i===14?'2026-12-22':null,
         eta_checked_at:checked})),
       queue:ids.map(id=>({...order(id),package_id:id,is_open:id==='16'}))}};
     if(name==='shipment_watch_financials')return {data:args._orders.map(o=>({...o,key:'ebay:'+o.order_id,currency:'USD',
       sales_complete:true,net_sales:1200,payment:{fund:'held',held:870,checked}}))};
     if(name==='shipment_funds_followup')return {data:args._orders.map(o=>({key:'ebay:'+o.order_id,issues_checked_at:checked}))};
     throw Error(name);
   };
 });
 await page.route(origin+'/initSupabase.js',r=>r.fulfill({contentType:'text/javascript',
   body:'window.supabaseClient={rpc:window.rpc,auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange:()=>{}}};'}));
 await page.goto(origin+'/shipment-funds-report.html#carrier-scans');
 const card=page.locator('#carrier-scans'),graph=card.locator('#transit-forecast');
 await expect(card.locator(':scope > .movement-summary .movement-recent')).toContainText('15 orders');
 await expect(card.locator(':scope > .movement-summary .movement-outsideStalled')).toContainText('$19,200.00');
 await expect(graph.locator('.forecast-total')).toHaveText('13 orders · $15,600.00');
 await expect(graph.locator('.forecast-key')).toContainText('Carrier ETA · 11');
 await expect(graph.locator('time')).toHaveText(['Today','Tue, Dec 29','Wed, Dec 30','Mon, Jan 4']);
 await expect(graph.locator('.undated summary b')).toHaveText(['$1,200.00','$1,200.00']);
 await expect(graph.locator('[data-queue=delivery-2027-01-04] i').first()).toHaveAttribute('style','width:20%');
 await expect(graph.locator('[data-queue=delivery-2027-01-04] i').last()).toHaveAttribute('style','width:40%');
 await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
 const shot=name=>card.screenshot({path:new URL(`../outputs/shipment-funds-report/${name}-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await shot('forecast');
 await graph.locator('[data-option=fallback]').uncheck();
 await expect(graph.locator('.forecast-total')).toHaveText('11 orders · $13,200.00');
 await graph.locator('[data-option=fallback]').check();
 await graph.locator('[data-option=includeChecks]').check();
 await expect(graph.locator('.forecast-total')).toHaveText('14 orders · $16,800.00');
 await graph.getByRole('button',{name:'Funds release'}).click();
 await expect(graph.locator('.forecast-total')).toHaveText('14 orders · $12,180.00');
 await expect(graph.locator('.forecast-key')).toContainText('eBay estimate · 1');
 const dec=graph.locator('[data-queue=release-2026-12-31]');
 await dec.locator('summary').click();
 await expect(dec.locator('li')).toHaveCount(5);
 await expect(dec.locator('p')).toContainText('6 orders · $5,220.00');
 await expect(dec.locator('li').first()).toContainText('Projected release · Thu, Dec 31');
 await expect(dec.locator('li b').first()).toHaveText('$870.00 held');
 await expect(graph.locator('h3')).toContainText('Includes tracking checks');
 await expect(dec.locator('li a').first()).toHaveAttribute('href',/ebay-order-history/);
 await page.evaluate(()=>window.revised=true);await page.clock.fastForward(60000);
 await expect(graph.locator('[data-option=includeChecks]')).toBeChecked();
 await expect(graph.getByRole('button',{name:'Funds release'})).toHaveAttribute('aria-pressed','true');
 await expect(dec.locator('.scan-orders')).toBeVisible();
 await expect(graph.locator('[data-queue=release-2027-01-02] li')).toContainText('Carrier ETA · Sun, Jan 3');
 await dec.locator('summary').click();
 await shot('projected');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);
});
for(const width of [375,1366])test(`first-scan delays lead the list, pending checks stay separate and new movement clears the alert at ${width}px`,async t=>{
 const context=await browser.newContext({viewport:{width,height:950}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage();
 await page.clock.install({time:new Date('2026-12-26T19:59Z')});
 await page.clock.pauseAt(new Date('2026-12-26T20:00Z'));
 await page.addInitScript(()=>{
   const order=id=>({platform:'ebay',order_id:id,order_number:'order-'+id});
   const ids=['expensive','later','pickup','check','closed'];
   const checked='2026-12-26T19:55Z',first='2026-12-25T14:00Z';
   window.rpc=async(name,args)=>{
     if(name==='shipment_funds_account')return {data:null};
     if(name==='shipment_funds_worklist')return {data:{settings:{can_finance:true},orders:ids.map(order),packing:[],
       packages:ids.map(id=>({id,carrier:'usps',tracking_number:'USPS-'+id,orders:['ebay:'+id],state:'moving',
         accepted_at:first,last_checked_at:checked,movement_checked_at:id==='check'?null:checked,
         last_movement_at:id==='expensive'||(id==='pickup'&&window.moved)?'2026-12-26T19:25Z':id==='later'?'2026-12-25T17:15Z':first,
         ...(id==='closed'?{accepted_at:'2026-12-14T12:43Z',last_movement_at:'2026-12-14T12:43Z'}:{})})),
       queue:ids.map(id=>({...order(id),package_id:id,is_open:id!=='closed'}))}};
     if(name==='shipment_watch_financials')return {data:args._orders.map(o=>({...o,key:'ebay:'+o.order_id,currency:'USD',
       sales_complete:true,net_sales:[20000,3750,215,470,1550][ids.indexOf(o.order_id)],payment:{fund:'held',held:175,checked}}))};
     if(name==='shipment_funds_followup')return {data:args._orders.map(o=>({key:'ebay:'+o.order_id,issues_checked_at:checked}))};
     throw Error(name);
   };
 });
 await page.route(origin+'/initSupabase.js',r=>r.fulfill({contentType:'text/javascript',
   body:'window.supabaseClient={rpc:window.rpc,auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange:()=>{}}};'}));
 await page.goto(origin+'/shipment-funds-report.html#carrier-scans');
 const card=page.locator('#carrier-scans'),main=card.locator(':scope > .movement-summary'),open=card.locator('[data-queue=open]');
 await expect(main.locator('.movement-alert > span:last-child')).toHaveText('$1,765.00');
 await expect(main.locator('.movement-total > span:last-child')).toHaveText('$5,515.00');
 await expect(open.locator('.movement-alert > span:last-child')).toHaveText('$215.00');
 await expect(open.locator('.movement-verify > span:last-child')).toHaveText('$470.00');
 await expect(card.locator('[data-queue=closed] .movement-alert > span:last-child')).toHaveText('$1,550.00');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
 await card.screenshot({path:new URL(`../outputs/shipment-funds-report/movement-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await open.locator('summary').click();
 await expect(open.locator('li').first()).toContainText('order-pickup');
 await expect(open.locator('li').nth(1)).toContainText('order-later');
 await expect(open.locator('.movement-age')).toHaveText(['1 day 6 hr since last scan','1 day 2 hr 45 min since last scan']);
 await expect(open.locator('.movement-status .invsto-state')).toHaveText(['Invsto · Open','Invsto · Open']);
 await expect(open.locator('li > .invsto-state')).toHaveText(['Invsto · Open','Invsto · Open']);
 await expect(open.locator('.movement-age').nth(1)).toHaveAttribute('datetime','PT1605M');
 await expect(open.locator('.movement-times').nth(1)).toContainText('Last scan Dec 25, 2026, 12:15 PM ET');
 await expect(open.locator('.movement-times').nth(1)).toContainText('Checked Dec 26, 2026, 2:55 PM ET');
 await expect(open.locator('li').filter({hasText:'order-check'}).locator('.movement-age')).toHaveCount(0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await open.screenshot({path:new URL(`../outputs/shipment-funds-report/elapsed-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await page.evaluate(()=>window.moved=true);await page.clock.fastForward(60000);
 await expect(open.locator('.movement-alert')).toHaveCount(0);
 await expect(open.locator('.movement-age')).toHaveText(['1 day 2 hr 46 min since last scan']);
 await card.locator('[data-queue=closed] summary').click();
 await expect(card.locator('[data-queue=closed] .movement-age')).toHaveText('12 days 7 hr 18 min since last scan');
 await expect(card.locator('[data-queue=closed] .movement-status .invsto-state')).toHaveText('Invsto · Closed');
 await card.locator('[data-queue=closed]').screenshot({path:new URL(`../outputs/shipment-funds-report/closed-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await expect(main.locator('.movement-alert > span:last-child')).toHaveText('$1,550.00');
 await expect(open.locator('li').first()).toContainText('order-later');
});
for(const width of [375,1366])test(`stalled tracking groups rank by top order across both queues, refresh and retain order details at ${width}px`,async t=>{
 const context=await browser.newContext({viewport:{width,height:950}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-26T19:59Z')});
 await page.clock.pauseAt(new Date('2026-12-26T20:00Z'));
 await page.addInitScript(()=>{
   const order=id=>({platform:'ebay',order_id:id,order_number:'order-'+id});
   const amounts={low:30,other:950,big:1000,medium:50,second:900,waiting:5500,issue:6000};
   const checked='2026-12-26T19:55Z',first='2026-12-23T14:00Z';
   const trackers=[['9400000000000000000010',['second','other','issue']],['9400000000000000000002',['low','big','medium']],['NO-SCAN',['waiting']]];
   window.rpc=async(name,args)=>{
     if(name==='shipment_funds_account')return {data:null};
     if(name==='shipment_funds_worklist')return {data:{settings:{can_finance:true},orders:Object.keys(amounts).map(order),packing:[],
       packages:trackers.map(([id,keys],i)=>({id,carrier:'usps',tracking_number:id,orders:keys.map(k=>'ebay:'+k),state:'moving',
         accepted_at:first,last_checked_at:checked,movement_checked_at:checked,
         last_movement_at:i===2?first:window.moved&&i===1?'2026-12-26T19:43Z':'2026-12-25T17:15Z'})),
       queue:trackers.flatMap(([id,keys])=>keys.map(k=>({...order(k),package_id:id,is_open:k==='medium'})))}};
     if(name==='shipment_watch_financials')return {data:args._orders.map(o=>({...o,key:'ebay:'+o.order_id,currency:'USD',
       sales_complete:true,net_sales:amounts[o.order_id],payment:{fund:'held',held:100,checked}}))};
     if(name==='shipment_funds_followup')return {data:args._orders.map(o=>({key:'ebay:'+o.order_id,issues_checked_at:checked,
       exclusions:o.order_id==='issue'?['Payment dispute']:[]}))};
     throw Error(name);
   };
 });
 await page.route(origin+'/initSupabase.js',r=>r.fulfill({contentType:'text/javascript',
   body:'window.supabaseClient={rpc:window.rpc,auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange:()=>{}}};'}));
 await page.goto(origin+'/shipment-funds-report.html#carrier-scans');
 const combined=page.locator('[data-queue=stalled-groups]'),closed=page.locator('[data-queue=closed]');
 await expect(combined.locator('summary')).toContainText('5 orders · 2 tracking groups');
 await expect(combined.locator('summary b')).toHaveText('$2,930.00');
 await combined.locator('summary').click();
 const labels=combined.locator('.stalled-group');
 await expect(labels.locator('h3')).toHaveText(['Tracking 9400000000000000000002','Tracking 9400000000000000000010']);
 await expect(labels.locator('header b')).toHaveText(['Net total $1,080.00','Net total $1,850.00']);
 await expect(labels.first().locator('header')).toContainText('Highest order $1,000.00');
 await expect(combined.locator('li b')).toHaveText(['$1,000.00','$50.00','$30.00','$950.00','$900.00']);
 await expect(labels.first().locator('.invsto-state')).toHaveText(['Invsto · Closed','Invsto · Open','Invsto · Closed']);
 await expect(combined.locator('.movement-age')).toHaveCount(5);
 await expect(combined.getByRole('link',{name:/order-medium/})).toHaveAttribute('href','pending-orders.html?orderId=order-medium');
 await expect(combined.getByRole('link',{name:/order-big/})).toHaveAttribute('href','ebay-order-history.html?focusOrder=order-big&allDates=1');
 assert.equal(await combined.locator('.scan-orders').evaluate(el=>el.scrollWidth>el.clientWidth),false);
 await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
 await combined.screenshot({path:new URL(`../outputs/shipment-funds-report/stalled-groups-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await closed.locator('summary').click();
 await expect(closed.locator('li b')).toHaveText(['$5,500.00','$1,000.00','$30.00','$950.00','$900.00']);
 await expect(closed.locator('.stalled-group header b')).toHaveText(['Net total $1,030.00','Net total $1,850.00']);
 await page.evaluate(()=>window.moved=true);await page.clock.fastForward(60000);
 await expect(combined.locator('summary b')).toHaveText('$1,850.00');
 await expect(labels).toHaveCount(1);
 await expect(labels.first()).toBeVisible();
 await expect(combined.locator('li b')).toHaveText(['$950.00','$900.00']);
 assert.deepEqual(errors,[]);
});
for(const width of [375,1366])test(`carrier totals and order links follow live queue changes independently of payment reloads at ${width}px`,async t=>{
 const context=await browser.newContext({viewport:{width,height:950}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-04T01:59Z')});
 await page.clock.pauseAt(new Date('2026-12-04T02:00Z'));
 await page.addInitScript(()=>{
   const mk=(id,amount)=>({kind:'sale',ref:id,oid:'order-'+id,order_id:id,order_status:'fulfilled',cents:amount});
   window.accountFixture={verified_at:'2026-12-04T01:30Z',ledger_cents:15600,entries:[mk('a',9000),mk('e',6600)]};
   window.queue=[
    {platform:'ebay',order_id:'a',order_number:'order-a',is_open:true,buyer:'<img onerror=alert(1)>',package_id:'package-0'},
    {platform:'ebay',order_id:'e',order_number:'order-e',is_open:true,buyer:'sample',package_id:'package-0',shared_label:true},
    {platform:'ebay',order_id:'b',order_number:'order-b',is_open:true,package_id:'package-1'}
   ];
 });
 await page.goto(origin+'/shipment-funds-report.html');
 const panel=page.locator('.scan-split'),open=panel.locator('[data-queue="open"]'),closed=panel.locator('[data-queue="closed"]');
 await expect(open.locator('summary b')).toHaveText('$400.00');await expect(closed).toContainText('$0.00');
 const delivered=panel.locator('[data-queue="deliveredOpen"]');
 await expect(page.locator('#carrier-scans > .movement-summary .movement-total')).toContainText('Total stalled for 24h+ · 2 orders');
 await expect(open.locator('.movement-total span:last-child')).toHaveText('$400.00');
 await expect(open.locator('.movement-later span:last-child')).toHaveText('$400.00');
 await expect(closed.locator('.movement-pickup > span:last-child')).toHaveText('$0.00');
 await expect(delivered.locator('.movement-summary')).toHaveCount(0);
 await expect(delivered.locator('summary b')).toHaveText('$50.00');
 await delivered.locator('summary').click();
 await expect(delivered.getByRole('link')).toHaveAttribute('href','pending-orders.html?orderId=order-b');
 await expect(delivered.locator('.invsto-state')).toHaveText('Invsto · Open');
 await delivered.locator('summary').click();
 await open.locator('summary').click();
 await expect(open.getByRole('link',{name:/order-e/})).toHaveAttribute('href','pending-orders.html?orderId=order-e');
 await expect(open.locator('.invsto-state')).toHaveText(['Invsto · Open','Invsto · Open']);
 await expect(open.locator('img')).toHaveCount(0);
 const credit=page.locator('#report-account [data-stage="accepted_open"]');
 await expect(credit.locator('summary')).toContainText('$156.00');
 await credit.locator('summary').click();
 await expect(credit.getByRole('link',{name:'order-a',exact:true})).toHaveAttribute('href','pending-orders.html?orderId=order-a');
 await page.evaluate(()=>{window.queue[0].is_open=false;});
 await page.clock.fastForward(60000);
 await expect(open.locator('summary b')).toHaveText('$300.00');
 await expect(open.locator('.movement-total span:last-child')).toHaveText('$300.00');
 await expect(closed.locator('.movement-total span:last-child')).toHaveText('$100.00');
 await expect(open.locator('.movement-note')).toContainText('Moved, then stalled for 24h+');
 await expect(open.locator('.movement-age')).toHaveText('1 day 4 hr 1 min since last scan');
 await expect(closed.locator('.movement-age')).toHaveText('1 day 4 hr 1 min since last scan');
 await expect(open).toContainText('9400000000000000000000');
 await expect(closed.locator('summary b')).toHaveText('$100.00');
 await expect(open.getByRole('link')).toBeVisible();
 await expect(credit.locator('summary')).toContainText('$66.00');
 await expect(page.locator('#report-account [data-stage="accepted_closed"] summary')).toContainText('$90.00');
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.name==='shipment_watch_financials').length),1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
 await page.locator('#carrier-scans').screenshot({path:new URL(`../outputs/shipment-funds-report/queue-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await closed.locator('summary').click();
 await expect(closed.getByRole('link')).toHaveAttribute('href','ebay-order-history.html?focusOrder=order-a&allDates=1');
 await expect(open.locator('.invsto-state')).toHaveText('Invsto · Open');
 await expect(closed.locator('.invsto-state')).toHaveText('Invsto · Closed');
 await page.evaluate(()=>window.queue=[]);
 await page.clock.fastForward(60000);
 await expect(panel.locator('[data-queue="unknown"]')).toContainText('Queue status unverified');
 await panel.locator('[data-queue=unknown] summary').click();
 await expect(panel.locator('[data-queue=unknown] .invsto-state')).toHaveText('Invsto · Unverified');
 await expect(closed).toHaveCount(0);
 await page.evaluate(()=>window.failQueue=true);
 await page.clock.fastForward(60000);
 await expect(page.locator('#report-summary')).toContainText('Pending Orders could not be checked');
 await expect(page.locator('#report-account [data-stage="accepted_unknown"] summary')).toContainText('$90.00');
 await expect(panel).toHaveCount(0);
 await expect(page.locator('#carrier-scans > .movement-summary .movement-total span:last-child')).toHaveText('$100.00');
 await page.evaluate(()=>window.signOut());await expect(page.locator('#report-summary')).toBeEmpty();
 assert.deepEqual(errors,[]);
});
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
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.name==='shipment_watch_index').length),0);
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.name==='shipment_funds_worklist').length),4);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.evaluate(()=>window.mode='wait');
 const pending=page.waitForEvent('popup');await button.click();const helper=await pending;
 await expect(button).toBeDisabled();
 await expect(page.locator('#report-status')).toHaveText('Checking eBay holds in Seller Hub…');
 await page.evaluate(()=>window.signOut());await expect(card).toHaveCount(0);
 await expect.poll(()=>helper.isClosed()).toBe(true);
 assert.deepEqual(errors,[]);
});
for(const width of [390,820,1366])test(`shipment cards keep scanned, pre-transit and verification orders separate at ${width}px`,async t=>{
 const context=await browser.newContext({viewport:{width,height:960}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-04T02:00Z')});
 await page.addInitScript(()=>{
  const orders=['scanned','late','today','later','check'].map(order_id=>({platform:'ebay',order_id,order_number:'order-'+order_id}));
  window.fixture=async(name,args)=>{
   if(name==='shipment_funds_account')return {data:null};
   if(name==='shipment_funds_worklist')return {data:{settings:{can_finance:true},orders,
    queue:orders.map(o=>({...o,package_id:'p-'+o.order_id,is_open:false})),packages:orders.map(({order_id:id},i)=>({
    id:'p-'+id,orders:['ebay:'+id],carrier:'fedex',tracking_number:'00123'+i,
    state:i===4?'unavailable':i===0?'moving':'awaiting',
    accepted_at:i===0 || (window.pickedUp && id==='today')?'2026-12-04T01:00Z':null,
    due_at:[null,'2026-12-04T00:30Z','2026-12-04T04:30Z','2026-12-04T05:30Z','2026-12-05T04:30Z'][i],
    check_failed:id==='check' && Boolean(window.checkFailed),
    last_checked_at:'2026-12-04T01:55Z'
   }))}};
   if(name==='shipment_watch_financials')return {data:args._orders.map(({order_id:id})=>({
    key:'ebay:'+id,currency:'USD',sales_complete:true,net_sales:({scanned:900,late:100,today:220,later:11,check:70})[id]
   }))};
   if(name==='shipment_funds_followup')return {data:args._orders.map(o=>({key:'ebay:'+o.order_id,issues_checked_at:'2026-12-04T01:55Z'}))};
   throw Error(name);
  };
 });
 await page.route(origin+'/initSupabase.js',r=>r.fulfill({contentType:'text/javascript',
   body:'window.supabaseClient={rpc:window.fixture,auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange:()=>{}}};'}));
 await page.goto(origin+'/shipment-funds-report.html#first-scan');
 const stage=page.locator('#first-scan'),review=page.locator('#tracking-review'),scanned=page.locator('#carrier-scans');
 await expect(stage).toBeInViewport();
 await expect(page.locator('.shipment-card .amount')).toHaveText(['$331.00','$70.00','$900.00']);
 await expect(stage.locator('summary b')).toHaveText(['$100.00','$220.00','$11.00']);
 await expect(page.locator('#report-breakdown .report-total')).toContainText('$1,301.00');
 await expect(stage).not.toContainText('order-check');
 await expect(review).not.toContainText('order-today');
 await expect(scanned).not.toContainText('order-today');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 if(width===1366){
   await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
   await page.screenshot({path:new URL('../outputs/shipment-funds-report/stages.png',import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 }
 await stage.getByText('Due today',{exact:false}).click();
 await expect(stage.getByRole('link')).toHaveAttribute('href','shipment-watch.html?shipment=p-today');
 await page.locator('#report-jumps a[href="#tracking-review"]').click();
 await expect(review).toBeInViewport();
 await expect(page.locator('#shipping-handoff')).toContainText('Handoff total unavailable');
 await expect(review.locator('h2')).toHaveText('Awaiting carrier update');
 await expect(review).toContainText('We haven’t received a pickup scan yet');
 await expect(review.locator('summary')).toContainText('Due later · no scan confirmed');
 await expect(review.locator('.needs-review')).toHaveCount(0);
 await review.locator('summary').click();
 await expect(review.getByRole('link')).toHaveAttribute('href','shipment-watch.html?shipment=p-check');
 await expect(review).toContainText('Package due Dec 4, 2026, 11:30 PM ET');
 await page.evaluate(()=>window.pickedUp=true);
 await page.clock.fastForward(60000);
 await expect(page.locator('.shipment-card .amount')).toHaveText(['$111.00','$70.00','$1,120.00']);
 await expect(stage).not.toContainText('order-today');
 await expect(scanned).toContainText('order-today');
 await expect(review.getByRole('link')).toBeVisible();
 await page.evaluate(()=>window.checkFailed=true);
 await page.clock.fastForward(60000);
 await expect(review.locator('h2')).toHaveText('Tracking needs attention');
 await expect(review.locator('.needs-review')).toContainText('Tracking check failed');
 await expect(page.locator('#report-jumps a[href="#tracking-review"]')).toContainText('Tracking needs attention');
 await expect(review.locator('.amount')).toHaveText('$70.00');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
});

for(const width of [390,1366])test(`shipment report renders accurate totals and exports all unique orders at ${width}px`,async t=>{
 const context=await browser.newContext({viewport:{width,height:950}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-04T02:00Z')});
 await page.goto(origin+'/shipment-funds-report.html');await expect(page.locator('#report-status')).toContainText('Report ready');
 const cards=page.locator('#report-summary article');await expect(page.locator('#carrier-scans')).toContainText('1 order');await expect(page.locator('#carrier-scans')).toContainText('$100.00');
 const waitingCard=page.locator('#waiting-holds'),overdueCard=page.locator('#overdue-holds');
 await expect(cards).toHaveCount(7);
 await expect(page.locator('#report-summary')).not.toContainText('Delivery not confirmed');
 await expect(page.locator('#first-scan')).toContainText('Awaiting first carrier scan');
 await expect(page.locator('#first-scan .amount')).toHaveText('$0.00');
 await expect(page.locator('#first-scan details')).toHaveCount(0);
 await expect(page.locator('#tracking-review')).toContainText('Tracking needs attention');
 await expect(page.locator('#tracking-review .amount')).toHaveText('$300.00');
 await expect(page.locator('#report-breakdown .report-total')).toContainText('$400.00');
 await expect(page.locator('#report-breakdown')).toContainText('Tracking needs attention');
 await expect(page.locator('#report-breakdown')).toContainText('A pickup scan can appear after handoff');
 await expect(waitingCard).toContainText('Delivered · under 2 days');
 await expect(overdueCard).toContainText('2 days after delivery · still on hold');
 await expect(waitingCard).toContainText('$20.00');await expect(waitingCard).toContainText('1 of 1 amount verified');
 await expect(waitingCard.locator('output')).toContainText('$20.00 · 1 order');
 await expect(waitingCard.locator('output')).toContainText('Dec 5, 8:00:00 AM EST');
 await expect(waitingCard.locator('.hold-readout button:visible')).toHaveCount(0);
 await expect(overdueCard.locator('.hold-timeline')).toHaveCount(0);
 await expect(page.locator('#report-coverage')).toContainText('Stopped packages are excluded');
 await expect(overdueCard).toContainText('$40.00');await expect(page.locator('#report-held-rows tr:not(.tracking-group)')).toHaveCount(1);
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
 await waitingCard.getByRole('button',{name:'View waiting orders'}).click();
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
 await overdueCard.getByRole('button',{name:'View eBay call list'}).click();
 await expect(page.locator('#report-held-view')).toHaveValue('overdue');
 await expect(page.locator('#report-held-count')).toContainText('1 unique order · $40.00');
 await expect(page.locator('#report-held-rows')).not.toContainText('order-f');
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);
 await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
 await page.screenshot({path:new URL(`../outputs/shipment-funds-report/report-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1'),fullPage:true});
 const download=page.waitForEvent('download');await page.locator('#report-export').click();const csv=await readFile(await(await download).path(),'utf8');
 assert.equal(csv.split('\r\n').length,7);assert.doesNotMatch(csv,/order-c/);assert.match(csv,/excluded_issue/);
 assert.deepEqual([...new Set(await page.evaluate(()=>calls.map(c=>c.name)))],['shipment_funds_account','shipment_funds_worklist','shipment_watch_financials','shipment_funds_followup','shipment_carrier_day']);
 await page.evaluate(()=>window.failFollowup=true);await page.locator('#report-refresh').click();await expect(page.locator('#report-status')).toContainText('unverified');
 await expect(waitingCard).toContainText('0 orders');await expect(page.locator('#report-call-export')).toBeDisabled();
 await expect(page.locator('.hold-timeline')).toHaveCount(0);
 await expect(page.locator('#shipping-issues')).toContainText('Issue checks unavailable');
 await expect(page.locator('#tracking-review .amount')).toHaveText('$0.00');
 await page.evaluate(()=>{window.failFinance=true;window.failFollowup=false;});await page.locator('#report-refresh').click();await expect(page.locator('#report-status')).toContainText('unverified amounts');
 await expect(page.locator('#tracking-review .amount')).toHaveText('Unverified');
 await expect(page.locator('.handoff-total dd')).toHaveText(['1','Unverified']);
 await expect(page.locator('#report-coverage')).toContainText('Financial loading failed for 6 orders');assert.deepEqual(errors,[]);
});
test('the timeline tracks saved deliveries and issues, fails closed, and rolls off on the exact cutoff',async t=>{
 const context=await browser.newContext({viewport:{width:375,height:850},hasTouch:true,timezoneId:'America/Los_Angeles'});
 t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-23T14:56Z')});
 await page.clock.pauseAt(new Date('2026-12-23T14:57Z'));
 await page.addInitScript(()=>{
  const checked='2026-12-23T14:24Z';
  const orders=['a','b','c','d'].map(order_id=>({platform:'ebay',order_id,order_number:'o-'+order_id}));
  const held={a:11.05,b:28.35,c:100.20,d:60.90};
  window.calls=[];
  window.testRpc=async(name,args)=>{
   window.calls.push(name);
   if(name==='shipment_funds_account')return {data:null};
   if(name==='shipment_funds_worklist')return {data:{orders,queue:[],settings:{can_finance:true},packages:[
    {id:'shared',orders:['ebay:a','ebay:b'],delivered_at:'2026-12-21T15:01:30Z'},
    {id:'last',orders:['ebay:c'],delivered_at:'2026-12-23T02:47:28Z'},
    {id:'incoming',orders:['ebay:d'],delivered_at:window.delivery}
   ]}};
   if(name==='shipment_watch_financials')return {data:args._orders.map(({order_id:id})=>({
    key:'ebay:'+id,currency:'USD',payment:{fund:'held',held:held[id],credit:held[id],checked}
   }))};
   if(name==='shipment_funds_followup')return window.offline?{error:{message:'Unable to verify'}}:
    {data:args._orders.map(({order_id:id})=>({key:'ebay:'+id,issues_checked_at:checked,
     exclusions:window.blocked?.[id]?[window.blocked[id]]:[],ebay_shipping:{status:id==='a'?'label_created':'delivered',checked}}))};
   throw Error(name);
  };
 });
 await page.route(origin+'/initSupabase.js',r=>r.fulfill({contentType:'text/javascript',
  body:'window.supabaseClient={rpc:window.testRpc,auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange:fn=>window.signOut=()=>fn("SIGNED_OUT")}};'}));
 await page.goto(origin+'/shipment-funds-report.html#waiting-holds');
 const card=page.locator('#waiting-holds'), value=card.locator('output'), amount=card.locator('.amount');
 const tick=async()=>{await page.clock.fastForward(60000);await expect(page.locator('#report-refresh')).toBeEnabled();};
 await expect(amount).toHaveText('$139.60');
 await expect(card.locator('.hold-timeline')).toBeInViewport();
 await page.locator('#report-jumps a[href="#carrier-scans"]').tap();
 await expect(page.locator('#carrier-scans')).toBeInViewport();
 await page.locator('#report-jumps a[href="#waiting-holds"]').tap();
 await expect(value).toBeInViewport();
 await expect(value).toContainText('$139.60 · 3 orders');
 await expect(value).toContainText('Dec 24, 9:47:28 PM EST');
 await card.getByRole('button',{name:'Previous 48-hour time'}).tap();
 await expect(value).toContainText('$39.40 · 2 orders');
 await card.getByRole('button',{name:'Next 48-hour time'}).tap();
 await card.locator('.hold-tick').first().tap();
 await expect(value).toContainText('Dec 23, 10:01:30 AM EST');
 await card.locator('.hold-tick').last().tap();
 await expect(value).toContainText('$139.60');
 await card.getByRole('button',{name:'View waiting orders'}).tap();
 await page.locator('#report-ebay-status').selectOption('label_created');
 await expect(page.locator('#report-held-count')).toHaveText('1 unique order · $11.05');
 await expect(value).toContainText('$139.60');
 await page.evaluate(()=>{window.delivery='2026-12-22T01:10Z';});
 await tick();
 await expect(value).toContainText('$200.50 · 4 orders');
 await page.evaluate(()=>{window.blocked={b:'Open return',c:'Open dispute'};});
 await tick();
 await expect(amount).toHaveText('$71.95');
 await expect(value).toContainText('$71.95 · 2 orders');
 await expect(value).toContainText('Dec 23, 8:10:00 PM EST');
 await page.evaluate(()=>{window.offline=true;});
 await tick();
 await expect(amount).toHaveText('$0.00');
 await expect(card.locator('.hold-timeline')).toHaveCount(0);
 await expect(card.locator('.hold-timeline-empty')).toContainText('48-hour release graph');
 await expect(page.locator('#report-status')).toContainText('unverified');
 await page.evaluate(()=>{window.offline=false;});
 await tick();
 await expect(value).toContainText('$71.95');
 const calls=await page.evaluate(()=>window.calls);
 assert.equal(calls.filter(name=>name==='shipment_watch_financials').length,1);
 await page.clock.fastForward(29999);
 await expect(amount).toHaveText('$71.95');
 await page.clock.fastForward(1);
 await expect(amount).toHaveText('$60.90');
 await expect(value).toContainText('$60.90 · 1 order');
 await expect(page.locator('#report-held-count')).toContainText('0 unique orders');
 await expect(page.locator('#overdue-holds .amount')).toHaveText('$0.00');
 const beforeSignOut=await page.evaluate(()=>window.calls);
 assert.deepEqual(beforeSignOut.filter(name=>name!=='shipment_carrier_day'),calls.filter(name=>name!=='shipment_carrier_day'));
 await page.evaluate(()=>window.signOut());
 await page.clock.fastForward(16*60000);
 assert.deepEqual(await page.evaluate(()=>window.calls),beforeSignOut);
 await expect(card).toHaveCount(0);
 assert.deepEqual(errors,[]);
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
    if(name==='shipment_funds_worklist')return {data:{packages:packs,orders:rows,queue:[],settings:{can_finance:true}}};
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

test('routine checks revisit only new, changed or failed orders and full export cannot expand the live cache',async t=>{
 const context=await browser.newContext({viewport:{width:390,height:920}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-04T01:00Z')});
 await page.clock.pauseAt(new Date('2026-12-04T01:01Z'));
 await page.addInitScript(()=>{
  window.log=[];window.revision=1;window.resurfaced=false;window.failOnce=true;window.exportsRead=0;
  const saved=Array.from({length:180},(_,i)=>({order_id:String(i),order_number:'order-'+i,platform:'ebay'}));
  const source=(orders,extra)=>({settings:{can_finance:true},history_orders:saved.length-orders.length,orders,
   packages:orders.map(o=>({id:'pkg-'+o.order_id,orders:['ebay:'+o.order_id],
    state:o.order_id==='1'?'awaiting':'delivered',delivered_at:o.order_id==='1'?null:'2026-11-01T15:00Z'})),...extra});
  window.workRpc=async(name,args)=>{
   if(name==='shipment_funds_account')return {data:null};
   if(name==='shipment_watch_index'){
    window.exportsRead++;
    return {data:source(saved,{})};
   }
   if(name==='shipment_funds_scan_queue')return {data:[]};
   if(name==='shipment_funds_worklist'){
    const active=saved.slice(0,51).map((o,i)=>({...o,revision:[i===1?window.revision:1]}));
    if(window.resurfaced)active.push(saved[179]);
    return {data:source(active,{queue:[]})};
   }
   if(name==='shipment_watch_financials'){
    const ids=args._orders.map(r=>r.order_id);
    window.log.push(ids);
    if(window.failOnce && ids.includes('50')){window.failOnce=false;return {error:{message:'temporary failure'}};}
    return {data:ids.map(id=>({...saved[+id],key:'ebay:'+id,currency:'USD',sales_complete:true,
     net_sales:id==='1'?window.revision*10:10,payment:id==='179'?{fund:'held',credit:19,held:19,checked:'2026-12-04T00:50:00Z'}:{fund:'available'}}))};
   }
   if(name==='shipment_funds_followup')return {data:args._orders.map(o=>({key:'ebay:'+o.order_id,issues_checked_at:'2026-12-04T00:52Z',exclusions:[]}))};
   throw Error(name);
  };
 });
 await page.route(origin+'/initSupabase.js',r=>r.fulfill({contentType:'text/javascript',
    body:'window.supabaseClient={rpc:window.workRpc,auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange:fn=>window.signOut=()=>fn("SIGNED_OUT")}};'}));
 await page.goto(origin+'/shipment-funds-report.html');
 const tick=async(ms=60000)=>{await page.clock.fastForward(ms);await expect(page.locator('#report-refresh')).toBeEnabled();};
 const requested=()=>page.evaluate(()=>window.log.splice(0).flat());
 await expect(page.locator('#report-scope')).toContainText('51 orders');
 await expect(page.locator('#report-scope')).toContainText('129 earlier deliveries');
 await expect(page.locator('#report-coverage')).toContainText('Financial loading failed for 1 order');
 assert.equal((await requested()).length,51);
 await tick();assert.deepEqual(await requested(),['50']);
 await tick();assert.deepEqual(await requested(),[]);
 await page.evaluate(()=>{window.revision++;window.resurfaced=true;});await tick();
 assert.deepEqual(await requested(),['1','179']);
 await expect(page.locator('#first-scan .amount')).toHaveText('$20.00');
 await expect(page.locator('#overdue-holds .amount')).toHaveText('$19.00');
 await page.evaluate(()=>{window.resurfaced=false;});await tick();
 await expect(page.locator('#overdue-holds .amount')).toHaveText('$0.00');
 assert.deepEqual(await requested(),[]);
 assert.equal(await page.evaluate(()=>window.exportsRead),0);
 const dl=page.waitForEvent('download');await page.locator('#report-history').click();
 const history=await readFile(await (await dl).path(),'utf8');
 assert.equal(history.split('\r\n').length,181);
 assert.match(history,/order-179/);
 assert.equal((await requested()).length,180);
 await expect(page.locator('#report-scope')).toContainText('51 orders');
 await expect(page.locator('#overdue-holds .amount')).toHaveText('$0.00');
 await tick();assert.deepEqual(await requested(),[]);
 await tick(15*60000);assert.equal((await requested()).length,51);
 assert.equal(await page.evaluate(()=>window.exportsRead),1);
 await page.evaluate(()=>window.signOut());await expect(page.locator('#report-history')).toBeDisabled();
 await expect(page.locator('#report-scope')).toBeHidden();
 assert.deepEqual(errors,[]);
});
