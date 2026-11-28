import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test,before,after,beforeEach} from 'node:test';
import {chromium,webkit,expect} from '@playwright/test';
let server,browser,origin,sessions,closed,failRead;
const root=new URL('../',import.meta.url),sid='10000000-0000-4000-8000-000000000001',tracking='9400100000001234567890';
const response=()=>structuredClone(sessions.get(sid));
before(async()=>{
 server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/fixture-rpc'){
   let body='';for await(const chunk of req)body+=chunk;const {name,args}=JSON.parse(body);let data,error;
   if(name==='begin_shipping_label_scan'){closed=false;sessions.set(sid,{id:sid,platform:args._platform,valid:true,ready:false,completed:false,phone_connected:false,items:args._line_ids.map(id=>({line_id:id,order_number:'11-11111-11111',customer:'Jordan Sample',title:'Gold ring · size 7',quantity:1,matched:false}))});data=sid;}
   if(name==='read_shipping_label_scan'){if(failRead||closed)error={message:'Connection interrupted. Retry the check.'};else{if(args._claim_phone)sessions.get(sid).phone_connected=true;data=response();}}
   if(name==='verify_shipping_label_scan'){
    const state=sessions.get(sid),ok=args._scan===tracking||args._scan===tracking.slice(-12);state.ready=ok;
    state.items.forEach(i=>Object.assign(i,{matched:ok,tracking:ok?tracking:null,match_kind:args._scan.length===12?'unique_partial':'full'}));
    data={...response(),ok,message:ok?'Label matched. Keep this label with the selected items.':'Wrong shipping label for these items. Check the package and scan again.'};
   }
   if(name==='cancel_shipping_label_scan'){closed=true;data=null;}
   res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({data,error}));
  }
  if(pathname==='/fixture.html'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="shipping-label-scan.css"></head><body><button id="start">Complete selected items</button><p id="result"></p><script src="barcode-scanner.js"></script><script src="shipping-label-scan.js"></script></body></html>');}
  if(pathname==='/initSupabase.js'){res.setHeader('Content-Type','text/javascript');return res.end(`window.supabaseClient={rpc:(name,args)=>fetch('/fixture-rpc',{method:'POST',body:JSON.stringify({name,args})}).then(r=>r.json()),auth:{getSession:async()=>({data:{session:{user:{id:'worker'}}}})}};document.dispatchEvent(new Event('supabase-ready'));`);}
  if(pathname.includes('..'))return res.writeHead(404).end();
  try{res.setHeader('Content-Type',pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':pathname.endsWith('.wasm')?'application/wasm':'text/html');res.end(await readFile(new URL('.'+pathname,root)));}catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;browser=await chromium.launch();
 await mkdir(new URL('../output/shipping-label-scan/',import.meta.url),{recursive:true});
});
after(async()=>{await browser?.close();await new Promise(resolve=>server.close(resolve));});
beforeEach(()=>{sessions=new Map();closed=false;failRead=false;});
async function packingPage(engine=browser,width=1280){
 const context=await engine.newContext({viewport:{width,height:900}}),page=await context.newPage();await page.goto(origin+'/fixture.html');
 await page.evaluate(()=>{
  window.fixtureDb={rpc:(name,args)=>fetch('/fixture-rpc',{method:'POST',body:JSON.stringify({name,args})}).then(r=>r.json())};
  document.querySelector('#start').onclick=async()=>{try{await ShippingLabelScan.ensure({db:fixtureDb,platform:'ebay',lineIds:['item-a','item-b']});document.querySelector('#result').textContent='Completion allowed';}catch(e){document.querySelector('#result').textContent=e.message;}};
 });await page.locator('#start').click();await expect(page.locator('[data-label-customer]')).toHaveText('Jordan Sample');return{page,context};
}
test('desktop rejects mismatch, accepts unique partial and requires explicit continue',async()=>{
 const {page,context}=await packingPage();const next=page.locator('[data-label-continue]');await expect(next).toBeDisabled();
 await page.locator('#shipping-label-scan-input').fill('9400100000009876543210');await page.getByRole('button',{name:'Check label',exact:true}).click();await expect(page.locator('[data-label-status]')).toContainText('Wrong shipping label');await expect(next).toBeDisabled();
 await page.locator('#shipping-label-scan-input').fill(tracking.slice(-12));await page.getByRole('button',{name:'Check label',exact:true}).click();await expect(next).toBeEnabled();await expect(page.locator('.label-scan-match').first()).toContainText('Unique partial match');await expect(page.locator('#result')).toBeEmpty();
 await page.screenshot({path:'output/shipping-label-scan/desktop.png'});await next.click();await expect(page.locator('#result')).toHaveText('Completion allowed');await context.close();
});
test('phone scan updates desktop without auto-closing, with no horizontal overflow',async()=>{
 const {page,context}=await packingPage();await page.locator('summary').click();await expect(page.locator('[data-label-qr] svg')).toBeVisible();
 const link=await page.locator('[data-label-link]').getAttribute('href');assert.match(link,/shipping-label-scan.html#check=/);
 const phoneContext=await browser.newContext({viewport:{width:375,height:812},isMobile:true,hasTouch:true});const phone=await phoneContext.newPage();
 await phone.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({body:''}));await phone.goto(link);
 await expect(phone.locator('[data-label-customer]')).toHaveText('Jordan Sample');await phone.locator('#shipping-label-scan-input').fill(tracking);await phone.getByRole('button',{name:'Check label',exact:true}).click();
 await expect(phone.locator('[data-label-status]')).toContainText('Label matched');await expect(page.locator('[data-label-continue]')).toBeEnabled({timeout:6000});await expect(page.locator('#result')).toBeEmpty();
 assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await phone.screenshot({path:'output/shipping-label-scan/phone.png',fullPage:true});await page.locator('[data-label-continue]').click();await expect(page.locator('#result')).toHaveText('Completion allowed');
 await phoneContext.close();await context.close();
});
test('disconnect and changed labels remove the desktop approval',async()=>{
 const {page,context}=await packingPage();await page.locator('#shipping-label-scan-input').fill(tracking);await page.getByRole('button',{name:'Check label',exact:true}).click();await expect(page.locator('[data-label-continue]')).toBeEnabled();
 failRead=true;await expect(page.locator('[data-label-continue]')).toBeDisabled({timeout:6000});failRead=false;sessions.get(sid).valid=false;
 await expect(page.locator('[data-label-status]')).toContainText('saved label changed',{timeout:6000});await expect(page.locator('[data-label-continue]')).toBeDisabled();
 await page.getByRole('button',{name:'Go back',exact:true}).click();await expect(page.locator('#result')).toContainText('not been closed');assert.equal(closed,true);await context.close();
});
test('camera button reaches the shared barcode scanner above the verification dialog',async()=>{
 const {page,context}=await packingPage();await page.locator('.label-scan-camera').click();await expect(page.getByRole('heading',{name:'Scan a shipping label',exact:true})).toBeVisible();
 await expect(page.locator('.camera-scanner-help')).toContainText('uniquely matching');await page.locator('[data-camera="cancel"]').click();await expect(page.locator('[data-label-continue]')).toBeDisabled();await context.close();
});
test('phone-sized WebKit check stays usable and cancellation does not complete',async()=>{
 const wk=await webkit.launch();try{const {page,context}=await packingPage(wk,390);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.getByRole('button',{name:'Go back',exact:true}).click();await expect(page.locator('#result')).toContainText('not been closed');await context.close();}finally{await wk.close();}
});
