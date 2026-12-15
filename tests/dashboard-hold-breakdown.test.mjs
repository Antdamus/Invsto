import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';
import '../ebay-dashboard-cases.js';
const api=globalThis.EbayDashboardCases;
const health=['payment_dispute','return','case','inquiry'].map(lane=>({lane,last_success_at:new Date().toISOString()}));
const issue=(id,source_lane,order_number,ebay_status='OPEN')=>({id,source_lane,order_number,ebay_return_id:id,ebay_status,status:'open',buyer_username:'buyer'+id});
const cases=[issue('10','return','A','ITEM_SHIPPED'),issue('11','payment_dispute','B'),issue('12','payment_dispute','C'),issue('13','case','D'),issue('14','payment_dispute','F')];
const sale=(oid,cents,memo)=>({oid,ref:oid,kind:'sale',date:'2026-12-01',placed:'2026-12-01',cents,hold_detail:{finance:{transactions:[{
  transactionType:'SALE',bookingEntry:'CREDIT',transactionStatus:'FUNDS_ON_HOLD',orderNumber:oid,memo
}]}}});
const snap={ledger_cents:25000,verified_at:new Date().toISOString(),entries:[
 sale('A',2300,'Funds available within 2 days of delivery'),sale('B',5600,'Funds on hold: open dispute'),sale('E',11000,'Waiting for delivery'),
 {oid:'C',kind:'dispute',ref:'12',cents:3000},{kind:'other',ref:'DISPUTE_DISPLAY__DISPUTE_DISPLAY-13',cents:1200},{kind:'return',ref:'15',cents:1900}
]};
test('unique cents, stale evidence, same-order overlap and release conflicts are handled conservatively',()=>{
 assert.ok(api.valid(snap));
 assert.ok(!api.valid({...snap,ledger_cents:24999}));
 assert.ok(!api.valid({...snap,entries:[...snap.entries,snap.entries[0]],ledger_cents:27300}));
 const idx=api.index([...cases,issue('16','payment_dispute','A')],health);
 assert.equal(api.classify(snap.entries[0],idx).bucket,'review');
 assert.equal(api.classify(snap.entries[2],api.index([],health.slice(1))).bucket,'review');
 assert.equal(api.classify(snap.entries[2],null).bucket,'review');
 assert.equal(api.classify({...snap.entries[2],holdInfo:{releaseObserved:true,financeChecked:'2026-12-02'}},idx,'2026-12-01').bucket,'review');
 assert.equal(api.classify({...snap.entries[3],oid:'A'},idx).issues[0].id,'12');
 assert.equal(api.classify({...snap.entries[4],ref:'unresolved'},idx).bucket,'review');
});
test('cards and filters reconcile sale credits and separate reserves while keeping open disputes visible',async()=>{
 const b=await chromium.launch();
 try{
  const page=await b.newPage({viewport:{width:375,height:812}});
  page.setDefaultTimeout(4000);
  const file=n=>fileURLToPath(new URL('../'+n,import.meta.url));
  await page.setContent('<section class="wh-panel" id="test"></section>');
  for(const f of ['dashboard.css','dashboard-workspace.css','weekly-marketplace-sales.css','ebay-hold-details.css'])await page.addStyleTag({path:file(f)});
  for(const f of ['ebay-hold-details.js','ebay-dashboard-cases.js','weekly-ebay-holds.js'])await page.addScriptTag({path:file(f)});
  const draw=(rows=cases,lanes=health,snapshot=snap)=>page.evaluate(([rows,health,snap])=>{
   WeeklyEbayHolds.update(document.querySelector('#test'),{month:'2026-12-01',caseIndex:EbayDashboardCases.index(rows,health),ebay_account_holds:snap},{},()=>{});
  },[rows,lanes,snapshot]);
  await draw();
  const total=page.locator('.wh-list>p');
  assert.equal(await page.locator('.wh-account strong').innerText(),'$250.00');
  assert.match(await page.locator('.wh-open-disputes summary').innerText(),/3 open payment disputes · 2 with a matching hold/);
  await page.locator('.wh-open-disputes summary').click();
  assert.match(await page.locator('.wh-open-disputes').innerText(),/No matching hold/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  for(const [key,value] of Object.entries({routine:'1 entry · $110.00',dispute:'2 entries · $86.00',return:'2 entries · $42.00',case:'1 entry · $12.00',issues:'5 entries · $140.00'})){
   await page.locator('[data-wh-bucket="'+key+'"]').click();
   assert.equal(await total.innerText(),value);
   if(key==='case')assert.match(await page.locator('.wh-list').innerText(),/Order D/);
  }
  await page.locator('.wh-find').fill('buyer10');
  assert.equal(await total.innerText(),'1 entry · $23.00');
  await draw();
  assert.equal(await total.innerText(),'1 entry · $23.00');
  await page.locator('.wh-credit-reasons [data-wh-credit-reason=delivery]').click();
  assert.equal(await total.innerText(),'1 entry · $110.00');
  await page.locator('.wh-origin summary').click();
  await page.locator('[data-wh-kind=return]').click();
  assert.equal(await total.innerText(),'1 entry · $19.00');
  await draw(cases,[]);
  assert.match(await page.locator('.wh-groups').innerText(),/overdue/);
  await page.locator('[data-wh-bucket=review]').click();
  assert.equal(await total.innerText(),'1 entry · $110.00');
  await draw(cases,health,{...snap,ledger_cents:20});
  assert.match(await page.locator('#test').innerText(),/did not reconcile/);
 }finally{await b.close();}
});
