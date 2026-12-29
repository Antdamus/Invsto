import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {chromium, expect} from '@playwright/test';

const root = new URL('../', import.meta.url);
const extension = fileURLToPath(new URL('tools/ebay-og-order-link-extension', root));
const {PDFDocument} = createRequire(import.meta.url)('../vendor/pdf-lib/pdf-lib.min.js');
const site = 'https://og.example/Invsto/', ebay = 'https://www.ebay.com';
async function documentBytes(count, size=[288,432]) {
  const doc = await PDFDocument.create();
  for(let i=0; i<count; i++) doc.addPage(size).drawText('Sample page ' + (i+1), {x:30, y:90});
  return Buffer.from(await doc.save());
}

async function fixture(t, withExtension) {
  const ctx = await chromium.launchPersistentContext('', {channel:'chromium',headless:true,
    args:withExtension ? ['--disable-extensions-except='+extension,'--load-extension='+extension] : []});
  t.after(()=>ctx.close());
  // The real Print documents widget can export a 4×6 preview at 75% scale.
  const combined = await documentBytes(2,[216,324]), slip = await documentBytes(1);
  const html = (await readFile(new URL('print-stations.html', root),'utf8'))
    .replace(/<script[^>]*src="(?:https:|initSupabase|task-notifications|admin-nav)[^>]*><\/script>/g,'')
    .replace('</head>', `<script>
    window.jobs=[];window.uploads=[];
    window.supabase={
      auth:{getSession:async()=>({data:{session:{user:{id:'staff'}}}})},
      storage:{from:bucket=>({upload:async(path,blob)=>{uploads.push({path,blob,bucket});return {};}})},
      rpc:async(name,args)=>{
        if(name==='can_manage_print_stations')return {data:false};
        if(name==='list_label_print_jobs')return {data:[]};
        if(name==='list_print_stations')return {data:[
          {id:'stock',name:'Stock',paired:true,printer_name:'DYMO 450'},
          {id:'shipping',name:'5XL Printer',computer_name:'Packing PC',paired:true,printer_name:'DYMO 5XL',pdf_print_ready:true,printer_connected:true,online:true}]};
        jobs.push({name,args});return {data:{id:'job'}};
      }
    };</script></head>`);
  const widget = `<!doctype html><meta charset="utf-8">
    <style>.print-documents-footer{display:flex;justify-content:space-between;width:779px}
    .action-buttons button{width:160px;height:40px;margin-left:16px}</style>
    <button class="page-size-group__button" aria-pressed="true">4" x 6"</button>
    <label><input id="x-documentSelections.shippingLabel" type="checkbox" checked>Shipping label</label>
    <label><input id="x-documentSelections.packingSlip" type="checkbox" checked>Packing slip</label>
    <div class="print-preview"><iframe id="pdfFrame"></iframe></div>
    <div class="print-documents-footer"><a>Tell us what you think</a><div class="action-buttons">
    <button>Cancel</button><button class="btn--primary" onclick="window.printClicks++">Print</button></div></div>
    <script>window.printClicks=0;
    window.setPreview=(data)=>document.querySelector('#pdfFrame').src=URL.createObjectURL(new Blob(
      [Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'application/pdf'}))+'#toolbar=0';
    setPreview('${combined.toString('base64')}');</script>`;
  await ctx.route('**/*',async route=>{
    const url = new URL(route.request().url());
    if(url.origin===ebay && url.pathname==='/ship/single/print/fixture')return route.fulfill({contentType:'text/html',body:'<iframe width="825" height="500" src="/sh/ord/prt/widget?labelId=example&pageSize=LS_4X6"></iframe>'});
    if(url.origin===ebay && url.pathname.startsWith('/sh/ord/prt'))return route.fulfill({contentType:'text/html',body:widget});
    if(!url.href.startsWith(site))return route.abort();
    const name = url.pathname.slice('/Invsto/'.length);
    if(name==='print-stations.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
    if(!/^[\w./-]+\.(css|js)$/.test(name) || name.includes('..'))return route.abort();
    return route.fulfill({contentType:name.endsWith('.js')?'text/javascript; charset=utf-8':'text/css',body:await readFile(new URL(name,root))});
  });
  if(withExtension) {
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker',{timeout:10000});
    await worker.evaluate(url=>chrome.storage.sync.set({ogPendingOrdersUrl:url}),site+'pending-orders.html');
  }
  return {ctx,combined,slip};
}

test('real eBay frame sends only the active PDF to Invsto, with explicit station, pages, copies and no reprint on reload',async t=>{
  const {ctx,combined,slip} = await fixture(t,true);
  const source = await ctx.newPage();
  await source.goto(ebay+'/ship/single/print/fixture');
  const frame = source.frameLocator('iframe[src*="/sh/ord/prt/widget"]');
  const button = frame.getByRole('button',{name:'Print through Invsto'});
  await expect(button).toHaveCount(1);
  await frame.getByRole('button',{name:'Print',exact:true}).click();
  const widget = source.frames().find(f=>f.url().includes('/sh/ord/prt/widget'));
  assert.equal(await widget.evaluate(()=>window.printClicks),1);
  const open = async () => {
    const page = ctx.waitForEvent('page',{timeout:8000});
    await button.click();
    const receiver = await page;
    await expect(receiver.locator('[data-destination] option[value="shipping"]')).toContainText('5XL Printer · Packing PC');
    await expect(receiver.locator('[data-destination] option[value="stock"]')).toHaveCount(0);
    return receiver;
  };
  const first = await open();
  await expect(first.locator('.print-document-title')).toHaveText('eBay · Shipping label + Packing slip');
  await expect(first.locator('[data-pages]')).toHaveValue('all');
  await first.locator('[data-cancel]').click();
  await expect(first.locator('#ebay-documents [data-status]')).toContainText('cancelled');
  assert.deepEqual(await first.evaluate(()=>[jobs.length,uploads.length]),[0,0]);
  await first.locator('[data-choose]').click();
  await first.locator('[data-destination]').selectOption('shipping');
  await first.locator('[data-copies]').fill('2');
  await expect(first.locator('[data-send]')).toHaveText('Send 4 pages');
  await first.locator('[data-send]').click();
  await expect(first.locator('#ebay-documents [data-status]')).toContainText('Queued 4 pages for 5XL Printer');
  assert.deepEqual(await first.evaluate(()=>[jobs.length,jobs[0].name,jobs[0].args._station_id,jobs[0].args._source_pages,jobs[0].args._copies]),[1,'enqueue_shipping_label_print','shipping',[1,2],2]);
  const uploaded=await first.evaluate(async()=>btoa(String.fromCharCode(...new Uint8Array(await uploads[0].blob.arrayBuffer()))));
  assert.notEqual(uploaded,combined.toString('base64'));
  for (const pdf of [uploaded,await first.evaluate(()=>jobs[0].args._pdf_base64)]) {
    const doc=await PDFDocument.load(Buffer.from(pdf,'base64'));
    assert.deepEqual(doc.getPages().map(p=>[p.getWidth(),p.getHeight()]),[[288,432],[288,432]]);
  }
  await first.reload();
  await expect(first.locator('#ebay-documents [data-status]')).toContainText('Queued 4 pages');
  await expect(first.locator('[data-destination]')).toHaveCount(0);
  await source.bringToFront();
  await frame.getByLabel('Shipping label').uncheck();
  const alert = source.waitForEvent('dialog',{timeout:4000});
  const click = frame.locator('#og-ebay-print-documents').click();
  const dialog = await alert;
  assert.match(dialog.message(),/updating the preview/);
  await dialog.accept(); await click;
  await widget.evaluate(data=>window.setPreview(data),slip.toString('base64'));
  const second = await open();
  await expect(second.locator('.print-document-title')).toHaveText('eBay · Packing slip');
  await expect(second.locator('[data-pages]')).toHaveValue('1');
  assert.equal(await second.evaluate(()=>jobs.length),0);
  await second.locator('[data-cancel]').click();
  assert.equal(await second.evaluate(async()=>btoa(String.fromCharCode(...new Uint8Array(await (await fetch(document.querySelector('[data-preview]').href)).arrayBuffer())))),slip.toString('base64'));
  assert.equal(await widget.evaluate(()=>window.printClicks),1);
});

test('downloaded documents work without the extension and reject Letter before storage', async t=>{
  const {ctx,combined}=await fixture(t,false);
  const page=await ctx.newPage();
  await page.goto(site+'print-stations.html?ebayDocuments=1');
  const upload = buffer=>page.locator('#ebay-documents input').setInputFiles({name:'slip.pdf',mimeType:'application/pdf',buffer});
  await upload(await documentBytes(1,[612,792]));
  await expect(page.locator('#ebay-documents [data-status]')).toContainText('not a 4 × 6');
  await expect(page.locator('[data-choose]')).toBeDisabled();
  await upload(combined);
  await expect(page.locator('#ebay-documents [data-status]')).toContainText('Adjusted the eBay layout to 4 × 6');
  await page.locator('[data-choose]').click();
  await page.locator('[data-destination]').selectOption('shipping');
  await page.locator('[data-pages]').fill('2');
  assert.deepEqual(await page.evaluate(()=>[jobs.length,uploads.length]),[0,0]);
  await page.locator('[data-send]').click();
  await expect(page.locator('#ebay-documents [data-status]')).toContainText('Queued 1 page');
  assert.deepEqual(await page.evaluate(()=>jobs[0].args._source_pages),[2]);
});
