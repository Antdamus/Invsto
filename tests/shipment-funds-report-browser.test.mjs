import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test,before,after} from 'node:test';
import {chromium,expect} from '@playwright/test';
let server,browser,origin;
const root=new URL('../',import.meta.url);
const orders=['a','b','c','d','e'].map(order_id=>({platform:'ebay',order_id,order_number:'order-'+order_id}));
const packages=orders.map((o,i)=>({id:'package-'+i,orders:['ebay:'+o.order_id],state:i===2?'stopped':i===1||i===3?'delivered':'moving',accepted_at:i===4?null:'2026-12-01',marketplace_delivered:i===1||i===3,stopped_at:i===2?'2026-12-03':null}));
const financials=orders.map((o,i)=>({key:'ebay:'+o.order_id,...o,currency:'USD',net_sales:[100,50,0,200,300][i],sales_complete:true,payment:i===4?{}:{fund:'held',credit:[90,40,0,170,270][i],held:i===3?null:[90,40,0,170,270][i],checked:'2026-12-03T23:00:00Z',source:'Finances API'}}));
before(async()=>{
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/initSupabase.js'){
   res.setHeader('Content-Type','text/javascript');return res.end(`window.supabaseClient={rpc:async(name,args)=>{window.calls.push({name,args});if(name==='shipment_watch_index')return {data:${JSON.stringify({packages,orders,settings:{can_finance:true}})}};if(name==='shipment_watch_financials')return window.failFinance?{error:{message:'Unavailable'}}:{data:${JSON.stringify(financials)}};throw Error('Unexpected RPC');},auth:{getSession:async()=>({data:{session:{user:{id:'test'}}}}),onAuthStateChange:()=>{}}};window.calls=[];`);
  }
  if(!/^\/[\w./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();
  try{res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL('.'+path,root)));}catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;browser=await chromium.launch();
});
after(async()=>{await browser?.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});});
for(const width of [390,1366])test(`shipment report renders accurate totals and exports all unique orders at ${width}px`,async t=>{
 const context=await browser.newContext({viewport:{width,height:950}});t.after(()=>context.close());
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/shipment-funds-report.html');await expect(page.locator('#report-status')).toContainText('Report ready');
 const cards=page.locator('#report-summary article');await expect(cards.nth(0)).toContainText('1 orders');await expect(cards.nth(0)).toContainText('$100.00');
 await expect(cards.nth(1)).toContainText('2 orders');await expect(cards.nth(1)).toContainText('$400.00');
 await expect(cards.nth(1)).toContainText('Delivery not confirmed');
 await expect(page.locator('#report-breakdown')).toContainText('1 orders · $300.00');
 await expect(page.locator('#report-breakdown')).toContainText('Tracking status unconfirmed');
 await expect(page.locator('#report-breakdown')).toContainText('Missing tracking does not prove');
 await expect(cards.nth(2)).toContainText('$40.00 · partial');await expect(cards.nth(2)).toContainText('1 of 2 amounts verified');
 await expect(page.locator('#report-coverage')).toContainText('1 stopped packages excluded');
 await expect(page.locator('#report-held-rows tr')).toHaveCount(2);await expect(page.locator('#report-held-rows')).toContainText('Needs verification');
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);
 await mkdir(new URL('../outputs/shipment-funds-report/',import.meta.url),{recursive:true});
 await page.screenshot({path:new URL(`../outputs/shipment-funds-report/report-${width}.png`,import.meta.url).pathname.replace(/^\/(\w:)/,'$1'),fullPage:true});
 const download=page.waitForEvent('download');await page.locator('#report-export').click();const csv=await readFile(await(await download).path(),'utf8');
 assert.equal(csv.split('\r\n').length,5);assert.doesNotMatch(csv,/order-c/);
 assert.deepEqual([...new Set(await page.evaluate(()=>calls.map(c=>c.name)))],['shipment_watch_index','shipment_watch_financials']);
 await page.evaluate(()=>window.failFinance=true);await page.locator('#report-refresh').click();await expect(page.locator('#report-status')).toContainText('unverified amounts');
 await expect(page.locator('#report-coverage')).toContainText('Financial loading failed for 4 orders');assert.deepEqual(errors,[]);
});
