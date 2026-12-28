import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium,webkit,expect} from '@playwright/test';
import {testStore} from './cgl-stacks-fixture.mjs';

const root=new URL('../',import.meta.url);
const webkitMode=process.env.INVSTO_ITEM_BROWSER==='webkit';
let store,browser;
const pages=new Set(),errors=[];
const fixture=process.env.CGL_TEST_PHOTO;
const shot=async(page,name)=>{
  if(process.env.CGL_SCREENSHOTS)await page.screenshot({path:process.env.CGL_SCREENSHOTS+'/'+name+'.png',fullPage:true});
};
before(async()=>{
  store=await testStore();
  browser=await (webkitMode?webkit:chromium).launch();
});
after(async()=>{
  await browser?.close();await store?.db.close();
  assert.deepEqual(errors,[]);
});

async function open(width,actor=store.ann,signIn=false){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600});
  pages.add(page);
  page.setDefaultTimeout(7000);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('close',()=>pages.delete(page));
  await page.exposeFunction('storeRequest',async (name,args)=>{
    try{
      if(name==='headers')return {data:await store.act(actor,'select * from cgl_stack_sessions order by updated_at desc')};
      if(name==='read_cgl_stacks')return {data:await store.read(args._session,actor)};
      assert.ok(['change_cgl_stack','set_cgl_stack_limit'].includes(name));
      const data=await (name==='set_cgl_stack_limit'?store.resize:store.change)(args,actor);
      for(const p of pages) void p.evaluate(()=>window.notifyStacks?.()).catch(()=>{});
      return {data};
    }catch(e){return {error:{message:e.message}};}
  });
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.protocol==='blob:')return route.continue();
    if(url.hostname==='cdn.jsdelivr.net'||url.pathname==='/initSupabase.js'){
      return route.fulfill({contentType:'text/javascript',body:''});
    }
    if(url.hostname!=='stacks.test')return route.abort();
    if(url.pathname==='/close.jpg'&&fixture)return route.fulfill({path:fixture});
    const file=url.pathname.slice(1);
    if(!file.startsWith('cgl-')&&!file.startsWith('vendor/cgl-ocr/')&&!['index.html','auth.js','vendor/zxing-browser-0.1.5.min.js'].includes(file))return route.abort();
    await route.fulfill({path:new URL(file,root).pathname.replace(/^\/([A-Z]:)/,'$1')});
  });
  await page.addInitScript(({actor,role,signIn})=>{
    const session={user:{id:actor}};
    window.supabase={
      auth:{
        getSession:async()=>({data:{session:signIn&&!sessionStorage.signedIn?null:session}}),
        signInWithPassword:async()=>{sessionStorage.signedIn='1';return {data:{session}};},
        onAuthStateChange:()=>{}
      },
      from(table){
        return {select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{role,active:true}}),
          order:()=>window.storeRequest('headers')};
      },
      rpc:(name,args)=>window.storeRequest(name,args),
      channel(){return {on(type,filter,cb){
        if(type==='postgres_changes'&&filter.table==='cgl_stack_sessions')window.notifyStacks=cb;
        return this;
      },subscribe(cb){cb('SUBSCRIBED');return this;}};},
      removeChannel:()=>{}
    };
  },{actor,role:actor===store.ann?'seller':'employee',signIn});
  await page.goto('https://stacks.test/cgl-stacks.html'+(signIn?'?session='+signIn:''));
  if(signIn){
    await page.fill('#email','seller@example.test');await page.fill('#password','test-password');
    await page.click('#login-submit');
  }
  await expect(page.locator('#new-session')).toBeEnabled();
  return page;
}
async function create(page,name,height){
  await page.locator('#new-session').click();
  await page.fill('#name',name);await page.fill('#height',String(height));
  await page.click('#save-session');
  await expect(page.locator('#title')).toHaveText(name);
}
async function add(page,serial){
  await page.fill('#serial',serial);await page.click('#add');
  await expect(page.locator('#list .entry strong').first()).toHaveText(serial);
}
async function setLimit(page,n){
  await page.click('#edit-limit');
  await page.fill('#limit-value',String(n));
  await page.click('#save-limit');
  await expect(page.locator('#stats')).toContainText('Limit '+n+' per stack');
}
async function confirm(page,id){
  await page.click(id);await page.click('#yes');
}
async function fits(page){
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
}
// Inspect the tones actually scheduled by Web Audio without recording the device.
async function listen(page){
  await page.evaluate(()=>{
    window.tones=[];
    const api=(window.AudioContext||window.webkitAudioContext).prototype;
    const create=api.createOscillator;
    api.createOscillator=function(){
      const osc=create.call(this),freq=osc.frequency;
      const begin=freq.setValueAtTime.bind(freq),ramp=freq.exponentialRampToValueAtTime.bind(freq);
      let from,to;
      freq.setValueAtTime=(v,t)=>{from=v;return begin(v,t);};
      freq.exponentialRampToValueAtTime=(v,t)=>{to=v;return ramp(v,t);};
      const start=osc.start.bind(osc);
      osc.start=at=>{start(at);window.tones.push({from,to,at});};
      return osc;
    };
  });
  return ()=>page.evaluate(()=>window.tones);
}
test('two employees, real SQL with simulated realtime, correct reindex, rebuild through refresh, archive and new session',async()=>{
  const phone=await open(390),desk=await open(1280,store.bill);
  await expect(phone.locator('#back')).toHaveAttribute('href','seller-dashboard.html');
  await expect(desk.locator('#back')).toHaveAttribute('href','worker-dashboard.html');
  await shot(phone,'empty');
  await create(phone,'Sunday watch sale',4);
  await expect(desk.locator('#title')).toHaveText('Sunday watch sale',{timeout:3500});
  await add(phone,'X01001');
  await phone.click('#new-stack');await expect(phone.locator('#pile-title')).toContainText('Stack 2');
  await add(phone,'X01002');
  await phone.click('#new-stack');await expect(phone.locator('#pile-title')).toContainText('Stack 3');
  for(const s of ['4072000001AX','4072000002DY','4072000003CX','4072000004BX'])await add(phone,s);
  await expect(phone.locator('#next')).toBeVisible();
  await expect(desk.locator('#stats')).toContainText('6 certificates',{timeout:3000});
  await desk.fill('#find','0002dy');
  await expect(desk.locator('#results')).toContainText('Stack 3 · Position 3');
  await desk.locator('#results button').click();
  await expect(desk.locator('#confirm-title')).toHaveText('Stack 3 · Position 3');
  await desk.click('#yes');
  await expect(phone.locator('#list .entry')).toHaveCount(3,{timeout:3000});
  await expect(phone.locator('#list .entry:nth-child(3) strong')).toHaveText('4072000001AX');
  await expect(phone.locator('#latest')).toContainText('Bill');
  await shot(desk,'desktop');await shot(phone,'phone');await fits(phone);
  await phone.click('#undo');await expect(phone.locator('#confirm-text')).toContainText('back at position 3');
  await phone.click('#yes');await expect(phone.locator('#list .entry')).toHaveCount(4);
  await confirm(phone,'#rebuild');await expect(phone.locator('#rebuild-bar')).toBeVisible();
  await add(phone,'4072000001AX');
  await phone.reload();await expect(phone.locator('#rebuild-bar')).toBeVisible();
  await expect(phone.locator('#list .entry')).toHaveCount(1);
  await add(phone,'4072000002DY');
  await phone.click('#finish');await expect(phone.locator('#changes')).toContainText('4072000003CX');
  await phone.click('#yes');await expect(phone.locator('#rebuild-bar')).toBeHidden();
  await phone.fill('#serial','4072000001AX');await phone.click('#add');
  await expect(phone.locator('#repeat-where')).toContainText('Stack 3 · Position 2');
  await phone.click('#skip-copy');
  await phone.fill('#serial','X01002');await phone.click('#add');
  await expect(phone.locator('#repeat-where')).toContainText('Stack 2 · Position 1');
  await phone.click('#skip-copy');
  await expect(phone.locator('#list .entry')).toHaveCount(2);
  await phone.setViewportSize({width:320,height:640});await fits(phone);
  await confirm(phone,'#archive');await expect(phone.locator('#scanner')).toBeHidden();
  await expect(desk.locator('#archive')).toHaveText('Reopen session');
  await create(phone,'Fresh pile',10);
  await expect(phone.locator('#sessions option')).toHaveCount(2);
  await expect(phone.locator('#list .entry')).toHaveCount(0);
  await phone.close();await desk.close();
});

