import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source=await readFile(new URL('../ebay-report-refresh.js',import.meta.url),'utf8');
async function run({expire=false,fail=false}={}){
 const calls=[],listeners=new Set(),origin='https://antdamus.github.io',status={},navigations=[];
 let boot,serial=0,claims=0,clock=0,active=0,maxActive=0;
 const job=id=>({kind:'payments',id,ticket:id});
 const db={auth:{getSession:async()=>({data:{session:{}}})},rpc:async(n,p)=>{
  calls.push([n,p]);
  if(n==='claim_ebay_health_jobs')return {data:++claims===1?[job('a'),job('b'),job('c')]:claims===2?[job('d')]:[]};
  if(n==='finish_ebay_health_job'){
   if(expire)clock=360001;
   if(fail&&p._ticket==='b'&&!p._error)return {error:{message:'Order outside the requested sale dates'}};
   return {};
  }
  assert.equal(n,'release_ebay_health_jobs');return {};
 }};
 const win={supabaseClient:db,addEventListener(k,f){if(k==='load')boot=f;else listeners.add(f);},removeEventListener(k,f){listeners.delete(f);},
  postMessage(m){if(m.type==='OG_REPORT_FINISH')return;assert.equal(m.type,'OG_PERFORMANCE_READ');
   maxActive=Math.max(maxActive,++active);
   queueMicrotask(()=>{active--;for(const f of listeners)f({origin,source:win,data:{channel:'invstoReportResult',id:m.id,reply:{ok:true,rows:[]}}});});
  }};
 win.top=win;
 runInNewContext(source,{window:win,document:{documentElement:{dataset:{invstoPerformanceWorker:'1'}},querySelector:()=>status},
  Date:{now:()=>clock},location:{origin,href:origin+'/Invsto/ebay-report-refresh.html?job=1&performance=catchup',replace:url=>navigations.push(url)},
  URL,crypto:{randomUUID:()=>String(++serial)},setTimeout:()=>0,clearTimeout(){}});
 await boot();return {calls,claims,maxActive,status,navigations};
}
test('catch-up claims further batches and keeps the actual reconciliation error',async()=>{
 const {calls,claims,maxActive,status,navigations}=await run({fail:true});
 assert.equal(claims,3);assert.equal(maxActive,2);
 assert.deepEqual(calls.filter(([n,p])=>n==='finish_ebay_health_job'&&!p._error).map(([,p])=>p._ticket),['a','b','c','d']);
 assert.match(calls.find(([n,p])=>n==='finish_ebay_health_job'&&p._error)[1]._error,/Order outside the requested sale dates/);
 assert.match(status.textContent,/3 source checks verified · 1 need a retry/);
 assert.equal(navigations.length,0,'a completed queue must close instead of looping');
});
test('the time budget returns unstarted reservations without marking them verified',async()=>{
 const {calls,claims,navigations}=await run({expire:true});
 assert.equal(claims,1);
 assert.deepEqual(Array.from(calls.find(([n])=>n==='release_ebay_health_jobs')[1]._tickets),['c']);
 assert.equal(calls.filter(([n])=>n==='finish_ebay_health_job').length,2);
 assert.deepEqual(navigations,['https://antdamus.github.io/Invsto/ebay-report-refresh.html?job=360001&performance=catchup']);
});
