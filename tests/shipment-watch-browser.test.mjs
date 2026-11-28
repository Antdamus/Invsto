import assert from 'node:assert/strict';
import {test,before,after,beforeEach} from 'node:test';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium,webkit,expect} from '@playwright/test';
let server,origin,browser,calls,admin,enabled;
const root=new URL('../',import.meta.url),id='10000000-0000-4000-8000-000000000001';
const packageRow=(state='overdue',n=0)=>({id:n?'10000000-0000-4000-8000-000000000002':id,tracking_number:n?'9400100000009876543210':'9400100000001234567890',carrier:'usps',packed_at:'2026-11-24T18:30:00Z',due_at:n?'2026-11-26T01:00:00Z':'2026-11-25T23:59:59Z',due_source:n?'calculated':'ebay',last_checked_at:'2026-11-28T12:00:00Z',state,items:[{order_number:'11-11111-11111',platform:'ebay',customer:n?'Morgan Sample':'Jordan Sample',buyer:'sample-buyer',title:'Gold ring · size 7',quantity:2,closed_at:'2026-11-24T18:30:00Z'}]});
const stalledRow=()=>({...packageRow('stalled'),id:'10000000-0000-4000-8000-000000000003',accepted_at:'2026-11-24T18:00:00Z',last_movement_at:'2026-11-25T15:00:00Z',movement_due_at:'2026-11-26T15:00:00Z',movement_checked_at:'2026-11-28T12:00:00Z',items:[{...packageRow().items[0],customer:'Casey Sample'}]});
before(async()=>{
 await mkdir(new URL('../output/shipment-watch/',import.meta.url),{recursive:true});
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/fixture-rpc'){
   let raw='';for await(const chunk of req)raw+=chunk;const {name,args}=JSON.parse(raw);calls.push({name,args});let data;
   if(name==='shipment_watch_list')data={total:3,counts:{overdue:1,unverified:1,stalled:1,moving:8,awaiting:5},packages:[packageRow(),packageRow('unverified',1),stalledRow()],settings:{enabled,connected:true,monthly_limit:1000,business_days:1,used_this_month:124,can_control:admin}};
   if(name==='shipment_watch_action')data=[{details:args._action==='note'?args._text:'Physical label matched; items closed.',created_at:'2026-11-24T18:30:00Z'}];
   if(name==='shipment_watch_control'){enabled=args._enabled;data=null;}
   if(name==='shipment_watch_coverage')data={runs:[{starts_at:'2026-10-01T04:00:00Z',ends_at:'2026-12-01T05:00:00Z',imported_at:'2026-11-28T02:00:00Z'}],history_packages:1200,marketplace_delivered:800,review_count:4,gap_count:1,gaps:[{platform:'ebay',order_id:'sample-id',order_number:'22-22222-22222',customer:'Customer with missing label',recorded_at:'2026-10-20T12:00:00Z',reason:'No usable full tracking number is saved.'}]};
   res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({data}));
  }
  if(path==='/initSupabase.js'){
   res.setHeader('Content-Type','text/javascript');return res.end(`window.supabaseClient={rpc:(name,args)=>fetch('/fixture-rpc',{method:'POST',body:JSON.stringify({name,args})}).then(r=>r.json()),auth:{getSession:async()=>({data:{session:{user:{id:'sample'}}}}),onAuthStateChange:()=>({})},functions:{invoke:async()=>({data:{message:'Shippo connected.'}})}};`);
  }
  if(path==='/task-notifications.js'){res.setHeader('Content-Type','text/javascript');return res.end('');}
  try{res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL('.'+path,root)));}catch{res.statusCode=404;res.end();}
 }).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));origin='http://127.0.0.1:'+server.address().port;browser=await chromium.launch();
});
after(async()=>{await browser?.close();await new Promise(r=>server.close(r));});
beforeEach(()=>{calls=[];admin=true;enabled=false;});
async function pageFor(engine=browser,width=1280){const context=await engine.newContext({viewport:{width,height:900}}),page=await context.newPage();await page.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({body:''}));await page.goto(origin+'/shipment-watch.html');await expect(page.getByRole('heading',{name:'Jordan Sample',exact:true})).toBeVisible();return{page,context};}
test('desktop distinguishes no scan from not checked and opens exact package evidence',async()=>{
 const {page,context}=await pageFor();await expect(page.getByText('No scan · overdue',{exact:true}).last()).toBeVisible();await expect(page.locator('#watch-packages').getByText('Not yet checked',{exact:true})).toBeVisible();
 await expect(page.locator('#watch-packages')).toContainText('eBay ship-by deadline');await expect(page.locator('#watch-packages')).toContainText('Invsto fallback deadline');
 await expect(page.locator('#watch-packages')).toContainText('Nov 25, 6:59 PM ET');await expect(page.locator('#watch-packages')).not.toContainText('First scan due');
 await page.screenshot({path:'output/shipment-watch/desktop.png',fullPage:true});await page.locator('[data-package]').first().click();
 await expect(page.locator('#watch-detail')).toBeVisible();assert.match(await page.getByRole('link',{name:'Open order history & evidence'}).getAttribute('href'),/orderHistorySearch=11-11111-11111/);
 await expect(page.locator('#watch-detail')).toContainText('earliest deadline applies');await expect(page.locator('#watch-detail')).toContainText('eBay ship-by deadline');
 await page.locator('#watch-note').fill('Pickup bin checked <script>alert(1)</script>');await page.getByRole('button',{name:'Add note',exact:true}).click();
 await expect(page.locator('#watch-events')).toContainText('<script>alert(1)</script>');assert.equal(await page.locator('#watch-events script').count(),0);await context.close();
});
test('settings show cost and do not enable billing until the administrator checks the box and saves',async()=>{
 const {page,context}=await pageFor();await page.getByRole('button',{name:'Shippo settings',exact:true}).click();await expect(page.locator('#watch-enabled')).not.toBeChecked();
 await page.locator('#watch-limit').fill('800');await expect(page.locator('#watch-cost')).toContainText('$16.00');assert.equal(calls.some(x=>x.name==='shipment_watch_control'),false);
 await page.locator('#watch-enabled').check();await page.getByRole('button',{name:'Save monitoring settings'}).click();
 await expect(page.locator('#watch-setup-status')).toHaveText('Settings saved.');assert.deepEqual(calls.find(x=>x.name==='shipment_watch_control').args,{_enabled:true,_limit:800,_days:1});
 await page.locator('#watch-key').fill('private-test-value');await page.getByRole('button',{name:'Close settings'}).click();await expect(page.locator('#watch-key')).toHaveValue('');await context.close();
});
test('phone WebKit fits cards, tracking numbers, forms and settings without horizontal scrolling',async()=>{
 const wk=await webkit.launch();try{const {page,context}=await pageFor(wk,375);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.screenshot({path:'output/shipment-watch/phone.png',fullPage:true});await page.locator('[data-package]').first().click();await expect(page.locator('#watch-detail')).toBeVisible();
 assert.equal(await page.locator('#watch-detail').evaluate(e=>e.scrollWidth<=e.clientWidth),true);await page.getByRole('button',{name:'Close package details'}).click();
 await page.getByRole('button',{name:'Shippo settings',exact:true}).click();assert.equal(await page.locator('#watch-settings').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
 await page.screenshot({path:'output/shipment-watch/phone-settings.png'});await context.close();}finally{await wk.close();}
});
test('worker cannot see controls for paid tracking, carrier edits or stopping a shipment',async()=>{
 admin=false;const {page,context}=await pageFor();await expect(page.getByRole('button',{name:'Shippo settings'})).toHaveCount(0);await page.locator('[data-package]').first().click();
 await expect(page.locator('#watch-carrier-form')).toHaveCount(0);await expect(page.locator('#watch-stop-form')).toHaveCount(0);await expect(page.locator('#watch-note-form')).toBeVisible();await context.close();
});
test('historical coverage keeps missing tracking visible with a link back to the original order',async()=>{
 const {page,context}=await pageFor();await expect(page.locator('#watch-history-summary')).toContainText('1200 packages reviewed');
 await page.locator('#watch-gap-summary').click();await expect(page.locator('#watch-gaps')).toContainText('Customer with missing label');
 assert.match(await page.locator('#watch-gaps a').getAttribute('href'),/orderHistorySearch=22-22222-22222/);await context.close();
});

test('movement alert shows its own scan and follow-up deadline and opens the movement filter',async()=>{
 const {page,context}=await pageFor();
 const card=page.locator('.package.is-stalled');await expect(card).toContainText('No movement · 1 business day');
 await expect(card).toContainText('Latest carrier movement');await expect(card).toContainText('Nov 25, 10:00 AM ET');
 await expect(card).toContainText('Movement follow-up due');await expect(card).toContainText('Nov 26, 10:00 AM ET');
 await expect(card).toContainText('eBay ship-by deadline');
 await page.locator('[data-filter="stalled"]').click();await expect(page.locator('#watch-filter')).toHaveValue('stalled');
 await card.getByRole('button').click();await expect(page.locator('#watch-detail')).toContainText('not the carrier’s promised delivery date');
 await context.close();
});