test('stale pull dialog is rejected after another user changes the stack',async()=>{
  const a=await open(375),b=await open(1024,store.bill);
  await create(a,'Two pickers',5);await add(a,'B12345');
  await b.locator('#sessions').selectOption(await a.locator('#sessions').inputValue());
  await expect(b.locator('#list .entry')).toHaveCount(1);
  await a.click('[data-pull="B12345"]');
  await add(b,'C12345');
  await a.click('#yes');
  await expect(a.locator('#banner')).toContainText('Stack changed');
  await expect(a.locator('#list .entry')).toHaveCount(2);
  await a.close();await b.close();
});

test('change 10 to 5 mid-session across users, preserve all positions and use the new limit on new piles',async()=>{
  const phone=await open(390),desk=await open(1200,store.bill);
  await create(phone,'Resize in progress',10);
  await desk.locator('#sessions').selectOption(await phone.locator('#sessions').inputValue());
  for(let i=1;i<=7;i++)await add(phone,'T0000'+i);
  await phone.click('#edit-limit');await expect(phone.locator('#limit-value')).toHaveValue('10');
  await phone.fill('#limit-value','0');await phone.click('#save-limit');
  await expect(phone.locator('#resize')).toBeVisible();await phone.click('#cancel-limit');
  await expect(phone.locator('#stats')).toContainText('Limit 10');
  await phone.click('#edit-limit');await phone.fill('#limit-value','5');
  await expect(phone.locator('#limit-preview')).toHaveText('Stack 1 · 7 / 5 · Full');
  await shot(phone,'limit');await phone.click('#save-limit');
  await expect(desk.locator('#stats')).toContainText('Limit 5');
  await expect(desk.locator('#add')).toHaveText('Check');
  await expect(phone.locator('#count')).toHaveText('7 / 5');
  await expect(phone.locator('#next')).toBeVisible();await shot(phone,'full-pile');
  await desk.fill('#find','T00005');await expect(desk.locator('#results')).toContainText('Stack 1 · Position 3');
  await phone.reload();await expect(phone.locator('#count')).toHaveText('7 / 5');
  await phone.click('#next');await expect(phone.locator('#count')).toHaveText('0 / 5');
  await add(phone,'T00008');await phone.locator('#mobile-stack').selectOption('1');
  await confirm(phone,'[data-pull="T00005"]');
  await expect(phone.locator('#count')).toHaveText('6 / 5');
  await expect(phone.locator('#list .entry:nth-child(3) strong')).toHaveText('T00004');
  await setLimit(phone,8);await expect(phone.locator('#remaining')).toHaveText('2 open');
  await add(phone,'T00009');await phone.setViewportSize({width:320,height:670});await fits(phone);
  await confirm(phone,'#archive');await expect(phone.locator('#edit-limit')).toBeHidden();
  await phone.close();await desk.close();
});

