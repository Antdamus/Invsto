(()=>{
 'use strict';
 function request(type,args={},timeout=230000){
  return new Promise((resolve,reject)=>{
   const id=crypto.randomUUID(),listener=e=>{
    if(e.origin!==location.origin||e.source!==window||e.data?.channel!=='invstoReportResult'||e.data.id!==id)return;
    clearTimeout(timer);window.removeEventListener('message',listener);
    if(e.data.reply?.ok)resolve(e.data.reply);else reject(Error(e.data.reply?.message||'Browser check did not finish.'));
   };
   const timer=setTimeout(()=>{window.removeEventListener('message',listener);reject(Error('Seller Hub timed out.'));},timeout);
   window.addEventListener('message',listener);window.postMessage({channel:'invstoReportRequest',type,id,...args},location.origin);
  });
 }
 // Verify a new reader on this browser even if another browser recently saved
 // a list. Store only a reader revision and an attempt time, never account data.
 const readerCheckKey='invsto-ogjewelers-holds-offset30-v1';
 function firstReaderCheckDue(){
  try{const previous=JSON.parse(localStorage.getItem(readerCheckKey)||'{}');
   return !previous.verified&&(!previous.at||Date.now()-previous.at>=3600000);
  }catch{return false;}
 }
 function markReaderCheck(verified){
  try{localStorage.setItem(readerCheckKey,JSON.stringify({verified,at:Date.now()}));}catch{}
 }
 async function waitForReader(flag){
   // Edge can inject its document-idle bridge just after the window load event.
   if(document.documentElement&&!document.documentElement.dataset[flag]){
    await new Promise(resolve=>{
     const finish=()=>{observer.disconnect();clearTimeout(timer);resolve();};
     const observer=new MutationObserver(()=>{if(document.documentElement.dataset[flag])finish();});
     const timer=setTimeout(finish,3500);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-invsto-performance-worker','data-invsto-report-worker']});
    });
   }
 }
 async function verifyHolds(db,onRetry){
  markReaderCheck(false);
  const started=Date.now();
  let packet;
  for(let attempt=1;;attempt++){
   try{packet=(await request('OG_READ_ACCOUNT_HOLDS',{},330000)).packet;break;}
   catch(e){
    // A release can shift every following page. Start again from page one, never merge passes.
    const changing=/Seller Hub changed during the check/i.test(e.message);
    const limit=changing&&onRetry?4:2;
    if(attempt>=limit||Date.now()-started>(limit===4?200000:100000)||
       (!changing&&!/Waiting for (the )?Seller Hub|Could not read the Seller Hub On hold list/i.test(e.message)))throw e;
    if(onRetry){
     onRetry(changing?'The hold balance changed. Rechecking the complete list…':'Waiting for Seller Hub. Trying again…');
     await new Promise(resolve=>setTimeout(resolve,4000));
    }
   }
  }
  const saved=await db.rpc('refresh_ebay_hold_ledger',{_at:packet.at,_total:packet.total,_count:packet.count,_rows:packet.rows});
  if(saved.error)throw Error('Held list did not reconcile. Please try again.');
  markReaderCheck(true);
  return packet;
 }
 async function checkHoldsOnly(id){
  const status=document.querySelector('#status');
  document.querySelector('h1').textContent='Checking eBay holds';
  const report=window.opener;
  if(!report||report.closed||!id){status.textContent='Start the check from the shipment and funds report.';return;}
  try{
   if(report.location.origin!==location.origin||!report.location.pathname.endsWith('/shipment-funds-report.html'))return;
  }catch{return;}
  status.textContent='Keep this tab open while we check every page in Seller Hub. It will close automatically when the check finishes.';
  const result={channel:'invstoShipmentHolds',id};
  try{
   const db=window.supabaseClient;
   if(!db||!(await db.auth.getSession()).data?.session)throw Error('Sign in to Invsto in Edge and try again.');
   await waitForReader('invstoReportWorker');
   if(!document.documentElement.dataset.invstoReportWorker)throw Error('Use Edge with OG eBay Order Link enabled and sign in to Seller Hub.');
   const packet=await verifyHolds(db,message=>{
    status.textContent=message+' Keep this tab open.';
    if(!report.closed)report.postMessage({...result,progress:message},location.origin);
   });
   result.at=packet.at;
   status.textContent='Verified. Returning to the report…';
  }catch(e){status.textContent=result.error=e.message||'Could not check Seller Hub.';}
  // Only send a receipt. The report must read the saved ledger with its own permissions.
  if(!report.closed)report.postMessage(result,location.origin);
 }
 async function updatePerformance(db,started,manual=false){
   await waitForReader('invstoPerformanceWorker');
   if(document.documentElement?.dataset?.invstoPerformanceWorker&&Date.now()-started<5*60000){
    let completed=0,failures=0,consecutiveFailures=0;
    // Keep catching up during this run. Two independent pages at a time keep
    // the workstation usable, with enough time left to finish a slow page.
    do{
     const batch=await db.rpc(manual?'claim_requested_ebay_performance_checks':'claim_ebay_health_jobs');
     if(batch.error)throw Error('Could not check the performance report schedule.');
     const pending=[...(batch.data||[])];if(!pending.length)break;
     const check=async()=>{
      while(pending.length&&Date.now()-started<6*60000&&consecutiveFailures<4){
       const job=pending.shift();let rows=[],error=null;
       try{const result=await request('OG_PERFORMANCE_READ',{job:{kind:job.kind,id:job.id}},185000);
        if(!Array.isArray(result.rows))throw Error('Incomplete Seller Hub page set.');rows=result.rows;
       }catch(e){error=e.message;}
       const saved=await db.rpc('finish_ebay_health_job',{_ticket:job.ticket,_rows:rows,_count:rows.length,_error:error});
       if(saved.error){
        error=error||('Could not reconcile: '+(saved.error.message||'the source did not match the saved evidence.'));
        const recorded=await db.rpc('finish_ebay_health_job',{_ticket:job.ticket,_rows:[],_count:0,_error:error});
        if(recorded.error)throw Error('Could not save the check result. The remaining checks will retry.');
       }
       if(error){failures++;consecutiveFailures++;}else{completed++;consecutiveFailures=0;}
       document.querySelector('#status').textContent=completed+' source checks verified'+(failures?' · '+failures+' need a retry':'')+'. Checking the remaining scheduled sources…';
      }
     };
     try{const results=await Promise.allSettled([check(),check()]);const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;}
     finally{if(pending.length){const released=await db.rpc('release_ebay_health_jobs',{_tickets:pending.map(j=>j.ticket)});if(released.error)throw Error('The remaining reservations will expire and retry.');}}
     if(manual||consecutiveFailures>=4)break;
    }while(Date.now()-started<6*60000);
    document.querySelector('#status').textContent=completed+' source checks verified'+(failures?' · '+failures+' need a retry':'')+'. Any remaining scheduled checks will continue automatically.';
    return {continue:!manual&&Date.now()-started>=6*60000&&completed>0&&consecutiveFailures<4};
   }else if(manual||new URL(location.href).searchParams.has('performance'))throw Error('Enable OG eBay Order Link v1.0.32 or later on the Edge workstation, then retry this check.');
 }
 async function run(){
  if(!new URL(location.href).searchParams.has('job')||window.top!==window)return;
  const params=new URL(location.href).searchParams;
  if(params.has('holds'))return checkHoldsOnly(params.get('holds'));
  const started=Date.now();
  const manual=new URL(location.href).searchParams.get('performance')==='manual';
  let pause=false,performanceCheck;
  try{
   const db=window.supabaseClient;if(!db||!(await db.auth.getSession()).data?.session){pause=!manual;document.querySelector('#status').textContent='Sign in to Invsto on the Edge workstation, then retry the Seller Hub check.';return;}
   if(manual){document.querySelector('#status').textContent='Checking the overdue sources in Seller Hub. You can return to the dashboard; the result will appear on the action card.';await updatePerformance(db,started,true);return;}
   performanceCheck=updatePerformance(db,started).catch(e=>{document.querySelector('#status').textContent=e.message;});
   if(new URL(location.href).searchParams.has('performance'))return;
   const job=await db.rpc('claim_ebay_browser_reports');if(job.error){pause=true;return;}if(!job.data)return;
   const work=job.data,notes=[];let observations=[],statementNote=null;
   if(work.ledger||firstReaderCheckDue()){
    try{const p=await verifyHolds(db);
     notes.push(p.count+(p.count===1?' hold entry verified.':' hold entries verified.'));
    }catch(e){notes.push(e.message);}
   }
   if(work.orders.length||work.statement||work.claim_month){
    try{
     const result=await request('OG_REPORT_BATCH',{orders:work.orders,statement:work.statement,claimMonth:work.claim_month,mayRequest:work.may_request});
     observations=result.observations;notes.push(observations.length+' order pages checked.');notes.push(...result.errors);
     if(result.claim&&work.claim_month){
      let note=result.claim.note;
      if(Array.isArray(result.claim.entries)){
       const r=await db.rpc('save_ebay_claim_export',{_month:work.claim_month,_entries:result.claim.entries});
       note=r.error?'Claim entries did not match the statement; prior verified details kept.':result.claim.entries.length+' claim entries verified against the monthly statement.';
      }
      await db.rpc('report_ebay_claim_check',{_ticket:work.ticket,_month:work.claim_month,_note:note,_requested:!!result.claim.requested});
     }
     if(result.statement){
      const saved=await db.rpc('refresh_ebay_verified_statement',result.statement);
      statementNote=saved.error?'Could not verify the official statement; previous figures kept.':saved.data;
     }else if(work.statement)statementNote='Published statement unavailable; will check again.';
    }catch(e){notes.push(e.message);}
   }
   const saved=await db.rpc('finish_ebay_browser_reports',{_ticket:work.ticket,_observations:observations,_note:notes.join(' '),_statement_note:statementNote});
   if(saved.error)throw Error('The refresh expired; last verified records are preserved.');

  }catch(e){document.querySelector('#status').textContent=manual?e.message:'The next check will retry. Previously verified records are preserved.';}
  finally{
   const more=await performanceCheck;
   if(more?.continue&&!pause){
    // Start a fresh bounded run without waiting for the half-hour alarm.
    // A new job timestamp also lets the extension recognize this live helper.
    const next=new URL(location.href);next.searchParams.set('job',Date.now());location.replace(next.href);return;
   }
   window.postMessage({channel:'invstoReportRequest',id:crypto.randomUUID(),type:'OG_REPORT_FINISH',pause},location.origin);
   if(manual&&document.documentElement?.dataset?.invstoPerformanceWorker)window.close();
  }
 }
 window.addEventListener('load',run,{once:true});
})();
