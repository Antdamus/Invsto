import {test,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {chromium,webkit,expect} from '@playwright/test';
import {id,db,setup,rpc,resetCases} from './repairs-fixture.mjs';

const {PDFDocument}=createRequire(import.meta.url)('../vendor/pdf-lib/pdf-lib.min.js');
const base='https://invsto.test/';
const root=new URL('../',import.meta.url);
const tracking='9400111899223856928499';
let browser;
const errors=[];
beforeEach(resetCases);
before(async()=>{
  await setup();
  await mkdir(new URL('test-results/repairs/',root),{recursive:true});
  browser=await (process.env.INVSTO_REPAIRS_BROWSER==='webkit'?webkit:chromium).launch();
});
after(async()=>{
  await browser?.close();
  await db.close();
  assert.deepEqual(errors,[]);
});

// Only the transport is simulated. All reads, matching, status transitions and
// tracking validation execute against the same Postgres functions as the page.
async function query({name,args={}}) {
  try {
    switch(name) {
      case 'save_repair_case': return {data:await rpc(name,args._request_id,args._action,args._details)};
      case 'match_repair_scan': return {data:await rpc(name,args._scan)};
      case 'repair_order_item': return {data:await rpc(name,args._line_id)};
      case 'can_access_customer_followups': return {data:await rpc(name)};
      case 'can_access_email_triage':
      case 'can_access_post_order_issues': return {data:false};
      case 'repair_cases': return {data:(await db.query('select to_jsonb(c) as r from repair_cases c order by created_at desc,id limit 300 offset $1',[args.offset])).rows.map(x=>x.r)};
      case 'repair_case_events':return {data:(await db.query('select to_jsonb(e) as r from repair_case_events e where case_id=$1 order by revision desc',[args.id])).rows.map(x=>x.r)};
      case 'upload':
        if (args.bucket==='repair-completion-photos') assert.match(args.mime,/^image\//);
        else assert.equal(args.mime,'application/pdf');
        assert.ok(args.size>0);
        await db.query("insert into storage.objects values ($1,$2,$3)",[args.bucket,args.path,{mimetype:args.mime,size:args.size}]);
        return {data:{path:args.path}};
      default: throw Error('Unexpected query '+name);
    }
  } catch (error) {return {error:{message:error.message}};}
}
async function open(t,line,width=1366) {
  const ctx=await browser.newContext({viewport:{width,height:width>600?955:844},reducedMotion:'reduce'});
  t.after(()=>ctx.close());
  await ctx.exposeFunction('localQuery',query);
  await ctx.addInitScript(actor=>{
    window.savedFiles={};
    window.supabase={
      auth:{getSession:async()=>({data:{session:{user:{id:actor}}}})},
      rpc:async(name,args)=>{
        const reply=await window.localQuery({name,args});
        if(window.loseResponse && name==='save_repair_case'){window.loseResponse=false;return {error:{message:'Network interrupted'}};}
        return reply;
      },
      from(name) {
        const args={};
        const q={select:()=>q,eq:(field,value)=>{args.id=value;return q;},maybeSingle:async()=>({data:{role:innerWidth<600?'employee':'admin',active:true}}),
          order:()=>name==='repair_case_events'?window.localQuery({name,args}):q,range:offset=>window.localQuery({name,args:{offset}})};
        return q;
      },
      storage:{from:bucket=>({
        upload:async(path,file)=>{
          if (window.rejectUpload) {window.rejectUpload=false;return {error:{message:'Photo upload interrupted'}};}
          window.savedFiles[path]=URL.createObjectURL(file);
          if (bucket==='repair-completion-photos') {
            const url=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(file);});
            sessionStorage.setItem(path,url);
          }
          return window.localQuery({name:'upload',args:{bucket,path,size:file.size,mime:file.type}});
        },
        createSignedUrl:async path=>{
          const photo='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="118"><rect width="100" height="118" fill="#eee9dd"/><text x="50" y="52" text-anchor="middle" font-size="13">Item receipt</text><text x="50" y="72" text-anchor="middle" font-size="12">111222333444</text></svg>';
          return {data:{signedUrl:window.savedFiles[path] || sessionStorage.getItem(path) || 'data:image/svg+xml,'+encodeURIComponent(photo)}};
        }
      })}
    };
  },id(1));
  await ctx.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if (url.protocol==='blob:' && url.origin===new URL(base).origin) return route.continue();
    if(url.origin!==new URL(base).origin) return route.abort();
    const path=url.pathname.slice(1);
    if(['initSupabase.js','task-notifications.js'].includes(path)) return route.fulfill({body:'',contentType:'text/javascript'});
    if(!/^[\w./-]+\.(js|html|css|wasm)$/.test(path)||path.includes('..'))return route.abort();
    try {
      const type=path.endsWith('.js')?'text/javascript':path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'application/wasm';
      await route.fulfill({contentType:type,body:await readFile(new URL(path,root))});
    }catch {await route.abort();}
  });
  const p=await ctx.newPage();
  p.setDefaultTimeout(6500);
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base+'repairs.html?line='+id(line));
  await expect(p.locator('#panel')).toBeVisible();
  return p;
}
async function pdf(code=tracking) {
  const doc=await PDFDocument.create();
  const page=doc.addPage([288,432]);
  page.drawText('RETURN LABEL',{x:18,y:395,size:16});
  page.drawText('Tracking: '+code,{x:18,y:355,size:11});
  return {name:'return.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())};
}
const snap=(p,name)=>p.screenshot({path:'test-results/repairs/'+name+(process.env.INVSTO_REPAIRS_BROWSER==='webkit'?'-webkit':'')+'.png'});
async function fits(p) {
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
    [...document.querySelectorAll('dialog[open]')].every(el=>el.scrollWidth<=el.clientWidth+1)),true);
}
for (const width of [320,390,1366]) test(`${width}px · in-person drop-off today or later without a label`,async t=>{
  const p=await open(t,10,width);
  await p.locator('#instructions').fill('Adjust the watch band');
  await p.locator('#tracking').fill(tracking);
  await p.locator('#carrier').fill('USPS');
  await p.getByText('In person',{exact:true}).click();
  for(const field of ['tracking','carrier','file','payer']) await expect(p.locator('#'+field)).toBeHidden();
  await expect(p.locator('#in-hand')).not.toBeChecked();
  await fits(p);await snap(p,'in-person-'+width);
  if(width===320) {
    await p.locator('#in-hand').check();
    await p.getByText('By mail',{exact:true}).click();
    await expect(p.locator('#tracking')).toHaveValue(tracking);
    await p.getByText('In person',{exact:true}).click();
    await expect(p.locator('#in-hand')).not.toBeChecked();
  }
  if(width===1366) await p.locator('#in-hand').check();
  await p.locator('#commit').click();
  await expect(p.locator('#panel')).toBeHidden();
  if(width!==1366) {
    await expect(p.locator('#cases')).toContainText('Awaiting drop-off');
    await expect(p.locator('#cases .timer')).toHaveCount(0);
    await p.reload();
    await p.locator('#search').fill('in person');
    await p.locator('[data-action="next"]').click();
    await expect(p.locator('#case-code')).toHaveCount(0);
    await p.locator('#commit').click();
    await expect(p.locator('#panel')).toBeVisible();
    await p.locator('#confirm-drop-off').check();
    await p.locator('#note').fill('Received at the counter');
    await fits(p);await p.locator('#commit').click();
  }
  await expect(p.locator('#cases .timer')).toBeVisible();
  await expect(p.locator('#cases')).toContainText('Received in person');
  await p.locator('[data-action="detail"]').click();
  await expect(p.locator('#panel')).toContainText('Received in person');
  await expect(p.locator('#panel')).not.toContainText('Customer to provide');
  await expect(p.locator('#panel')).not.toContainText(tracking);
  await expect(p.locator('#activity')).toContainText('Checked in');
  await fits(p);
  const {rows:[row]}=await db.query('select tracking,carrier,received_tracking,match_kind from repair_cases');
  assert.deepEqual(row,{tracking:null,carrier:'',received_tracking:null,match_kind:'in_person'});
});