test('camera permission failure leaves manual scanning available',async()=>{
  const p=await open(360);await create(p,'Camera access',8);
  await p.evaluate(()=>Object.defineProperty(navigator,'mediaDevices',{value:{
    getUserMedia:async()=>{throw new DOMException('Blocked','NotAllowedError');}
  }}));
  await p.click('#camera');await expect(p.locator('#feedback')).toContainText('Allow camera');
  await add(p,'C960310');await fits(p);await p.close();
});

test('repeats in a full stack from another pile, exact search, single pull, double-check and undo',async()=>{
  const p=await open(390),other=await open(1200,store.bill);
  await create(p,'Matching certificates',5);
  await other.locator('#sessions').selectOption(await p.locator('#sessions').inputValue());
  for(let i=1;i<=5;i++)await add(p,'AX000'+i);
  await p.fill('#serial','NEW001');await p.click('#add');
  await expect(p.locator('#feedback')).toContainText('is full');
  await expect(p.locator('#list .entry')).toHaveCount(5);
  await p.click('#next');await add(p,'BZ0001');
  await p.fill('#serial','ax-0003');await p.click('#add');
  await expect(p.locator('#repeat-where')).toHaveText('Stack 1 · Position 3');
  await expect(p.locator('#repeat-impact')).toContainText('6 / 5');
  await shot(p,'repeat');await fits(p);
  await p.click('#place-copy');
  await expect(p.locator('#feedback')).toContainText('Stack 1 · Position 3');
  await expect(p.locator('#list .entry strong')).toHaveText(['BZ0001']);
  await expect(other.locator('#list .entry strong')).toHaveText(['AX0005','AX0004','AX0003','AX0003','AX0002','AX0001']);
  await p.fill('#find','AX0003');
  await expect(p.locator('#results .entry')).toHaveCount(2);
  await expect(p.locator('#results .entry').last()).toContainText('Position 4');
  await shot(p,'repeat-search');
  await p.click('#repeat-search');await p.click('#place-copy');
  await expect(p.locator('#count')).toHaveText('7 / 5');
  await expect(p.locator('#list .entry').nth(4)).toContainText('Copy 3 of 3');
  await confirm(p,'[data-pull="AX0003"][data-position="4"]');
  await expect(p.locator('#count')).toHaveText('6 / 5');
  await p.click('#undo');await expect(p.locator('#confirm-text')).toContainText('back at position 4');
  await p.click('#yes');
  await expect(p.locator('#count')).toHaveText('7 / 5');
  await p.fill('#serial','AX0003');await p.click('#add');
  await expect(p.locator('#repeat-where')).toHaveText('Stack 1 · Position 3');
  await p.click('#place-copy');await expect(p.locator('#count')).toHaveText('8 / 5');
  await expect(other.locator('#count')).toHaveText('8 / 5');
  await p.click('#undo');await expect(p.locator('#confirm-text')).toContainText('at position 3');
  await p.click('#yes');await expect(p.locator('#count')).toHaveText('7 / 5');
  await expect(other.locator('#count')).toHaveText('7 / 5');
  await p.reload();await p.locator('#mobile-stack').selectOption('1');
  await expect(p.locator('#count')).toHaveText('7 / 5');
  await shot(p,'copies');await fits(p);
  await p.fill('#serial','AX0003');await p.click('#add');
  await confirm(other,'[data-pull="AX0005"]');
  await expect(other.locator('#count')).toHaveText('6 / 5');
  await expect(p.locator('#place-copy')).toBeDisabled();
  await expect(p.locator('#repeat-impact')).toContainText('Stack changed');
  await p.click('#skip-copy');
  await expect(p.locator('#count')).toHaveText('6 / 5');
  await p.close();await other.close();
});

