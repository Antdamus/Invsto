import {test,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {chromium,webkit,expect} from '@playwright/test';
import {db,rpc,id,start,reset,upload,find} from './extra-shipments-fixture.mjs';

const {PDFDocument}=createRequire(import.meta.url)('../vendor/pdf-lib/pdf-lib.min.js');
const root=new URL('../',import.meta.url);
const base='https://invsto.test/';
const tracking='9400111899223856928499';
const engine=process.env.INVSTO_EXTRA_BROWSER==='webkit'?webkit:chromium;
let browser;
before(async()=>{await start();browser=await engine.launch();});
after(async()=>{await browser?.close();await db.close();});
beforeEach(reset);

// Real staff RPCs against a local database. Side effects outside Postgres use test doubles.
async function query({name,args}) {
  try {
    switch(name) {
      case 'find_extra_shipment_items':return {data:await find(args._query,args._line_ids,args._buyer)};
      case 'list_extra_shipments':return {data:await rpc(name,args._history,args._query,args._offset)};
      case 'extra_shipment_links':return {data:await rpc(name,args._line_ids)};
      case 'save_extra_shipment':return {data:await rpc(name,args._request_id,args._action,args._details)};
      case 'upload':
        assert.equal(args.bucket,'ebay-extra-shipments');
        await upload(args.path,args.mime,args.size);
        return {data:{path:args.path}};
      case 'ebay_extra_shipments':
        return {data:(await db.query('select * from ebay_extra_shipments where id=$1',[args.id])).rows[0]};
      case 'ebay_extra_shipment_events':return {data:(await db.query(
        'select * from ebay_extra_shipment_events where shipment_id=$1 order by revision desc',[args.id])).rows};
      default:throw Error('Unexpected API '+name);
    }
  }catch(error){return {error:{message:error.message}};}
}

async function open(t,width=1280,history=false) {
  const ctx=await browser.newContext({viewport:{width,height:width<700?820:930}});
  t.after(()=>ctx.close());
  const errors=[];
  await ctx.exposeFunction('localQuery',query);
  await ctx.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.protocol==='blob:')return route.continue();
    if(url.origin!==new URL(base).origin)return route.abort();
    const path=url.pathname.slice(1);
    if(!/^[\w./-]+\.(js|html|css|wasm)$/.test(path)||path.includes('..'))return route.abort();
    try {
      let body=await readFile(new URL(path,root));
      if(path.endsWith('.html'))body=body.toString().replace(/<script\b[\s\S]*?<\/script>/gi,'');
      const contentType=path.endsWith('.js')?'text/javascript':path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'application/wasm';
      return route.fulfill({body,contentType});
    }catch{return route.abort();}
  });
  const p=await ctx.newPage();
  p.setDefaultTimeout(8500);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',d=>d.accept());
  t.after(()=>assert.deepEqual(errors,[]));
  const name=history?'ebay-order-history':'pending-orders';
  await p.goto(base+name+'.html');
  for(const module of ['shipping-label-reader','extra-shipments','barcode-scanner',name])await p.addScriptTag({url:base+module+'.js'});
  await p.evaluate(({actor,line,history})=>{
    window.blobs={};
    window.calls=[];
    window.supabase={
      rpc:async(name,args)=>{
        calls.push(name);
        const result=await localQuery({name,args});
        if(window.loseReply&&name==='save_extra_shipment'){window.loseReply=false;return {error:{message:'Connection interrupted'}};}
        return result;
      },
      from(name) {
        const args={};
        const q={select:()=>q,eq:(_,v)=>{args.id=v;return q;},
          single:()=>localQuery({name,args}),order:()=>localQuery({name,args})};
        return q;
      },
      storage:{from:bucket=>({
        upload:async(path,file)=>{
          if(window.failUpload){window.failUpload=false;return {error:{message:'Upload interrupted'}};}
          blobs[path]=file;
          return localQuery({name:'upload',args:{path,bucket,mime:file.type,size:file.size}});
        },
        download:async path=>({data:blobs[path]}),
        createSignedUrl:async path=>({data:{signedUrl:URL.createObjectURL(blobs[path]||new Blob())}})
      })}
    };
    window.shippingLabelPrint={printEbayDocuments:async({bytes})=>{window.printedSize=bytes.length;}};
    const historyList=document.getElementById('history-list');
    if(history){
      historyList.innerHTML=`<div class="history-line-actions"><button data-xs-add="${line}">Add more items</button><span data-xs-for="${line}"></span></div>`;
    }
    OGExtraShipments.init(window.supabase,{id:actor});
    if(history)void OGExtraShipments.historyLinks();
    else document.getElementById('extra-shipments').scrollIntoView({block:'center'});
  },{actor:id(1),line:id(10),history});
  return p;
}
const shot=(p,name)=>p.screenshot({path:'test-results/extra-shipments/'+engine.name()+'-'+name+'.png'});
async function fits(p){
  assert.ok(await p.locator('.xs-dialog').evaluate(d=>[d,d.querySelector('.xs-body'),d.querySelector('footer')]
    .every(el=>el.scrollWidth<=el.clientWidth+1)&&d.getBoundingClientRect().bottom<=innerHeight+1));
}
async function label(){
  const doc=await PDFDocument.create();
  doc.addPage([288,432]).drawText('USPS Tracking: '+tracking,{x:16,y:350,size:10});
  return {name:'label.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())};
}

test('custom reminder, fresh queue, photo and PDF, printer, handoff and correction',async t=>{
  const p=await open(t);
  await p.click('#xs-new');
  await p.click('#xs-save');
  await expect(p.locator('#xs-error')).toContainText('Choose');
  await p.fill('#xs-find','01-33333-76543');
  await p.press('#xs-find','Enter');
  await p.click('[data-xs-link="'+id(10)+'"]');
  await p.click('#xs-save');
  await expect(p.locator('#xs-error')).toContainText('Describe');
  await p.fill('#xs-description','CGL certificate and two spare links');
  await p.click('#xs-pick-summary');
  await p.click('[data-xs-link="'+id(12)+'"]');
  await expect(p.locator('#xs-chosen')).toContainText('07-44444-22222');
  await p.evaluate(()=>{window.loseReply=true;});
  await p.click('#xs-save');
  await expect(p.locator('#xs-error')).toContainText('Connection interrupted');
  await p.click('#xs-save');
  await expect(p.locator('.xs-notice')).toContainText('Saved to Pending Orders');
  await p.click('.xs-dialog footer [data-xs-close]');
  await expect(p.locator('#xs-count')).toHaveText('1 pending');
  const q=await open(t);
  await expect(q.locator('.xs-row')).toContainText('two spare links');
  await shot(q,'queue');
  await q.click('.xs-row');
  await q.click('#xs-edit');
  await q.click('#xs-send');
  await expect(q.locator('#xs-error')).toContainText('tracking');
  await q.setInputFiles('#xs-label',await label());
  await expect(q.locator('#xs-track')).toHaveValue(tracking,{timeout:15000});
  await expect(q.locator('#xs-carrier')).toHaveValue('USPS');
  const image={name:'proof.png',mimeType:'image/png',buffer:await q.locator('#xs-preview').screenshot()};
  await q.setInputFiles('#xs-files',[image,image]);
  await q.locator('[data-remove-photo]').last().click();
  await fits(q);
  await shot(q,'label');
  await q.evaluate(()=>{window.failUpload=true;});
  await q.click('#xs-save');
  await expect(q.locator('#xs-error')).toContainText('Upload interrupted');
  await q.click('#xs-save');
  await expect(q.locator('#xs-title')).toHaveText('Ready to send');
  await expect(q.locator('[data-xs-img]')).toHaveCount(1);
  await q.click('[data-xs-print]');
  await q.waitForFunction(()=>window.printedSize>300);
  await q.click('#xs-edit');
  await q.click('#xs-send');
  await expect(q.locator('.xs-notice')).toContainText('recorded as sent');
  await q.click('.xs-dialog footer [data-xs-close]');
  await expect(q.locator('#xs-count')).toHaveText('0 pending');
  await q.click('#xs-history');
  await expect(q.locator('.xs-row')).toContainText(tracking);
  await q.click('.xs-row');
  await q.click('#xs-edit');
  await q.click('#xs-remove-label');
  await q.fill('#xs-track','123456789012');
  await q.click('#xs-save');
  await expect(q.locator('.xs-notice')).toContainText('original sent time');
  await expect(q.locator('.xs-event').first()).toContainText('123456789012');
  await expect(q.locator('.xs-body')).toContainText('Open previous label');
  assert.ok((await q.evaluate(()=>window.calls)).every(n=>n.includes('extra_shipment')));
});

test('phone shortcut after a mixed checkout, Order History links and cancellation',async t=>{
  const p=await open(t,390);
  await p.evaluate(ids=>OGExtraShipments.completed(ids),[id(10),id(11),id(12),id(13)]);
  await p.click('#xs-last');
  await expect(p.locator('[data-xs-link]')).toHaveCount(3);
  await p.click('[data-xs-link="'+id(10)+'"]');
  await p.click('#xs-pick-summary');
  await expect(p.locator('[data-xs-link="'+id(11)+'"]')).toHaveCount(0);
  await p.click('#xs-pick-summary');
  await p.fill('#xs-description','Send the missing CGL');
  await p.evaluate(()=>{Object.defineProperty(navigator,'mediaDevices',{value:null,configurable:true});});
  await p.click('[data-scan-target="xs-track"]');
  await expect(p.locator('#inventory-camera-scanner')).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('#inventory-camera-scanner')).not.toBeVisible();
  await fits(p);
  await shot(p,'mobile');
  await p.click('#xs-save');
  await expect(p.locator('.xs-notice')).toBeVisible();
  const h=await open(t,390,true);
  await h.click('[data-xs-view]');
  await expect(h.locator('#xs-title')).toHaveText('Pending');
  await fits(h);
  await shot(h,'mobile-history');
  await h.click('#xs-cancel');
  await h.fill('#xs-reason','Already included with original package.');
  await h.click('#xs-confirm-cancel');
  await expect(h.locator('.xs-notice')).toContainText('Cancelled');
  await h.click('.xs-dialog footer [data-xs-close]');
  await h.click('[data-xs-add]');
  await expect(h.locator('#xs-chosen')).toContainText('Alice');
  await h.fill('#xs-description','Forgotten clasp');
  await h.fill('#xs-track','4321 1234 5678');
  await h.click('#xs-send');
  await expect(h.locator('#xs-title')).toHaveText('Sent');
  await h.click('.xs-dialog footer [data-xs-close]');
  await expect(h.locator('[data-xs-view]')).toHaveCount(2);
  await expect(h.locator('[data-xs-view]').first()).toContainText('432112345678');
});