test('store label PDF populates tracking, links the receipt, handles retries and checks in by unique partial scan',async t=>{
  const p=await open(t,10);
  await expect(p.locator('#panel .order-card')).toContainText('Alice');
  await expect(p.locator('#panel .thumb img')).toHaveCount(2);
  await p.locator('#panel .thumb').first().click();
  await expect(p.locator('#preview img')).toBeVisible();
  await p.locator('#preview button').click();
  await p.locator('#instructions').fill('Replace the broken clasp and check the end links.');
  await p.locator('#payer').selectOption('customer');
  await p.locator('#carrier').fill('USPS');
  await p.locator('#file').setInputFiles(await pdf());
  await expect(p.locator('#tracking')).toHaveValue(tracking,{timeout:14000});
  await fits(p);await snap(p,'start');
  await p.locator('#tracking').fill('11111111222222222');
  await p.locator('#commit').click();
  await expect(p.locator('#panel-error')).toContainText('does not match');
  await p.locator('#tracking').fill(tracking);
  await p.evaluate(()=>window.loseResponse=true);
  await p.locator('#commit').click();
  await expect(p.locator('#panel-error')).toContainText('Network interrupted');
  await p.locator('#commit').click();
  await expect(p.locator('#panel')).toBeHidden();
  await expect(p.locator('#cases article')).toHaveCount(1);
  await expect(p.locator('#cases')).toContainText('Customer pays');
  await expect(p.locator('#cases .timer')).toHaveCount(0);
  await expect(p.locator('#cases .thumb img')).toBeVisible();
  await snap(p,'awaiting');
  await p.locator('button[data-action="detail"]').click();
  await p.locator('[data-label-path]').click();
  await expect(p.locator('#preview a')).toHaveAttribute('href',/^blob:/);
  await p.locator('#preview button').click();
  await p.locator('.dismiss').click();
  await p.locator('#package-code').fill(tracking.slice(-11));
  await p.locator('#package-code').press('Enter');
  await expect(p.locator('#scan-error')).toContainText('12 characters');
  await p.locator('#package-code').fill(tracking.slice(-12));
  await p.locator('#package-code').press('Enter');
  await expect(p.locator('.result')).toContainText('Unique partial match');
  await expect(p.locator('#cases .timer')).toHaveCount(0);
  await snap(p,'checkin');
  await p.locator('#commit').click();
  await expect(p.locator('#cases .timer')).toHaveText('Under 1 min');
  await p.clock.install();
  await p.goto(base+'repairs.html?line='+id(10));
  await expect(p.locator('#panel-title')).toHaveText('Repair details');
  await expect(p.locator('#activity')).toContainText('Checked in');
  await p.locator('.dismiss').click();
  await p.clock.fastForward(26*60*60*1000+3*60000);
  await expect(p.locator('#cases .timer')).toHaveText('1d 2h 3m');
  await snap(p,'in-store');
  await p.locator('button[data-action="detail"]').click();
  await p.locator('#panel').getByRole('button',{name:'Record outcome'}).click();
  await expect(p.locator('#panel-title')).toHaveText('Record the work');
  await expect(p.locator('#commit')).toBeDisabled();
});