test('back-to-back repeats and rebuild review count individual copies',async()=>{
  const p=await open(320);await create(p,'Adjacent copies',1);
  await add(p,'RX0001');await p.click('#again');
  await expect(p.locator('#repeat-where')).toHaveText('Stack 1 · Position 1');
  await fits(p);await p.click('#place-copy');
  await expect(p.locator('#count')).toHaveText('2 / 1');
  await confirm(p,'#rebuild');await add(p,'RX0001');
  await p.click('#finish');await expect(p.locator('#changes')).toContainText('Removed · RX0001');
  await p.click('#no');await p.click('#again');await p.click('#place-copy');
  await p.click('#finish');await expect(p.locator('#changes')).toContainText('Same certificates · 2 scanned');
  await p.click('#yes');await expect(p.locator('#rebuild-bar')).toBeHidden();await p.close();
});

test('Scan with phone opens the chosen pile after sign-in and reflects scans on the computer',async()=>{
  const desk=await open(1220);await create(desk,'Phone QR handoff',8);
  await add(desk,'X99111');
  await desk.click('#new-stack');await expect(desk.locator('#pile-title')).toContainText('Stack 2');
  await desk.click('[data-stack="1"]');await desk.click('#stack-phone');
  await expect(desk.locator('#stack-pair-qr svg')).toBeVisible();
  const url=new URL(await desk.locator('#stack-pair-link').getAttribute('href'));
  assert.equal(url.searchParams.get('stack'),'1');
  const phone=await open(360,store.bill,url.search.slice('?session='.length));
  await expect(phone.locator('#title')).toHaveText('Phone QR handoff');
  await expect(phone.locator('#pile-title')).toContainText('Stack 1');
  await add(phone,'X99112');await desk.click('#stack-pair-done');
  await expect(desk.locator('#list')).toContainText('X99112');
  await fits(phone);await phone.close();await desk.close();
});
test('opening a shared phone link returns to its session through sign-in',async()=>{
  const page=await open(390);await create(page,'Shared by link',8);
  const id=await page.locator('#sessions').inputValue();
  await create(page,'A different session',10);
  const other=await open(390,store.bill,id);
  await expect(other.locator('#title')).toHaveText('Shared by link');
  await page.close();await other.close();
});

