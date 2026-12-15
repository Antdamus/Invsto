(() => {
 'use strict';
 const kinds={sale:'Original sale credits',return:'Return holds',dispute:'Payment disputes',retro:'Sale funds held again',other:'Other eBay holds'};
 const usd=n=>(n/100).toLocaleString('en-US',{style:'currency',currency:'USD'}),sum=a=>a.reduce((n,r)=>n+r.cents,0);
 const date=d=>d?new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):'Purchase date unknown';
 const monthLabel=m=>m==='unknown'?'Purchase month unknown':new Date(m+'-01T12:00Z').toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
 const stamp=s=>new Date(s).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
 const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const url='https://www.ebay.com/mes/transactionlist?sh=true&filter=transactionStatus:%7BFUNDS_ON_HOLD%7D&pillFilterId=FUNDS_ON_HOLD_FILTER';
 const link=(href,label)=>'<a target="_blank" rel="noopener" href="'+h(href)+'">'+h(label)+' ↗</a>';
 const month=r=>r.date?.slice(0,7)||'unknown';
 const purchaseDay=r=>r.date||'unknown';
 const dayLabel=d=>d==='unknown'?'Purchase date unknown':new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
 function creditReason(r){
  const m=r.holdInfo;
  if(m?.releaseObserved&&Date.parse(m.financeChecked)>Date.parse(m.snapshot))return 'updated';
  return [...new Set(m?.categories?.length?m.categories:['unknown'])].sort().join('+');
 }
 const reasonLabel=k=>k==='updated'?'Newer payment record reports released':k.split('+').map(v=>window.OGEbayHoldDetails?.labels[v]||'Reason not provided').join(' + ');
 function creditGroups(rows){
  const groups=new Map();for(const r of rows){const key=creditReason(r);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  return [...groups].sort((a,b)=>sum(b[1])-sum(a[1])||a[0].localeCompare(b[0]));
 }
 const creditCount=rows=>rows.length+' '+(rows.length===1?'credit':'credits');
 function creditSummary(el){
  const s=el.wh,box=el.querySelector('.wh-credit-summary');box.hidden=!s.verified;if(box.hidden)return;
  const credits=s.entries.filter(r=>r.kind==='sale'),months=[...new Set(credits.map(month))].sort().reverse(),sel=box.querySelector('.wh-credit-month');
  // Retain a selected month even if its last credit has just been released.
  if(s.creditMonth&&!months.includes(s.creditMonth))months.push(s.creditMonth);
  sel.innerHTML=option('','All purchase months')+months.map(m=>option(m,monthLabel(m))).join('');sel.value=s.creditMonth||'';
  const rows=credits.filter(r=>!s.creditMonth||month(r)===s.creditMonth),groups=new Map();
  for(const r of rows){const key=purchaseDay(r);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  const dates=[...groups.keys()].sort((a,b)=>a==='unknown'?1:b==='unknown'?-1:b.localeCompare(a)),pages=Math.max(1,Math.ceil(dates.length/10));
  s.creditPage=Math.min(s.creditPage||0,pages-1);
  const button=(day,reason,label)=>'<button type="button" data-wh-credit-day="'+h(day)+'" data-wh-credit-reason="'+h(reason)+'" aria-label="'+h('Inspect '+(day?dayLabel(day):'all selected dates')+(reason?' · '+reasonLabel(reason):''))+'">'+label+'</button>';
  const reasons=(items,day)=>creditGroups(items).map(([key,list])=>button(day,key,'<span>'+h(reasonLabel(key))+'</span><b>'+creditCount(list)+' · '+usd(sum(list))+'</b>')).join('');
  box.querySelector('.wh-credit-total').textContent=creditCount(rows)+' · '+usd(sum(rows))+' · '+dates.length+' purchase '+(dates.length===1?'date':'dates');
  box.querySelector('.wh-credit-reasons').innerHTML=reasons(rows,'');
  box.querySelector('.wh-credit-body').innerHTML=dates.slice(s.creditPage*10,s.creditPage*10+10).map(d=>{
   const items=groups.get(d);return '<tr><th scope="row">'+button(d,'',h(dayLabel(d)))+'</th><td data-label="Credits">'+items.length+'</td><td data-label="Amount on hold">'+usd(sum(items))+'</td><td data-label="Hold reasons"><div class="wh-credit-breakdown">'+reasons(items,d)+'</div></td></tr>';
  }).join('');
  box.querySelector('.wh-credit-table').hidden=!rows.length;box.querySelector('.wh-credit-empty').hidden=!!rows.length;
  box.querySelector('.wh-credit-foot').innerHTML='<tr><th scope="row">All selected dates</th><td data-label="Credits">'+rows.length+'</td><td data-label="Amount on hold">'+usd(sum(rows))+'</td><td data-label="Coverage">'+dates.length+' purchase '+(dates.length===1?'date':'dates')+' · includes every page</td></tr>';
  box.querySelector('.wh-credit-nav').hidden=pages===1;
  box.querySelector('.wh-credit-position').textContent='Dates '+(s.creditPage*10+1)+'–'+Math.min((s.creditPage+1)*10,dates.length)+' of '+dates.length;
  box.querySelector('.wh-credit-prev').disabled=!s.creditPage;box.querySelector('.wh-credit-next').disabled=s.creditPage>=pages-1;
  box.querySelector('.wh-credit-checked').textContent='Held amounts verified '+stamp(s.verified)+'. This summary updates with the report. Dates are purchase dates in Eastern time.';
  box.querySelector('.wh-credit-release-note').hidden=!rows.some(r=>creditReason(r)==='updated');
 }
 function holdInfo(r,checked){
  const api=window.OGEbayHoldDetails;if(!api)return null;
  if(r.kind==='sale')return {...api.model(r.oid,r.hold_detail||{},true),snapshot:checked};
  const category=r.kind==='return'?'return':r.kind==='dispute'?'dispute':'unknown';
  return {id:'',memos:category==='return'?['eBay reserved these funds for return '+r.ref+'.']:category==='dispute'?['eBay reserved these funds for payment dispute '+r.ref+'.']:[],
   categories:[category],codes:[],estimates:[],actions:[],checked,source:'Seller Hub hold record'};
 }
 function proof(r){
  if(r.kind==='sale')return r.oid?'https://www.ebay.com/sh/ord/details?orderid='+encodeURIComponent(r.oid):url;
  const u=new URL('https://www.ebay.com/mes/transactiondetails');u.searchParams.set('sh','true');u.searchParams.set('type','RESERVE');
  u.searchParams.set('uuid',r.kind==='other'?r.ref:(r.kind==='retro'?'RETRO_FUNDS_DISPLAY__RETRO_DISPLAY-':'DISPUTE_DISPLAY__DISPUTE_DISPLAY-')+r.ref);
  if(r.kind==='retro'&&r.oid){u.searchParams.set('relatedTransactionId',r.oid);u.searchParams.set('relatedTransactionType','ORDER');}return u.href;
 }
 function week(d){if(!d)return 'unknown';const v=new Date(d+'T12:00Z');v.setUTCDate(v.getUTCDate()-(v.getUTCDay()+6)%7);return v.toISOString().slice(0,10);}
 const review=()=>window.WeeklyReturnHoldReview;
 const option=(k,n)=>'<option value="'+h(k)+'">'+h(n)+'</option>';
 let inFlight=null,nextAttempt=0;
 async function verify(client){
  const id=crypto.randomUUID();let listener,timer;
  try{
   const packet=await new Promise((resolve,reject)=>{
    listener=e=>{if(e.source!==window||e.origin!==location.origin||e.data?.type!=='INVSTO_HOLD_RESULT'||e.data.id!==id)return;
     e.data.ok?resolve(e.data.packet):reject(Error(e.data.message||'Seller Hub check did not finish.'));};
    window.addEventListener('message',listener);timer=setTimeout(()=>reject(Error('Seller Hub took too long to respond.')),330000);
    window.postMessage({type:'INVSTO_HOLD_REFRESH',id},location.origin);
   });
   const {error}=await client.rpc('refresh_ebay_hold_ledger',{_at:packet.at,_total:packet.total,_count:packet.count,_rows:packet.rows});
   if(error)throw Error('The entries did not pass the account checks or your admin session expired.');
   return 'Verified: all '+packet.count+' entries matched Seller Hub.';
  }finally{clearTimeout(timer);window.removeEventListener('message',listener);}
 }
 function refreshNow(client){
  if(!document.documentElement.hasAttribute('data-invsto-hold-reader'))throw Error('Open this dashboard on the signed-in Edge workstation with OG eBay Order Link enabled.');
  nextAttempt=Date.now()+3600000;
  return inFlight??=verify(client).finally(()=>{inFlight=null;});
 }
 async function refresh(el,s,automatic=false){
  if(!s||automatic&&!document.documentElement.hasAttribute('data-invsto-hold-reader'))return;
  const msg=el.querySelector('.wh-msg'),button=el.querySelector('.wh-sync');button.disabled=true;msg.textContent='Checking all pages of Seller Hub’s On hold list…';
  try{msg.textContent=await refreshNow(s.client);await s.load();}
  catch(e){msg.textContent=(e.message||'Could not check Seller Hub.')+' The previous verified breakdown is preserved.';}
  finally{button.disabled=false;}
 }
 const cases=window.EbayDashboardCases;
 const buckets=cases?.labels||{};
 const issueKeys=['return','dispute','case'];
 const records=n=>n+(n===1?' entry':' entries');
 function accountEntry(raw,snap,idx){
  const base={...raw,holdInfo:holdInfo(raw,snap.verified_at)};
  if(raw.release_observed&&base.holdInfo){
   base.holdInfo.releaseObserved=true;base.holdInfo.financeChecked=raw.finance_checked;
  }
  if(!cases)return base;
  const r=cases.classify(base,idx,snap.verified_at);
  if(!raw.hold_detail&&raw.kind==='sale'&&issueKeys.includes(r.bucket))r.warning='';
  // Keep the original eBay memo as evidence. Do not let an older estimate
  // put an order with a new return back into delivery or release filters.
  if(r.holdInfo&&r.kind==='sale'&&r.issues.length&&issueKeys.includes(r.bucket)){
   const key=r.bucket==='case'?'request':r.bucket;
   r.sourceInfo=r.holdInfo;
   r.holdInfo={...r.holdInfo,categories:[key],estimates:[],memos:[]};
  }
  return r;
 }
 function inGroup(r,key){
  return !key||(key==='issues'?issueKeys.includes(r.bucket):key===r.bucket);
 }
 function caseLink(c){
  const name=({payment_dispute:'Dispute',return:'Return',case:'Case',inquiry:'Request'})[c.source_lane]||'Case';
  return link('ebay-returns.html?caseId='+encodeURIComponent(c.id),name+' '+(c.ebay_return_id||''));
 }
 function caseEvidence(r){
  if(!r.bucket)return '';
  return '<section class="wh-case-note"><b>'+h(buckets[r.bucket])+'</b>'+
   r.issues.map(c=>'<p>'+caseLink(c)+' · '+h((c.ebay_status||c.status||'Unknown').replaceAll('_',' '))+
    (c.buyer_username?' · @'+h(c.buyer_username):'')+'</p>').join('')+
   (r.warning?'<p class="wh-attention">'+h(r.warning)+'</p>':'')+'</section>';
 }
 function evidence(r){
  const proof=window.OGEbayHoldDetails?.render(r.sourceInfo||r.holdInfo)||'';
  return caseEvidence(r)+(r.warning&&proof?'<details class="wh-payment-note"><summary>Saved eBay payment description</summary>'+proof+'</details>':proof);
 }
 function drawGroups(el,entries,idx,has){
  const box=el.querySelector('.wh-groups');
  if(!cases||!has){box.replaceChildren();return;}
  const expanded=box.querySelector('details')?.open;
  const issues=entries.filter(r=>inGroup(r,'issues'));
  const differing=issues.filter(r=>r.warning&&!el.wh.basic);
  const info=idx?.fresh?'Case checks through '+stamp(idx.checked)+'.':
   'Case checks are incomplete or overdue. Unverified sale credits are listed under Needs review.';
  const cards=Object.entries(buckets).map(([key,label])=>{
   const rows=entries.filter(r=>r.bucket===key);
   if(!rows.length&&key==='review')return '';
   const sales=rows.filter(r=>r.kind==='sale'),reserves=rows.filter(r=>r.kind!=='sale');
   const detail=[sales.length?usd(sum(sales))+' in sale credits':'',reserves.length?usd(sum(reserves))+' in separate holds':''].filter(Boolean).join(' + ');
   return '<button type="button" data-wh-bucket="'+key+'"><span>'+h(label)+'</span><b>'+usd(sum(rows))+'</b><small>'+records(rows.length)+'</small>'+
     (key==='routine'?'<small>Release timing varies</small>':detail?'<small>'+detail+'</small>':'')+'</button>';
  }).join('');
  const disputes=idx?.active.filter(c=>c.source_lane==='payment_dispute')||[];
  let matched=0;
  const list=disputes.map(c=>{
   const rows=entries.filter(r=>r.issues.includes(c));
   if(rows.length)matched++;
   return '<li><div>'+caseLink(c)+'<small>'+h([c.order_number,c.buyer_username?'@'+c.buyer_username:''].filter(Boolean).join(' · '))+'</small></div>'+
    '<b>'+(rows.length?usd(sum(rows))+' linked':'No matching hold')+'</b></li>';
  });
  box.innerHTML='<h4>Funds on hold by issue</h4><p class="wh-case-time '+(idx?.fresh?'':'wh-attention')+'">'+h(info)+'</p>'+
   '<div class="wh-why wh-breakdown">'+cards+'</div>'+
   (el.wh.basic?'<p>Showing the verified hold list and linked cases. Item details and payment descriptions load separately with weekly sales.</p>':'')+
   '<button type="button" class="wh-issue-total" data-wh-bucket="issues">Linked to a return, payment dispute or case · '+records(issues.length)+' · <b>'+usd(sum(issues))+'</b> ↗</button>'+
   '<p>Each hold counts once. A linked case can affect release even if eBay still shows a delivery estimate.</p>'+
   (differing.length?'<p class="wh-attention">Different or missing payment descriptions on '+records(differing.length)+' linked to cases · '+usd(sum(differing))+'.</p>':'')+
   (idx?'<details class="wh-open-disputes" '+(expanded?'open':'')+'><summary>'+disputes.length+' '+(idx.fresh?('open payment dispute'+(disputes.length===1?'':'s')):'payment disputes in saved records')+' · '+matched+' with a matching hold</summary>'+
   '<p>Case amounts and held credits can differ. A missing match does not establish payment or closure. Linked credits are already included above.</p><ul>'+list.join('')+'</ul></details>':'');
 }
 function browse(el){
  const {entries}=el.wh,sel=key=>el.querySelector('.wh-'+key),mo=sel('month').value,kind=sel('kind').value,w=sel('week').value,find=sel('find').value.trim().toLowerCase();
  const filter=el.wh.creditFilter,banner=sel('credit-filter');banner.hidden=!filter;
  if(filter)banner.innerHTML='<span>Original sale credits · '+h(filter.day?dayLabel(filter.day):filter.month?monthLabel(filter.month):'All purchase dates')+(filter.reason?' · '+h(reasonLabel(filter.reason)):'')+'</span><button type="button" class="wh-credit-clear">Clear date / reason selection</button>';
  const bucket=sel('bucket').value;
  const scope=entries.filter(r=>inGroup(r,bucket)&&(!filter||r.kind==='sale'&&(!filter.month||month(r)===filter.month)&&(!filter.day||purchaseDay(r)===filter.day)&&(!filter.reason||creditReason(r)===filter.reason))&&(!mo||month(r)===mo)&&(!w||week(r.date)===w)&&(!kind||(kind==='reserves'?r.kind!=='sale':r.kind===kind))&&(!find||[r.oid,r.ref,...(r.issues||[]).flatMap(c=>[c.ebay_return_id,c.buyer_username]),r.item_context?.name,r.item_context?.user,r.item_context?.ship_name,...(r.item_context?.items||[]).flatMap(i=>[i.title,i.number])].some(x=>String(x??'').toLowerCase().includes(find))));
  const reason=sel('reason').value||'all';
  if(window.OGEbayHoldDetails){sel('reason').innerHTML=window.OGEbayHoldDetails.options(scope.map(r=>r.holdInfo),reason,'hold entries');sel('reason').value=reason;}
  const byReason=scope.filter(r=>!window.OGEbayHoldDetails||window.OGEbayHoldDetails.matches(r.holdInfo,reason));
  const releaseDate=sel('date').value||'all';
  if(window.OGEbayHoldDetails){sel('date').innerHTML=window.OGEbayHoldDetails.dateOptions(byReason.map(r=>r.holdInfo),releaseDate);sel('date').value=releaseDate;}
  const dated=byReason.filter(r=>!window.OGEbayHoldDetails||window.OGEbayHoldDetails.matchesDate(r.holdInfo,releaseDate));
  const rows=review()?.filter(el,dated,kind)??dated;
  const expandedNotes=new Set([...sel('list').querySelectorAll('.whr-notes details[open]')].map(d=>d.closest('[data-hold-key]').dataset.holdKey));
  window.WeeklyRefundReminders?.list(el);
  const pages=Math.max(1,Math.ceil(rows.length/25));el.wh.page=Math.min(pages-1,Math.max(0,el.wh.page));const page=el.wh.page;
  sel('list').innerHTML='<p><b>'+rows.length+(rows.length===1?' entry':' entries')+' · '+usd(sum(rows))+'</b></p>'+rows.slice(page*25,page*25+25).map(r=>'<article><div><b>'+h(kinds[r.kind])+'</b><strong>'+usd(r.cents)+'</strong></div><p>'+(r.oid?link('https://www.ebay.com/sh/ord/details?orderid='+encodeURIComponent(r.oid),'Order '+r.oid):'Order not yet matched')+' · '+(r.date?'Purchased '+date(r.date):'Purchase date unknown')+'</p>'+(review()?.identity(r)||'')+'<small>'+(r.kind==='sale'?'Sale posted ':'Hold placed ')+date(r.placed)+(r.kind==='sale'?'':' · '+link(proof(r),'eBay hold '+r.ref))+'</small>'+evidence(r)+(review()?.card(el,r)||'')+'</article>').join('');
  for(const d of sel('list').querySelectorAll('.whr-notes details'))d.open=expandedNotes.has(d.closest('[data-hold-key]').dataset.holdKey);
  sel('nav').hidden=pages===1;sel('position').textContent='Page '+(page+1)+' of '+pages;sel('prev').disabled=!page;sel('next').disabled=page>=pages-1;
 }
 function update(el,data,client,load){
  if(!el)return;
  const snap=data?.ebay_account_holds;
  if(!snap){el.hidden=true;el.wh=null;el.replaceChildren();return;}
  if(cases&&snap.verified_at&&!cases.valid(snap)){
   el.hidden=false;el.wh=null;
   el.innerHTML='<p class="wh-attention" role="alert">The itemized balance did not reconcile. Refresh hold details before using these totals.</p><button type="button" class="wh-sync">Refresh hold details from eBay</button><p class="wh-msg" role="status"></p>';
   el.onclick=e=>{if(e.target.closest('.wh-sync'))refresh(el,{client,load});};return;
  }
  const selected=data.month.slice(0,7),fresh=!el.wh,entries=(Array.isArray(snap.entries)?snap.entries:[]).map(r=>accountEntry(r,snap,data.caseIndex));
  if(fresh){
   el.innerHTML='<header><small>EBAY PAYMENTS · ALL PURCHASE MONTHS</small><h3>Account-wide funds on hold</h3></header><div class="wh-account"></div><div class="wh-groups"></div><details class="wh-origin"><summary>View the same balance by eBay transaction type</summary><div class="wh-source"></div><div class="wh-why wh-types"></div></details>'+
   '<section class="wh-credit-summary" aria-label="Original sale credits by purchase date" hidden><div class="wh-credit-heading"><div><h4>Original sale credits by purchase date</h4><p class="wh-credit-total"></p></div><label>Purchase month<select class="wh-credit-month"></select></label></div><p class="wh-credit-checked"></p><p>Select a date or reason to inspect its credits. Each credit is counted once; multiple reasons stay together.</p><div class="wh-credit-reasons" aria-label="Totals by hold reason"></div><p class="wh-credit-release-note wh-attention" hidden>Some newer payment records report released funds. These remain in the verified held total until the Seller Hub list is refreshed.</p><table class="wh-credit-table"><caption>Held sale credits by purchase date and reason</caption><thead><tr><th scope="col">Purchase date · Eastern</th><th scope="col">Credits</th><th scope="col">Amount on hold</th><th scope="col">Hold reasons · count and amount</th></tr></thead><tbody class="wh-credit-body"></tbody><tfoot class="wh-credit-foot"></tfoot></table><p class="wh-credit-empty" hidden>No original sale credits on hold for these purchase dates.</p><div class="wh-credit-nav"><button type="button" class="wh-credit-prev">Previous dates</button><span class="wh-credit-position"></span><button type="button" class="wh-credit-next">Next dates</button></div></section><div class="wh-cohorts"></div>'+
   '<details class="wh-browser"><summary>Inspect held orders and eBay evidence</summary><div class="ws-controls"><label>Purchase month<select class="wh-month"></select></label><label>Week of purchase<select class="wh-week"></select></label><label>Issue category<select class="wh-bucket">'+option('','All categories')+option('issues','All linked issues')+Object.entries(buckets).map(([k,v])=>option(k,v)).join('')+'</select></label><label>Transaction type<select class="wh-kind">'+option('','All hold types')+option('reserves','All separate holds')+Object.entries(kinds).map(([k,v])=>option(k,v)).join('')+'</select></label><label>Hold reason<select class="wh-reason"><option value="all">All hold entries</option></select></label><label>Estimated release date<select class="wh-date"><option value="all">All estimated dates</option></select></label><label>Find an entry<input class="wh-find" type="search" placeholder="Order, case, buyer or item"></label></div>'+(review()?.controls||'')+'<div class="whr-reminder-list"></div><div class="wh-list"></div><div class="wh-nav"><button class="wh-prev" type="button">Previous</button> <span class="wh-position"></span> <button class="wh-next" type="button">Next</button></div></details>'+
   '<footer><button type="button" class="wh-sync">Refresh hold details from eBay</button> '+link(url,'View live holds in Seller Hub')+'<p class="wh-msg" role="status"></p></footer>'+(review()?.dialogHTML||'');
   el.querySelector('.wh-list').insertAdjacentHTML('beforebegin','<div class="wh-credit-filter" role="status" hidden></div>');
   el.wh={page:0};el.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(review()?.click(el,b,browse))return;
    if(b.matches('.wh-sync')){refresh(el,el.wh);return;}
    if(b.matches('.wh-credit-prev,.wh-credit-next')){el.wh.creditPage+=b.matches('.wh-credit-next')?1:-1;creditSummary(el);return;}
    if(b.hasAttribute('data-wh-credit-day')){
     el.wh.creditFilter={day:b.dataset.whCreditDay,reason:b.dataset.whCreditReason,month:el.wh.creditMonth||''};el.wh.page=0;
     for(const [key,value] of [['bucket',''],['kind','sale'],['month',el.wh.creditMonth||''],['week',''],['reason','all'],['date','all'],['find','']])el.querySelector('.wh-'+key).value=value;
     el.querySelector('.wh-browser').open=true;browse(el);el.querySelector('.wh-credit-filter').scrollIntoView({block:'nearest'});return;
    }
    if(b.matches('.wh-credit-clear')){el.wh.creditFilter=null;el.wh.page=0;browse(el);return;}
    if(b.hasAttribute('data-wh-bucket')||b.hasAttribute('data-wh-kind')||b.hasAttribute('data-wh-month')){
     el.querySelector('.wh-bucket').value=b.dataset.whBucket||'';
     el.wh.creditFilter=null;
     el.querySelector('.wh-kind').value=b.dataset.whKind||'';el.querySelector('.wh-month').value=b.dataset.whMonth||'';
     el.querySelector('.wh-week').value='';el.querySelector('.wh-reason').value='all';el.querySelector('.wh-date').value='all';el.querySelector('.wh-find').value='';el.querySelector('.wh-browser').open=true;el.wh.page=0;
    }else if(b.matches('.wh-prev,.wh-next'))el.wh.page+=b.matches('.wh-next')?1:-1;else return;
    browse(el);
    if(!b.matches('.wh-prev,.wh-next'))el.querySelector('.wh-browser').scrollIntoView({block:'start'});
   };el.onchange=e=>{if(e.target.matches('.wh-credit-month')){el.wh.creditMonth=e.target.value;el.wh.creditPage=0;creditSummary(el);return;}if(e.target.matches('.ws-controls select')){el.wh.page=0;el.wh.creditFilter=null;if(e.target.matches('.wh-month'))el.querySelector('.wh-week').value='';if(e.target.matches('.wh-reason'))el.querySelector('.wh-date').value='all';browse(el);}};el.oninput=e=>{if(e.target.matches('.wh-find')){el.wh.page=0;browse(el);}};
  }
  el.hidden=false;Object.assign(el.wh,{entries,client,load,basic:!!data.basic,verified:Array.isArray(snap.entries)?snap.verified_at:null,reviews:data.ebay_hold_work,reminders:data.ebay_hold_reminders});
  if(data.basic)el.querySelector('.wh-credit-summary').hidden=true;
  else creditSummary(el);
  const has=!!snap.verified_at&&Array.isArray(snap.entries),apiNew=snap.api_at&&(!has||Date.parse(snap.api_at)>Date.parse(snap.verified_at)),control=apiNew?snap.api_cents:snap.ledger_cents;
  const gap=has&&control!=null?control-snap.ledger_cents:null,stale=has&&Date.now()-Date.parse(snap.verified_at)>6*3600000;
  const headline=has?snap.ledger_cents:control;
  el.querySelector('.wh-account').innerHTML='<strong>'+(headline==null?'Not yet verified':usd(headline))+'</strong><p>Account-wide funds on hold'+(headline!=null?' · '+(has?'Seller Hub':'eBay Finances')+' · '+stamp(has?snap.verified_at:snap.api_at):'')+'</p>'+
   (has?'<p class="'+(gap||stale?'wh-attention':'wh-reconciled')+'">'+(gap?('eBay Finances reported '+usd(control)+' at '+stamp(snap.api_at)+', '+usd(Math.abs(gap))+' '+(gap>0?'higher':'lower')+' than the itemized Seller Hub list. Refresh hold details before assigning this difference to any order.'):('All '+entries.length+' entries add up to '+usd(snap.ledger_cents)+' in the verified list.'))+' Breakdown checked '+stamp(snap.verified_at)+'.'+(stale?' This breakdown is more than six hours old.':'')+'</p>':'<p>Order-level evidence has not been collected yet.</p>')+(snap.api_error?'<small>'+h(snap.api_error)+'</small>':'');
  const separate=entries.filter(r=>r.kind!=='sale');
  const origin=el.querySelector('.wh-origin');
  origin.hidden=!has;
  if(fresh)origin.open=!cases;
  drawGroups(el,entries,data.caseIndex,has);
  el.querySelector('.wh-source').innerHTML=has?'<p>Original sale credits can have open cases. This transaction view includes '+records(separate.length)+' in separate holds totaling '+usd(sum(separate))+'.</p>':'';
  el.querySelector('.wh-types').innerHTML=has?Object.entries(kinds).filter(([k])=>k!=='other'||entries.some(r=>r.kind===k)).map(([k,v])=>{const a=entries.filter(r=>r.kind===k);return '<button type="button" data-wh-kind="'+k+'"><span>'+v+'</span><b>'+usd(sum(a))+'</b><small>'+a.length+' '+(a.length===1?'entry':'entries')+'</small></button>';}).join(''):'';
  const months=[...new Set(entries.map(month))].sort().reverse(),thisMonth=entries.filter(r=>month(r)===selected),sales=thisMonth.filter(r=>r.kind==='sale');
  el.querySelector('.wh-cohorts').innerHTML=has?'<p><b>'+monthLabel(selected)+' purchases: '+usd(sum(thisMonth))+'</b> ('+usd(sum(sales))+' in original sale credits and '+usd(sum(thisMonth)-sum(sales))+' in separate holds). '+usd(sum(entries.filter(r=>month(r)!=='unknown'&&month(r)<selected)))+' belongs to earlier purchases.'+(entries.some(r=>month(r)!=='unknown'&&month(r)>selected)?' Later purchases: '+usd(sum(entries.filter(r=>month(r)!=='unknown'&&month(r)>selected)))+'.':'')+(months.includes('unknown')?' Purchase date unknown: '+usd(sum(entries.filter(r=>month(r)==='unknown')))+'.':'')+'</p><div>'+months.map(m=>'<button type="button" data-wh-month="'+h(m)+'">'+monthLabel(m)+' · '+usd(sum(entries.filter(r=>month(r)===m)))+'</button>').join('')+'</div><small>Holds restrict funds temporarily. They are not an additional deduction from weekly sales.</small>':'';
  for(const [key,values,first,name] of [['month',months,'All months',monthLabel],['week',[...new Set(entries.map(r=>week(r.date)))].sort().reverse(),'All weeks',d=>d==='unknown'?'Purchase week unknown':'Week of '+date(d)]]){
   const sel=el.querySelector('.wh-'+key),old=sel.value;sel.innerHTML=option('',first)+values.map(v=>option(v,name(v))).join('');sel.value=values.includes(old)?old:'';
  }
  const requested=new URLSearchParams(location.search).get('holds');
  if(fresh&&location.hash==='#ws-ebay-holds')el.scrollIntoView({block:'start'});
  if(fresh&&Object.hasOwn(kinds,requested)){
   el.querySelector('.wh-kind').value=requested;el.querySelector('.wh-browser').open=true;el.querySelector('.wh-browser').scrollIntoView({block:'start'});
  }
  browse(el);
  if((!has||stale||gap)&&Date.now()>nextAttempt&&!document.hidden)refresh(el,el.wh,true);
 }
 window.WeeklyEbayHolds={update,refreshNow};
})();