async function photo(p,n) {
  const data=await p.evaluate(index=>{
    const canvas=document.createElement('canvas');
    canvas.width=360;canvas.height=280;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#ded7c7';ctx.fillRect(0,0,360,280);
    ctx.fillStyle='#423729';ctx.textAlign='center';ctx.font='26px sans-serif';
    ctx.fillText('Test photo '+index,180,140);
    return canvas.toDataURL().split(',')[1];
  },n);
  return {name:`proof-${n}.png`,mimeType:'image/png',buffer:Buffer.from(data,'base64')};
}
for (const width of [390,1366]) test(`${width}px · outcome and photos, deferred label, shipment confirmation and searchable sent history`,async t=>{
  const c=await rpc('save_repair_case',id(65),'create',{line_id:id(10),kind:'repair',quantity:1,
    instructions:'Replace the clasp if possible',tracking,label_source:'store',shipping_payer:'customer'});
  await rpc('save_repair_case',id(66),'receive',{id:c.id,revision:c.revision,scan:tracking,verified_method:'full',verified_tracking:tracking});
  const p=await open(t,10,width);
  await expect(p.locator('.nav-links .active[href="repairs.html"]')).toHaveCount(1);
  await expect(p.locator('.mobile-nav-links .active[href="repairs.html"]')).toHaveCount(1);
  await expect(p.locator('.nav-links a[href="worker-dashboard.html"]')).toHaveCount(width<600?1:0);
  await p.locator('#panel [data-action="next"]').click();
  await expect(p.locator('#commit')).toBeDisabled();
  await p.getByText('Exchanged',{exact:true}).click();
  await expect(p.locator('#proof-camera')).toBeHidden();
  await expect(p.locator('#proof-files')).toBeHidden();
  await p.locator('#work-note').fill('Replaced the piece. Checked the clasp and fit.');
  await p.locator('#proof-files').setInputFiles({name:'bad.jpg',mimeType:'image/jpeg',buffer:Buffer.from('invalid')});
  await expect(p.locator('#proof-status')).toContainText('Could not read');
  await expect(p.locator('#commit')).toBeDisabled();
  await p.locator('#proof-files').setInputFiles([await photo(p,1),await photo(p,2)]);
  await expect(p.locator('#draft-photos img')).toHaveCount(2);
  await p.getByRole('button',{name:'Remove photo 2'}).click();
  await expect(p.locator('#draft-photos img')).toHaveCount(1);
  await p.locator('#proof-camera').setInputFiles(await photo(p,3));
  await expect(p.locator('#draft-photos img')).toHaveCount(2);
  await expect(p.locator('#commit')).toBeDisabled();
  await expect(p.locator('#work-verified')).not.toBeChecked();
  await p.locator('#work-verified').check();
  await expect(p.locator('#commit')).toBeEnabled();
  await p.locator('#commit').scrollIntoViewIfNeeded();
  await fits(p);await snap(p,'work-'+width);
  await p.evaluate(()=>window.rejectUpload=true);
  await p.locator('#commit').click();
  await expect(p.locator('#panel-error')).toContainText('Photo upload interrupted');
  await expect(p.locator('#draft-photos img')).toHaveCount(2);
  await p.locator('#commit').click();
  await expect(p.locator('#panel-title')).toHaveText('Ship back to customer');
  await expect(p.locator('#panel .recipient')).toContainText('123 Example Lane, Tampa, FL, 33602');
  await expect(p.locator('#panel .work-card')).toContainText('Exchanged & checked');
  await expect(p.locator('#commit')).toBeDisabled();
  await expect(p.locator('#panel .proof-strip img')).toHaveCount(2);
  await p.getByRole('button',{name:'View completion photo 1'}).click();
  await expect(p.locator('#preview-title')).toHaveText('Completion photo');
  await expect(p.locator('#preview img')).toBeVisible();
  await p.locator('#preview button').click();
  await p.locator('#back').click();
  await expect(p.locator('[data-stage="needs_label"]')).toHaveAttribute('aria-pressed','true');
  await expect(p.locator('#cases [data-since]')).toHaveCount(1);
  await p.reload();
  await p.locator('[data-stage="needs_label"]').click();
  await p.locator('#cases [data-action="next"]').click();
  const outbound='9400111899223856973891';
  await p.locator('#file').setInputFiles(await pdf(outbound));
  await expect(p.locator('#tracking')).toHaveValue(outbound,{timeout:18000});
  await p.locator('#carrier').fill('USPS');
  await p.locator('#commit').scrollIntoViewIfNeeded();
  await fits(p);await snap(p,'ship-label-'+width);
  await p.locator('#tracking').fill(tracking);
  await p.locator('#commit').click();
  await expect(p.locator('#panel-error')).toContainText('does not match');
  await p.locator('#tracking').fill(outbound);
  await p.locator('#commit').click();
  await expect(p.locator('#panel-title')).toHaveText('Confirm carrier handoff');
  await expect(p.locator('#panel .recipient')).toContainText('123 Example Lane, Tampa, FL, 33602');
  await expect(p.locator('#cases .badge')).toHaveText('Ready to ship');
  await expect(p.locator('#cases [data-since]')).toHaveCount(1);
  await p.locator('[data-outbound]').click();
  await expect(p.locator('#preview-title')).toHaveText('Shipping label to customer');
  await expect(p.locator('#preview a')).toHaveAttribute('href',/^blob:/);
  await p.locator('#preview button').click();
  await expect(p.locator('#commit')).toBeDisabled();
  await expect(p.locator('#handed-off')).not.toBeChecked();
  await p.locator('#back').click();
  await expect(p.locator('[data-stage="ready_to_ship"]')).toHaveAttribute('aria-pressed','true');
  await p.locator('#cases [data-action="next"]').click();
  await p.locator('#handed-off').check();
  await expect(p.locator('#commit')).toBeEnabled();
  await p.locator('#commit').scrollIntoViewIfNeeded();
  await fits(p);await snap(p,'handoff-'+width);
  await p.evaluate(()=>window.loseResponse=true);
  await p.locator('#commit').click();
  await expect(p.locator('#panel-error')).toContainText('Network interrupted');
  await p.locator('#commit').click();
  await expect(p.locator('#panel')).toBeHidden();
  await expect(p.locator('[data-stage="history"]')).toHaveAttribute('aria-pressed','true');
  await p.locator('#sent-only').check();
  await p.locator('#type').selectOption('exchange');
  await p.locator('#search').fill(outbound.slice(-12));
  await expect(p.locator('#cases article')).toHaveCount(1);
  await expect(p.locator('#cases .badge')).toHaveText('Sent to customer');
  await expect(p.locator('#cases [data-since]')).toHaveCount(0);
  await p.evaluate(()=>window.scrollTo(0,0));
  await fits(p);await snap(p,'sent-'+width);
  await p.locator('#cases [data-action="detail"]').click();
  await expect(p.locator('#panel')).toContainText('Requested repair');
  await expect(p.locator('#panel')).toContainText('Exchanged & checked');
  await expect(p.locator('#panel')).toContainText(tracking);
  await expect(p.locator('#panel')).toContainText(outbound);
  await expect(p.locator('#activity')).toContainText('Carrier handoff confirmed · Ann');
  await expect(p.locator('#activity li')).toHaveCount(5);
  await expect(p.locator('#panel [data-action="next"]')).toHaveCount(0);
  await fits(p);
});