test('scan sounds distinguish a saved card from a full pile and mute locally',{skip:webkitMode},async()=>{
  const p=await open(320);await create(p,'Scan audio',1);
  const tones=await listen(p),toggle=p.getByRole('button',{name:'Scan sounds'});
  await expect(toggle).toHaveAttribute('aria-pressed','true');
  await add(p,'AC0001');
  const [saved]=await tones();
  assert.ok(saved.to>saved.from);
  await p.fill('#serial','AC0002');await p.click('#add');
  await expect(p.locator('#feedback')).toContainText('is full');
  const all=await tones();
  assert.equal(all.length,3);
  assert.ok(all[1].from<saved.from && all[2].from<saved.from && all[2].at>all[1].at);
  await toggle.click();await p.click('#add');
  assert.equal((await tones()).length,3);
  await p.reload();await expect(toggle).toHaveAttribute('aria-pressed','false');
  const retryTones=await listen(p);
  await toggle.click();await expect(toggle).toHaveAttribute('aria-pressed','true');
  await p.click('#next');
  await expect(p.locator('#scan-title')).toContainText('stack 2');
  await p.evaluate(()=>{window.supabase.rpc=async()=>({error:{message:'Test save failed'}});});
  await p.fill('#serial','AC0002');await p.click('#add');
  await expect(p.locator('#banner')).toContainText('Test save failed');
  assert.deepEqual((await retryTones()).map(t=>t.from),all.slice(1).map(t=>t.from));
  await expect(p.locator('#list .entry')).toHaveCount(0);
  await fits(p);await p.close();
});

test('trailing characters trigger a real line read while a complete short serial stays intact',async()=>{
  const p=await open(390);
  const results=await p.evaluate(async()=>{
    const worker=await CglCamera.reader();
    const canvas=document.createElement('canvas');canvas.width=760;canvas.height=150;
    const ctx=canvas.getContext('2d');
    ctx.font='bold 36px Arial';
    // Simulate a confident, truncated block result. The second pass must
    // recover the actual pixels, including a digit it was never given.
    const word=(text,x)=>({text,confidence:94,bbox:{x0:x,x1:x+Math.round(ctx.measureText(text).width),y0:55,y1:82}});
    const line={text:'SERIAL : B30408',words:[word('SERIAL :',50),word('B30408',240)]};
    let retries=0;
    const reader={recognize(image,params,output){
      if(image===canvas) return {data:{blocks:[{paragraphs:[{lines:[line]}]}]}};
      retries++;
      return worker.recognize(image,params,output);
    }};
    const read=async serial=>{
      ctx.fillStyle='#f4f1e3';ctx.fillRect(0,0,760,150);
      ctx.fillStyle='#161618';ctx.fillText('SERIAL :',50,82);ctx.fillText(serial,240,82);
      ctx.fillText('Natural Diamonds',50,128);
      return CglCamera.recognize(reader,canvas);
    };
    try{
      const whole=await read('B30408'),recovered=await read('B304089');
      return {whole,recovered,retries};
    }finally{await worker.terminate();}
  });
  assert.equal(results.whole.value,'B30408');
  assert.equal(results.whole.safe,true);
  assert.equal(results.retries,1);
  assert.equal(results.recovered.value,'B304089');
  assert.equal(results.recovered.safe,true);
  await p.close();
});

