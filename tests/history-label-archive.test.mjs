import {test,before,after} from 'node:test';
import {readFile, mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium,webkit,expect} from '@playwright/test';

let browser;
const root=new URL('../',import.meta.url);
const source=name=>readFile(new URL(name,root),'utf8');
before(async()=>{browser=await (process.env.INVSTO_LABEL_BROWSER==='webkit'?webkit:chromium).launch();});
after(async()=>{await browser?.close();});
async function open(t,role,phone=false){
  const page=await browser.newPage({viewport:{width:phone?390:1350,height:850},hasTouch:phone,isMobile:phone});
  page.setDefaultTimeout(6000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});
  await page.route('**/*',r=>r.abort());
  const html=(await source('ebay-order-history.html')).replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,'');
  await page.setContent(html);
  for(const file of ['dashboard.css','ebay-order-history.css','history-label-archive.css'])await page.addStyleTag({content:await source(file)});
  for(const file of ['history-label-archive.js','ebay-order-history.js'])await page.addScriptTag({content:await source(file)});
  await page.evaluate(role=>{
    window.calls=[];window.refreshed=0;window.restored=false;
    const orders=['one','two'].map((id,i)=>({id,order_number:'11-11111-1111'+i,label_file_path:'labels/test.pdf',
      label_storage_bucket:'ebay-labels',label_uploaded_at:'2026-12-01T13:00:00Z',
      label_metadata:{fileName:'test.pdf',trackingNumber:'123456789012'}}));
    const events=orders.map((o,i)=>({id:'event'+i,order_ids:[o.id],action:'attached',label_file_path:o.label_file_path}));
    events.push({id:'extra',order_ids:['one'],order_numbers:[orders[0].order_number],action:'extra_label',
      label_file_path:'labels/extra.pdf',source:'manual-label-upload',label_metadata:{fileName:'extra.pdf',trackingNumber:'987654321012'}});
    state.employee={active:true,role};state.labelEvents=events;
    window.supabase={
      from(table){const q={select(){return q;},in(){return q;},eq(){return q;},overlaps(){return q;},
        then(resolve){resolve({data:table==='ebay_orders'?orders:events});}};return q;},
      async rpc(name,args){
        calls.push({name,args});
        if(name==='delete_history_shipping_label')return window.failDelete?{error:{message:'Attachment changed. Refresh Order History.'}}:{data:{removed:args._targets.length}};
        if(name==='restore_history_shipping_label'){window.restored=true;return {data:'extra_label'};}
        if(name==='deleted_shipping_labels')return {data:args._restored===window.restored?[{
          id:'archived',order_number:orders[0].order_number,tracking:'123456789012',file_name:'file <b>1</b>.pdf',
          file_path:'labels/test.pdf',origin:'history',was_primary:true,deleted_by_name:'Employee <i>One</i>',
          deleted_at:'2026-12-10T14:15:00Z',restored_by_name:'Admin',restored_at:'2026-12-11T12:00:00Z'
        }]:[]};
        throw Error('Unexpected operation '+name);
      }
    };
    loadOrderHistory=async()=>{window.refreshed++;};
    setupListeners();
    const bin=document.getElementById('history-deleted-labels');
    const view=document.createElement('div');
    view.innerHTML=renderGroupLabelControl({buyer:'Test buyer'},orders);
    document.body.replaceChildren(bin,view,document.querySelector('.history-archive-dialog'));
  },role);
  return page;
}
test('employee can select just one order for deletion without admin recovery access',async t=>{
  const page=await open(t,'employee',true);
  await expect(page.locator('#history-deleted-labels')).toBeHidden();
  const main=page.locator('[data-delete-history-orders]:not([data-delete-history-extra])');
  await main.click();
  const dialog=page.locator('dialog[open]');
  await expect(dialog).toContainText('123456789012');
  await expect(dialog.locator('[data-delete]')).toBeDisabled();
  await dialog.locator('[data-all]').check();
  await dialog.locator('[data-cancel]').click();
  await expect(dialog).toHaveCount(0);assert.deepEqual(await page.evaluate(()=>calls),[]);
  await main.click();
  await dialog.locator('[data-order]').nth(1).check();
  await mkdir(new URL('test-results',root),{recursive:true});
  await page.screenshot({path:'test-results/history-employee-delete.png'});
  await dialog.locator('[data-delete]').click();
  await expect(dialog).toContainText('Label moved');
  assert.deepEqual(await page.evaluate(()=>calls),[{name:'delete_history_shipping_label',args:{
    _path:'labels/test.pdf',_targets:[{order_id:'two',event_ids:['event1'],is_primary:true,uploaded_at:'2026-12-01T13:00:00Z'}]}}]);
  await dialog.locator('[data-close]').click();
  await page.evaluate(()=>{window.failDelete=true;});
  await page.locator('[data-delete-history-extra]').click();
  await expect(dialog).toContainText('extra.pdf');
  await dialog.locator('[data-delete]').click();
  await expect(dialog).toContainText('Attachment changed');
  assert.equal(await page.evaluate(()=>refreshed),1);
  assert.equal(await page.evaluate(()=>calls[1].args._targets[0].is_primary),false);
});
test('admins can search by employee, restore, and see timestamps and names in the restoration history',async t=>{
  const page=await open(t,'admin',true);
  await page.locator('#history-deleted-labels').click();
  const dialog=page.locator('dialog[open]');
  await expect(dialog).toContainText('Employee <i>One</i>');
  await expect(dialog.locator('article i,article b')).toHaveCount(0);
  await dialog.getByRole('searchbox').fill('Employee');
  await dialog.getByRole('button',{name:'Search'}).click();
  await expect.poll(()=>page.evaluate(()=>calls.at(-1).args._search)).toBe('Employee');
  await expect(dialog.locator('[data-restore]')).toBeVisible();
  await mkdir(new URL('test-results',root),{recursive:true});
  await page.screenshot({path:'test-results/history-admin-archive.png'});
  assert.ok(await dialog.evaluate(d=>d.getBoundingClientRect().right<=innerWidth && d.scrollWidth<=d.clientWidth));
  page.once('dialog',d=>d.accept());
  await dialog.locator('[data-restore]').click();
  await expect(dialog).toContainText('Restored as an extra label');
  await dialog.locator('[data-view]').selectOption('restored');
  await expect(dialog).toContainText('Restored by Admin');
  await expect(dialog.locator('[data-restore]')).toHaveCount(0);
  assert.equal(await page.evaluate(()=>refreshed),1);
  assert.deepEqual(await page.evaluate(()=>calls.find(c=>c.name==='restore_history_shipping_label').args),{_id:'archived'});
});