test('phone exchange, customer label, optional tracking, intentionally different label and history',async t=>{
  await rpc('save_repair_case',id(60),'create',{line_id:id(10),kind:'repair',quantity:1,instructions:'Check clasp',
    tracking,label_source:'store',shipping_payer:'customer'});
  const p=await open(t,11,390);
  await p.getByText('Exchange',{exact:true}).click();
  await p.locator('#instructions').fill('Exchange for size 7');
  await p.getByText('Customer',{exact:true}).click();
  await p.locator('#payer').selectOption('store_later');
  await expect(p.locator('#label-upload')).toBeHidden();
  await expect(p.locator('#customer-label')).toBeVisible();
  await expect(p.locator('#tracking-help')).toContainText('later');
  await fits(p);await snap(p,'phone-form');
  await p.locator('#commit').click();
  await expect(p.locator('#panel')).toBeHidden();
  await p.locator('#search').fill('bob');
  await expect(p.locator('#cases')).toContainText('Waiting for customer tracking');
  await expect(p.locator('#cases')).toContainText('Store pays later');
  await fits(p);await snap(p,'phone-list');
  await p.locator('[data-action="detail"]').click();
  await p.locator('#edit').click();
  await p.locator('#tracking').fill('1Z7890123456789456');
  await p.locator('#commit').click();
  await expect(p.locator('#panel')).toBeHidden();
  await p.locator('#search').fill('bob');
  await expect(p.locator('#cases')).toContainText('1Z7890123456789456');
  await p.locator('[data-action="next"]').click();
  await p.locator('#case-code').fill(tracking);
  await p.locator('#verify').click();
  await expect(p.locator('#panel-error')).toContainText('another case');
  await p.addScriptTag({path:createRequire(import.meta.url).resolve('jsbarcode/dist/JsBarcode.all.min.js')});
  const code=await p.evaluate(()=>{
    if (!navigator.mediaDevices) Object.defineProperty(navigator,'mediaDevices',{value:{}});
    navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError');};
    const canvas=document.createElement('canvas');
    JsBarcode(canvas,'97654321765438918188',{format:'CODE128',width:3,height:140,margin:30,displayValue:false});
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await p.locator('#case-scan [data-scan-target]').click();
  await expect(p.locator('[data-camera="status"]')).toContainText('Camera access is blocked');
  await p.locator('[data-camera="photo"]').setInputFiles({name:'arrival.png',mimeType:'image/png',buffer:Buffer.from(code,'base64')});
  await expect(p.locator('[data-camera="status"]')).toContainText('Code found');
  await p.locator('[data-camera="use"]').click();
  await expect(p.locator('.result')).toContainText('Different label');
  await p.locator('#commit').click();
  await expect(p.locator('#confirm-different')).not.toBeChecked();
  await p.locator('#confirm-different').check();
  await p.locator('#note').fill('Buyer name and piece verified against order.');
  await fits(p);await snap(p,'phone-other');
  await p.locator('#commit').click();
  await expect(p.locator('#cases .timer')).toBeVisible();
  await p.locator('[data-action="detail"]').click();
  await expect(p.locator('#panel')).toContainText('97654321765438918188');
  await expect(p.locator('#panel')).toContainText('1Z7890123456789456');
  await fits(p);
});

test('no label on file, find a case by buyer, verify the full new tracking and prevent repeat receipt',async t=>{
  const p=await open(t,12,320);
  await p.getByText('Customer',{exact:true}).click();
  await p.locator('#instructions').fill('Customer sending directly.');
  await p.locator('#commit').click();
  await expect(p.locator('#panel')).toBeHidden();
  await fits(p);
  await p.locator('#package-code').fill('123450987612');
  await p.locator('#find-label').click();
  await p.locator('#choose').fill('alice');
  await p.locator('[data-select]').first().click();
  await expect(p.locator('.result')).toContainText('No tracking on file');
  await p.locator('#confirm-different').check();
  await p.locator('#note').fill('Confirmed original invoice and clasp.');
  await p.locator('#commit').click();
  await expect(p.locator('#panel')).toBeHidden();
  await p.locator('#package-code').fill('123450987612');
  await p.locator('#find-label').click();
  await expect(p.locator('#scan-error')).toContainText('already checked in');
  await p.locator('#type').selectOption('repair');
  await p.locator('#search').fill('12345 09876 12');
  await expect(p.locator('#cases article')).toHaveCount(1);
  await fits(p);
});