test('isolated initial needs visual confirmation and clipped groups wait for a better frame',async()=>{
  const p=await open(390);
  const results=await p.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=640;canvas.height=120;
    const word=(text,x0,x1)=>({text,confidence:95,bbox:{x0,x1,y0:30,y1:60}});
    function scan(first,recheck,confidence=94){
      const words=[word('SERIAL',20,120),word(':',132,138),word(first,150,162),
        word('10234',174,270),word('5678',294,370)];
      const line={text:words.map(w=>w.text).join(' '),words};
      return CglCamera.recognize({recognize(image,params){
        if(image===canvas) return {data:{text:line.text,blocks:[{paragraphs:[{lines:[line]}]}]}};
        if(image.width>=100 || params.tessedit_pageseg_mode!=='10') throw Error('Expected a single character');
        return {data:{text:recheck,confidence}};
      }},canvas);
    }
    const recovered=await scan('|','J'),other=await scan(']','K');
    const uncertain=await scan('|','J',39),conflict=await scan('1','J');
    canvas.height=60;
    const clipped=await scan('1','1');
    return {recovered,other,uncertain,conflict,clipped};
  });
  assert.equal(results.recovered.value,'J102345678');
  assert.equal(results.recovered.safe,true);
  assert.equal(results.other.value,'K102345678');
  assert.equal(results.uncertain,null);
  assert.equal(results.conflict.safe,false);
  assert.equal(results.clipped,null);
  await p.close();
});

test('spaced letter pairs keep genuine repeats and recheck overlapping characters',async()=>{
  const p=await open(390);
  const results=await p.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=600;canvas.height=140;
    const word=(text,x0,x1,confidence=95)=>({text,confidence,bbox:{x0,x1,y0:45,y1:75}});
    async function scan(overlap,recheck,confidence=93){
      const group=word('Qq58',236,318,40);
      group.symbols=[word('Q',236,256),word('q',overlap?245:258,overlap?255:275),
        word('5',278,296),word('8',299,318)];
      const words=[word('SERIAL:',30,130),word('2610',144,220),group,word('AB',333,375),word('RT',389,430)];
      const line={text:words.map(w=>w.text).join(' '),words};
      return CglCamera.recognize({recognize(image,params){
        if(image===canvas)return {data:{text:line.text,blocks:[{paragraphs:[{lines:[line]}]}]}};
        if(image.width>=350 || params.tessedit_pageseg_mode!=='7')throw Error('Expected just the unclear group');
        return {data:{text:recheck,confidence}};
      }},canvas);
    }
    return [await scan(true,'Q58'),await scan(false,'QQ58'),await scan(false,'Q58'),
      await scan(true,'W58'),await scan(true,'Q58',42)];
  });
  assert.deepEqual(results[0],{value:'2610Q58ABRT',confidence:93,safe:true});
  assert.deepEqual(results[1],{value:'2610QQ58ABRT',confidence:93,safe:true});
  for(const hit of results.slice(2)){
    assert.equal(hit.safe,false);
    assert.equal(hit.value,'2610QQ58ABRT');
  }
  await p.close();
});

test('overlapping print requires matching reads of the labeled row and isolated value',async()=>{
  const p=await open(390);
  const results=await p.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=500;canvas.height=150;
    const g=canvas.getContext('2d');
    g.fillStyle='white';g.fillRect(0,0,500,150);
    g.fillStyle='black';g.fillRect(41,20,10,20);g.fillRect(145,47,168,17);
    g.fillStyle='red';g.fillRect(40,47,80,17);
    g.fillStyle='blue';g.fillRect(40,63,220,24);
    const model={text:'MODEL : X1234',words:[
      {text:'MODEL',bbox:{x0:40,y0:20,x1:123,y1:40}},
      {text:'X1234',bbox:{x0:147,y0:20,x1:260,y1:40}}
    ]};
    const merged={text:'Rah 4419880Y'};
    async function scan(line,value,confidence=91){
      let calls=0;
      return CglCamera.recognize({recognize(image,params){
        if(image===canvas)return {data:{text:model.text+'\n'+merged.text,
          blocks:[{paragraphs:[{lines:[model,merged]}]}]}};
        const {data}=image.getContext('2d').getImageData(0,0,image.width,image.height);
        const hasLabel=data.some((v,i)=>i%4===0 && v>200 && data[i+1]<20);
        if(hasLabel!==(calls++===0) || params.tessedit_pageseg_mode!=='7')throw Error('Unexpected row crop');
        return {data:hasLabel?{text:line,confidence:8}:{text:value,confidence}};
      }},canvas);
    }
    const line='SERIAL.:.4100234567DX';
    return [await scan(line,'4100234567DX'),await scan(line,'4100234567DX',36),
      await scan(line,'4100234567DY'),await scan('MODEL : X1234','X1234'),
      await scan('4100234567DX','4100234567DX'),await scan('SERIAL : 2750000000000000','2750000000000000')];
  });
  assert.deepEqual(results[0],{value:'4100234567DX',confidence:91,safe:true});
  assert.equal(results[1].safe,false);
  assert.deepEqual(results.slice(2),[null,null,null,null]);
  await p.close();
});

