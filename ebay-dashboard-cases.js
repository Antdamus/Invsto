// Read-only case index shared by Operations and Weekly marketplace sales.
// The local workflow can remain open after eBay closes a case.
(function(root){
 'use strict';
 const lanes=['payment_dispute','return','case','inquiry'];
 const terminal=/(^|_)(CLOSED|CANCELLED|CANCELED|RESOLVED|SELLER_WON|SELLER_LOST|DISPUTE_REVERSED|REJECTED|DECLINED)($|_)/;
 const pending=new WeakMap();
 function state(c){
  const ebay=String(c.ebay_status||'').trim().toUpperCase();
  const internal=String(c.status||'').trim().toUpperCase();
  if(ebay==='CLOSED_ESCALATED')return terminal.test(internal)?'closed':'escalated';
  if(terminal.test(ebay||internal))return 'closed';
  return ebay||internal?'active':'unknown';
 }
 function index(cases,health,now=Date.now()){
  const times=lanes.map(k=>Date.parse(health.find(v=>v.lane===k)?.last_success_at));
  const checked=Math.min(...times);
  const fresh=times.every(t=>Number.isFinite(t)&&t<=now+60000&&now-t<=86400000);
  const active=[],escalated=[],orders=new Map(),refs=new Map();
  for(const c of cases){
   const s=state(c);
   if(c.ebay_return_id)refs.set(String(c.ebay_return_id),c);
   if(s==='closed')continue;
   if(s==='active')active.push(c);
   if(s==='escalated')escalated.push(c);
   if(c.order_number){
    if(!orders.has(c.order_number))orders.set(c.order_number,[]);
    orders.get(c.order_number).push(c);
   }
  }
  return {fresh,checked,active,escalated,orders,refs};
 }
 async function read(client){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
  try{
   const cases=[];
   const pageCases=async()=>{
    let size;
    do{
     const {data,error,count}=await client.from('ebay_return_cases')
      .select('id,source_lane,order_number,buyer_username,ebay_return_id,ebay_status,status',{count:'exact'})
      .or('ebay_status.is.null,ebay_status.not.in.(CLOSED,CS_CLOSED)')
      .order('id').range(cases.length,cases.length+499).abortSignal(ctrl.signal);
     if(error||!Array.isArray(data)||!Number.isInteger(count)||size!=null&&size!==count||!data.length&&count>cases.length)
      throw Error('Incomplete eBay case list');
     size=count;
     cases.push(...data);
    }while(cases.length<size);
    if(cases.length!==size||new Set(cases.map(c=>c.id)).size!==size)throw Error('eBay cases changed while loading');
   };
   const [,health]=await Promise.all([pageCases(),client.from('ebay_issue_sync_lanes')
    .select('lane,last_success_at').in('lane',lanes).abortSignal(ctrl.signal)]);
   return index(cases,health.error?[]:health.data||[]);
  }finally{clearTimeout(timer);}
 }
 function load(client){
  if(!pending.has(client))pending.set(client,read(client).finally(()=>pending.delete(client)));
  return pending.get(client);
 }
 const labels={routine:'Pending without a known issue',dispute:'Payment disputes',return:'Returns',case:'Other eBay cases',review:'Needs review'};
 const laneKey={payment_dispute:'dispute',return:'return',case:'case',inquiry:'case'};
 function classify(r,idx,verified){
  const info=r.holdInfo, reasons=info?.categories||[];
  const sale=r.kind==='sale',direct=idx?.refs.get(String(r.ref||'').replace(/^.*-/,''));
  const issues=sale?(idx?.orders.get(r.oid)||[]):direct?[direct]:[];
  const open=issues.filter(c=>state(c)==='active');
  const groups=new Set(open.map(c=>laneKey[c.source_lane]));
  const conflict=info?.releaseObserved&&Date.parse(info.financeChecked)>Date.parse(verified);
  let bucket,warning='';
  if(!sale){
   // Match a reserve to its own reference, never to another issue on the same order.
   bucket=({dispute:'dispute',return:'return'})[r.kind]||laneKey[direct?.source_lane]||'review';
   if(bucket==='review')warning='Separate hold without a verified case match.';
  }else if(conflict){
   bucket='review';warning='A later payment record reports release. Refresh Seller Hub to confirm.';
  }else if(groups.size>1){
   bucket='review';warning='Multiple active issue types. This credit is counted once.';
  }else if(open.length){
   bucket=laneKey[open[0].source_lane]||'review';
   if(!reasons.includes(bucket))warning='An active case is linked to this order. The saved payment description differs or gives no reason.';
  }else if(issues.length){
   bucket='review';warning='Check the escalated or unconfirmed case before assuming release.';
  }else if(reasons.includes('return'))bucket='return';
  else if(reasons.includes('dispute'))bucket='dispute';
  else if(reasons.includes('request'))bucket='case';
  else if(!r.oid||!idx?.fresh||[...(info?.memos||[]),...(info?.codes||[])].some(v=>/refund|cancel|return|claim|chargeback|dispute|compliance|restrict|suspend/i.test(v))){
   bucket='review';warning='A current issue check or payment review is needed.';
  }else bucket='routine';
  return {...r,bucket,issues,warning,oid:r.oid||(!sale&&direct?.order_number)||''};
 }
 function valid(snap){
  const seen=new Set();
  if(!snap?.verified_at||!Array.isArray(snap.entries)||!Number.isSafeInteger(snap.ledger_cents))return false;
  let sum=0;
  for(const r of snap.entries){
   const key=(r.kind==='sale'?'sale:':'reserve:')+r.ref;
   if(!r.ref||seen.has(key)||!Number.isSafeInteger(r.cents)||r.cents<0)return false;
   seen.add(key);sum+=r.cents;
  }
  return sum===snap.ledger_cents;
 }
 root.EbayDashboardCases={load,index,state,labels,classify,valid};
})(typeof window==='undefined'?globalThis:window);