test('wrapped serials isolate punctuation and recheck the actual value before saving',async()=>{
  const p=await open(390);
  const results=await p.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=600;canvas.height=180;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,600,180);
    ctx.fillStyle='black';ctx.fillRect(50,90,5,5);ctx.fillRect(50,104,5,5);
    ctx.fillRect(62,80,15,30);
    const text='"41002345670X';
    const row={text,words:[{text,confidence:0,bbox:{x0:50,y0:80,x1:380,y1:110},
      symbols:[{bbox:{x1:55}},{bbox:{x0:62}}]}]};
    const label={text:'SUISSE MOVEMENT. SERIAL'};
    const read=(value,confidence,lines=[label,row])=>CglCamera.recognize({recognize(image,params){
      if(image===canvas)return {data:{blocks:[{paragraphs:[{lines}]}]}};
      if(params.tessedit_pageseg_mode!=='7')throw Error('Expected one line');
      const pixels=image.getContext('2d').getImageData(0,0,image.width,image.height).data;
      const left=pixels.findIndex((v,i)=>i%4===0 && v<128)/4%image.width;
      if(left<18 || left>26)throw Error('Value missing or punctuation retained');
      return {data:{text:value,confidence}};
    }},canvas);
    return [await read('4100234567DX',91),await read('4100234567DX',48),
      await read('8522110000AB',98),await read('4100234567DX',95,[row])];
  });
  assert.deepEqual(results[0],{value:'4100234567DX',confidence:91,safe:true});
  assert.equal(results[1].safe,false);
  assert.equal(results[2].safe,false);
  assert.equal(results[3],null);
  await p.close();
});

test('real browser OCR of a printed serial on a simulated rear-camera stream, duplicate hold and camera stop',{skip:webkitMode},async()=>{
  const p=await open(390);await create(p,'Close-up test',10);
  const tones=await listen(p);
  const expected=fixture?process.env.CGL_TEST_SERIAL:'4072000012DY';
  assert.ok(expected,'Set CGL_TEST_SERIAL alongside CGL_TEST_PHOTO');
  await p.evaluate(async ({usePhoto,center})=>{
    const canvas=document.createElement('canvas');canvas.width=960;canvas.height=1280;
    const g=canvas.getContext('2d');
    window.printTest=(serial,tilt=0)=>{
      g.fillStyle='#f4f1e3';g.fillRect(0,0,960,1280);g.fillStyle='#161618';g.font='bold 35px Arial';
      g.save();g.translate(480,640);g.rotate(tilt);g.translate(-480,-640);
      g.fillText('ORIGINAL SUISSE',130,600);g.fillText('MOVEMENT. SERIAL : '+serial,130,657);
      g.fillText('Natural Diamonds',130,710);
      g.restore();
    };
    if(usePhoto){
      const img=new Image();img.src='/close.jpg';await img.decode();
      g.imageSmoothingQuality='high';g.drawImage(img,0,640-center,960,1280);
    }else window.printTest('4072000012DY');
    const frame=g.getImageData(0,0,960,1280);
    window.feed=canvas.captureStream(10);
    g.putImageData(frame,0,0);
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async constraints=>{
      if(constraints.video.facingMode.ideal!=='environment'||constraints.audio!==false)throw Error('Unexpected camera');
      return window.feed;
    }});
  },{usePhoto:!!fixture,center:Number(process.env.CGL_TEST_CENTER||640)});
  await p.click('#camera');
  await expect(p.locator('#list .entry strong').first()).toHaveText(expected,{timeout:18000});
  await expect(p.locator('#reading')).toContainText('next certificate',{timeout:10000});
  await expect(p.locator('#list .entry')).toHaveCount(1);
  assert.equal((await tones()).length,1);
  await shot(p,'camera');await fits(p);
  await setLimit(p,1);
  await expect(p.locator('#reading')).toContainText('Stack full');
  await setLimit(p,2);
  await expect(p.locator('#camera')).toHaveText('Stop camera');
  await p.evaluate(()=>window.printTest('K 12345 6789',.065));
  await expect(p.locator('#list .entry strong').first()).toHaveText('K123456789',{timeout:15000});
  await expect(p.locator('#reading')).toContainText('Stack full');
  await p.click('#next');
  await expect(p.locator('#scan-title')).toContainText('stack 2');
  await expect(p.locator('#reading')).toContainText('next certificate',{timeout:10000});
  await expect(p.locator('#list .entry')).toHaveCount(0);
  await p.evaluate(()=>window.printTest('4072000017DY'));
  await expect(p.locator('#list .entry strong').first()).toHaveText('4072000017DY',{timeout:15000});
  await p.evaluate(()=>window.printTest('K123456789'));
  await expect(p.locator('#repeat-where')).toHaveText('Stack 1 · Position 1',{timeout:15000});
  assert.equal((await tones()).length,5); // Three saves and one double alert.
  await p.click('#place-copy');
  await expect(p.locator('#feedback')).toContainText('Copy saved');
  assert.equal((await tones()).length,6);
  await expect(p.locator('#reading')).toContainText('next certificate',{timeout:8000});
  await expect(p.locator('#repeat')).toBeHidden();
  await expect(p.locator('#stats')).toContainText('4 certificates');
  await expect(p.locator('#list .entry')).toHaveCount(1);
  await setLimit(p,1);
  await p.evaluate(()=>window.printTest('4072000017DY'));
  await expect(p.locator('#repeat-where')).toHaveText('Stack 2 · Position 1',{timeout:15000});
  await p.click('#skip-copy');
  await expect(p.locator('#feedback')).toContainText('No copy added');
  assert.equal((await tones()).length,8); // Skipping never plays a success sound.
  await expect(p.locator('#count')).toHaveText('1 / 1');
  await p.evaluate(()=>window.printTest(''));
  await expect.poll(async()=>(await tones()).length,{timeout:15000}).toBe(10);
  const alerts=await tones();
  assert.ok(alerts.slice(-2).every(t=>t.to<t.from));
  await expect(p.locator('#count')).toHaveText('1 / 1');
  await p.click('#camera');
  await expect(p.locator('#viewfinder')).toBeHidden();
  assert.equal(await p.evaluate(()=>window.feed.getTracks()[0].readyState),'ended');
  for(const query of ['K 12345 6789','K123456789']){
    await p.fill('#find',query);
    await expect(p.locator('#results .entry strong')).toHaveText(['K123456789','K123456789']);
  }
  await p.close();
});

test('choose a single close-up and check before adding it',async()=>{
  const p=await open(390);await create(p,'Single photo',10);
  const image=fixture?await readFile(fixture):Buffer.from(await p.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=640;
    const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,1000,640);
    g.fillStyle='black';g.font='32px Arial';g.fillText('SUISSE MOVEMENT. SERIAL',148,297);
    g.fillText(':4072000012DY',148,340);
    return canvas.toDataURL('image/png').split(',')[1];
  }),'base64');
  await p.locator('#photo').setInputFiles({name:fixture?'close.jpg':'sample.png',mimeType:fixture?'image/jpeg':'image/png',buffer:image});
  await expect(p.locator('#feedback')).not.toContainText('Reading photo',{timeout:30000});
  await expect(p.locator('#serial'),await p.locator('#feedback').innerText()).toHaveValue(fixture?process.env.CGL_TEST_SERIAL:'4072000012DY');
  await expect(p.locator('#list .entry')).toHaveCount(0);
  await p.click('#add');await expect(p.locator('#list .entry')).toHaveCount(1);
  await p.close();
});
