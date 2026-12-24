import {orderKey,known,money,funds,totals,elapsed,selectPackages} from './shipment-watch-money.mjs?v=20261128-finance';
import {pickupNote,updateLabels,updateReason} from './shipment-tracking-status.mjs?v=20261224-pickup';
(() => {
  'use strict';
  const $=id=>document.getElementById(id),escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labels={review:'Historical label needs review',overdue:'No scan · overdue',stalled:'No movement · 1 business day',awaiting:'Awaiting first scan',unverified:'Not yet checked',unavailable:'No current carrier update',needs_carrier:'Confirm carrier',moving:'Carrier received',delivered:'Delivered',exception:'Carrier problem',stopped:'Monitoring stopped'};
  const market={ebay:'eBay',tiktok:'TikTok',whatnot:'Whatnot'};
  const date=value=>value?new Date(value).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' ET':'—';
  const deadlineLabel=p=>p.due_source==='ebay'?'eBay ship-by deadline':'Invsto fallback deadline';
  const deadlineNote=p=>p.due_source==='ebay'?'From eBay’s saved ship-by date. When orders share a package, the earliest deadline applies.':'No saved eBay ship-by date is available for this package. This deadline uses Invsto’s business-day rule.';
  const movementFacts=p=>p.accepted_at?`<div><dt>Latest carrier movement</dt><dd>${escape(p.last_movement_at?date(p.last_movement_at):'Checking carrier history')}</dd></div>${!p.delivered_at&&!p.marketplace_delivered&&!p.stopped_at&&p.movement_due_at?`<div><dt>Movement follow-up due</dt><dd>${escape(date(p.movement_due_at))}</dd></div>`:''}`:'';
  let db,settings={},packages=[],indexRows=[],orderRows=[],records=new Map(),financeReady=false,financeFailed=0,financeCache=null,offset=0,gapOffset=0,generation=0,pageGeneration=0,selected,refreshTimer;
  async function rpc(name,args){const {data,error}=await db.rpc(name,args);if(error)throw Error(error.message);return data;}
  function status(message,error=false){$('watch-status').textContent=message;$('watch-status').classList.toggle('error',error);}
  async function busy(button,fn,target='watch-status'){
    button.disabled=true;try{await fn();}catch(error){$(target).textContent=error.message||'Please try again.';}finally{button.disabled=false;}
  }
  function packageBadge(p){
    let label=labels[p.state]||p.state,style=p.state;
    if(p.state==='unavailable'||p.state==='unverified'){
      const key=updateReason(p);
      if(p.accepted_at)label='Carrier received · update pending';
      else if(key!=='unverified')label=updateLabels[key];
      if(!p.accepted_at&&key==='pending')style='pending';
    }
    return `<span class="badge ${escape(style)}">${escape(label)}</span>`;
  }
  function carrierUpdate(p){
    if(p.accepted_at)return 'Pickup confirmed. We need a fresh tracking update to check the latest movement.';
    const key=updateReason(p);
    if(key==='stale')return 'The last check was over 12 hours ago. Recheck tracking before judging pickup.';
    if(key!=='pending')return 'Open the package to check the tracking number and carrier details.';
    if(!settings.enabled)return pickupNote+' Live tracking is paused.';
    const next=Date.parse(p.next_check_at);
    return pickupNote+(next>Date.now()?' Next check around '+date(p.next_check_at)+'.':' INVSTO will check again automatically.');
  }
  const reason=p=>p.stopped_at?p.stop_reason:p.review_reason||(p.marketplace_delivered?'The marketplace has already confirmed delivery for this tracking record.':p.last_error)||(p.state==='unavailable'?carrierUpdate(p):null)||({stalled:'Carrier receipt is confirmed, but no new movement scan has been reported for one business day. Check with the carrier.',overdue:`The carrier still reports pre-transit after the ${p.due_source==='ebay'?'eBay ship-by':'Invsto fallback'} deadline.`,awaiting:'Label recorded. Waiting for the carrier’s first acceptance or movement scan.',unverified:settings.enabled?'Queued for the first carrier check.':'Connect and enable Shippo to verify carrier scans.',needs_carrier:'The barcode does not identify the carrier reliably. An administrator must confirm it.',moving:'The carrier has reported possession or movement. A new movement scan resets the one-business-day follow-up timer.',delivered:'The carrier has reported delivery.',exception:p.status_details||'Review the carrier’s shipment update.'}[p.state]||'Waiting for the next carrier update.');
  function buyers(items){
    const unique=new Map((items||[]).filter(i=>i.buyer?.trim()).map(i=>[i.platform+':'+i.buyer.trim(),i]));
    return `<div class="buyer-tools">${[...unique.values()].map(i=>`<div><button class="copy-buyer" data-copy-buyer="${escape(i.buyer.trim())}" aria-label="Copy username ${escape(i.buyer.trim())}" title="Copy username"><span>@${escape(i.buyer.trim().replace(/^@/,''))}</span><small>Copy</small></button><a href="${escape(i.platform==='ebay'?'ebay-buyer-report.html?buyer='+encodeURIComponent(i.buyer.trim())+'&scope=all':(i.platform==='tiktok'?'pending-tiktok-orders.html':'pending-whatnot-orders.html')+'?view=history&search='+encodeURIComponent(i.buyer.trim()))}" target="_blank" rel="noopener">${i.platform==='ebay'?'Full history report':'Buyer history & reports'} ↗</a></div>`).join('')||'<span class="muted">Username not recorded</span>'}</div>`;
  }
  let reviewKeys=new Set(), shownKeys=new Set(), reviewing=false;
  const keysFor=p=>[...new Set((p.items||[]).map(orderKey).filter(k=>shownKeys.has(k)))];
  function reviewNotice(p){
    const numbers=[...new Set((p.items||[]).filter(i=>reviewKeys.has(orderKey(i))).map(i=>i.order_number))];
    return numbers.length?`<p class="watch-review-note">Set aside for review · ${numbers.map(escape).join(', ')}<br>Check these orders before shipping.</p>`:'';
  }
  function setScope(data,filter){
    reviewing=filter==='order_review';
    reviewKeys=new Set(data.review_keys||[]);
    orderRows=(data.orders||[]).filter(o=>reviewKeys.has(orderKey(o))===reviewing);
    shownKeys=new Set(orderRows.map(orderKey));
    indexRows=(data.packages||[]).map(p=>({...p,orders:(p.orders||[]).filter(k=>shownKeys.has(k))}));
  }
  const amount=(t,type)=>{const n=t[type+'Known'];return n?money(t[type])+(n<t.orders?' · partial':''):(t.orders?'Needs verification':money(0));};
  function packageMoney(p,detail=false){
    if(!settings.can_finance)return '';
    if(!financeReady)return '<div class="package-money muted">Loading order values & funds…</div>';
    const keys=keysFor(p),t=totals(keys,records);
    if(!keys.length)return '';
    const statuses=[['held','on hold'],['released','released'],['processing','processing'],['mixed','mixed'],['unknown','unconfirmed']].filter(([k])=>t[k]).map(([k,label])=>`${t[k]} ${label}`).join(' · ');
    return `<section class="package-money"><span class="eyebrow">${reviewing?'ORDERS SET ASIDE':'REGULAR ORDERS'} · USD</span><dl><div><dt>Net item value</dt><dd>${escape(amount(t,'sales'))}</dd></div><div><dt>Order earnings</dt><dd>${escape(amount(t,'earnings'))}</dd></div></dl><p class="funds-line">${escape(statuses||'No linked orders')}</p>${detail?`<p class="muted">Whole-order totals after recorded cancellations and refunds. An order can span packages; the overview counts it once.</p><ul class="money-orders">${keys.map(key=>{const r=records.get(key),item=(p.items||[]).find(i=>orderKey(i)===key),f=funds(r);return `<li><strong>${escape(market[item?.platform])} · ${escape(item?.order_number||'Order')}</strong><span>${r?.sales_complete&&known(r.net_sales)?money(r.net_sales)+' net items':'Item value needs verification'} · ${escape(f.label)}</span>${r?.refunded>0?`<span>${money(r.refunded)} refunded</span>`:''}<small>${escape(r?.payment?.source||'No confirmed funds source')}${r?.payment?.checked?' · checked '+escape(date(r.payment.checked)):''}</small>${r?.review_reason?`<small>${escape(r.review_reason)}</small>`:''}</li>`;}).join('')}</ul><p class="muted">Released includes available funds and initiated payouts. Paid out is separate evidence; original sale credits can later be reduced by refunds or other charges. TikTok and Whatnot funds status stays unconfirmed until verified payment evidence is available.</p>`:''}</section>`;
  }
  function card(p){
    const items=p.items||[],first=items[0]||{},orders=new Set(items.map(i=>i.order_number)),platforms=[...new Set(items.map(i=>market[i.platform]))];
    const milestone=p.delivered_at?['Delivered',date(p.delivered_at)]:p.marketplace_delivered?['Delivery confirmed','By marketplace']:p.accepted_at?['Carrier received',date(p.accepted_at)]:null;
    return `<article class="package is-${escape(p.state)}"><div class="package-head">${packageBadge(p)}<span class="muted">${escape(platforms.join(' · '))}</span></div><h3>${escape(first.customer||first.buyer||'Package')}</h3>${buyers(items)}${reviewNotice(p)}<p>${orders.size} order${orders.size===1?'':'s'} on label · ${items.every(i=>i.quantity>0)?items.reduce((n,i)=>n+i.quantity,0)+' items':'Contents need review'} · ${escape((p.carrier||'Carrier unconfirmed').toUpperCase())}</p><div class="tracking">${escape(p.tracking_number)}</div>${elapsed(p)?`<p class="transit-clock">${escape(elapsed(p))}</p>`:''}${packageMoney(p)}<dl><div><dt>${p.source==='historical'?'Historical '+p.date_basis+' date':p.source==='saved_label'?'Saved label · packing unconfirmed':items.some(i=>i.label_only)?'Some orders packed · verify contents':'Closed at packing'}</dt><dd>${p.source==='saved_label'?'Verify contents':escape(date(p.packed_at))}</dd></div><div><dt>${escape(deadlineLabel(p))}</dt><dd>${escape(date(p.due_at))}</dd></div>${milestone?`<div><dt>${escape(milestone[0])}</dt><dd>${escape(milestone[1])}</dd></div>`:""}${movementFacts(p)}</dl><p class="reason">${escape(reason(p))}</p><p>Last carrier check: ${escape(date(p.last_checked_at))}</p><button data-package="${escape(p.id)}">Review package &amp; orders →</button></article>`;
  }
  function render(data){
    settings=data.settings;
    $('watch-setup').hidden=!settings.can_control;
    const c=data.counts||{},updates=(c.unverified||0)+(c.unavailable||0)+(c.needs_carrier||0);
    const updateSummary=[c.unavailable&&`${c.unavailable} awaiting updates`,c.unverified&&`${c.unverified} awaiting first check`,c.needs_carrier&&`${c.needs_carrier} need carrier details`].filter(Boolean).join(' · ');
    const review=$('watch-review');
    review.hidden=!c.order_review && !reviewing;
    review.textContent=reviewing?'← Back to active packages':
      `Set aside for review · ${c.order_review} ${c.order_review===1?'order':'orders'} →`;
    $('watch-stats').innerHTML=[['overdue','No scan · overdue',c.overdue||0,'Past the shipping deadline','alert'],['stalled','No carrier movement',c.stalled||0,'1 business day without a new scan','alert'],['long_transit','In transit · over 8 days',c.long_transit||0,'Not delivered after the first scan','alert'],['awaiting','Awaiting first scan',c.awaiting||0,'Within the shipping deadline',''],['verification','Carrier updates & checks',updates,updateSummary||'No pending updates',''],['moving','Carrier received',c.moving||0,'Acceptance or movement confirmed','']].map(([filter,title,count,detail,cls])=>`<button class="stat ${cls}" data-filter="${filter}"><span>${title}</span><strong>${count}</strong><small>${escape(detail)}</small></button>`).join('');
    $('watch-connection').hidden=settings.enabled&&!settings.last_error;
    $('watch-connection').innerHTML=`<strong>${settings.enabled?'Tracking needs attention':settings.connected?'Live tracking is paused':'Connect Shippo to verify carrier scans'}</strong>${escape(settings.last_error||'Carrier checks for saved labels resume when live monitoring is enabled.')}<small>${settings.can_control?'Use Shippo settings to connect your account and choose a monthly limit.':'An administrator can connect Shippo and enable monitoring.'}</small>`;
    $('watch-finances').hidden=!settings.can_finance;
    document.querySelectorAll('[data-finance-control]').forEach(el=>el.hidden=!settings.can_finance);
    $('watch-updated').textContent='Updated '+new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
    highlightFilter();
  }
  function highlightFilter(){
    const value=$('watch-filter').value;
    for(const button of document.querySelectorAll('#watch-stats [data-filter]')){const active=button.dataset.filter===value;button.classList.toggle('is-selected',active);button.setAttribute('aria-pressed',String(active));}
    $('watch-current-view').textContent='Viewing: '+($('watch-filter').selectedOptions[0]?.textContent||'Packages');
  }
  function options(){return {sort:$('watch-sort').value,minValue:$('watch-min-value').value,maxValue:$('watch-max-value').value,scanFrom:$('watch-scan-from').value,scanTo:$('watch-scan-to').value,minHours:$('watch-min-hours').value,maxHours:$('watch-max-hours').value};}
  function renderMoney(rows){
    if(!settings.can_finance)return;
    const t=totals(rows.flatMap(p=>p.orders||[]),records);
    $('watch-money-summary').innerHTML=financeReady?`<div><span>Net item value</span><strong>${escape(amount(t,'sales'))}</strong><small>${t.salesKnown} of ${t.orders} orders verified</small></div><div><span>Order earnings</span><strong>${escape(amount(t,'earnings'))}</strong><small>${t.earningsKnown} of ${t.orders} orders verified</small></div><div><span>Funds released</span><strong>${t.released} <small>orders</small></strong><small>Available, payout started or paid out</small></div><div class="hold-total"><span>Funds on hold</span><strong>${t.held} <small>orders</small></strong><small>${t.processing} processing · ${t.mixed} mixed · ${t.unknown} unconfirmed</small></div>`:'';
    if(financeReady)$('watch-money-status').textContent=`${reviewing?'Orders set aside only. ':''}${t.orders} unique orders across ${rows.length} packages in this filtered view. ${financeFailed?financeFailed+' orders could not be loaded; refresh to retry. ':''}${reviewing?'Check each issue before shipping.':'Orders set aside are excluded from regular values.'} Shared orders count once. Values are in USD. Missing values stay unverified. Funds status uses the latest saved payment evidence; release does not prove delivery.`;
  }
  async function renderPage(){
    const pageRun=++pageGeneration,run=generation,o=options();
    if(settings.can_finance&&!financeReady&&(o.sort.startsWith('value')||o.minValue!==''||o.maxValue!=='')){
      packages=[];$('watch-packages').innerHTML='<div class="empty">Loading order values before applying this filter…</div>';$('watch-prev').hidden=true;$('watch-next').hidden=true;$('watch-page').textContent='';return;
    }
    const rows=selectPackages(indexRows,records,o);renderMoney(rows);
    offset=Math.min(offset,Math.max(0,Math.ceil(rows.length/40)-1)*40);
    const ids=rows.slice(offset,offset+40).map(p=>p.id);
    const data=ids.length?await rpc('shipment_watch_page',{_ids:ids}):[];
    if(run!==generation||pageRun!==pageGeneration)return;
    packages=data;$('watch-count').textContent=`(${rows.length})`;
    $('watch-packages').innerHTML=packages.length?packages.map(card).join(''):'<div class="empty"><strong>No matching packages</strong><p>Adjust the filters or clear them to see more packages. Orders without verified values are excluded from value ranges.</p></div>';
    $('watch-prev').hidden=offset===0;$('watch-next').hidden=offset+40>=rows.length;
    $('watch-page').textContent=rows.length?`${offset+1}–${Math.min(offset+40,rows.length)} of ${rows.length}`:'';
    if(selected&&$('watch-detail-money'))$('watch-detail-money').innerHTML=packageMoney(selected,true);
  }
  async function loadMoney(run){
    if(!settings.can_finance){financeReady=true;return;}
    const unique=[...new Map(orderRows.map(o=>[orderKey(o),o])).values()].sort((a,b)=>orderKey(a).localeCompare(orderKey(b))),cacheKey=unique.map(orderKey).join('|');
    if(financeCache?.key===cacheKey&&Date.now()-financeCache.at<120000){records=financeCache.records;financeFailed=financeCache.failed;financeReady=true;await renderPage();return;}
    const loaded=new Map();let cursor=0,done=0,failed=0;
    $('watch-money-status').textContent=`Loading financial evidence for ${unique.length} unique orders…`;
    await Promise.all(Array.from({length:3},async()=>{
      while(cursor<unique.length&&run===generation){const batch=unique.slice(cursor,cursor+=50);
        try{const data=await rpc('shipment_watch_financials',{_orders:batch.map(({platform,order_id})=>({platform,order_id}))});for(const r of data||[])loaded.set(r.key,r);}
        catch{failed+=batch.length;}
        done+=batch.length;if(run===generation)$('watch-money-status').textContent=`Checked ${done} of ${unique.length} orders…`;
      }
    }));
    if(run!==generation)return;
    records=loaded;financeFailed=failed;financeReady=true;financeCache={key:cacheKey,at:Date.now(),records,failed};await renderPage();
  }
  async function refresh(){
    const run=++generation;pageGeneration++;highlightFilter();status('Checking packages…');$('watch-refresh').disabled=true;financeReady=false;records=new Map();$('watch-money-summary').replaceChildren();
    try{const filter=$('watch-filter').value;const [data,coverage]=await Promise.all([rpc('shipment_watch_index',{_filter:filter,_search:$('watch-search').value.trim(),_platform:$('watch-platform').value}),rpc('shipment_watch_coverage',{_offset:gapOffset})]);if(run!==generation)return;setScope(data,filter);render(data);renderCoverage(coverage);await renderPage();if(run!==generation)return;status('');void loadMoney(run).catch(error=>{if(run===generation)status(error.message,true);});}
    catch(error){if(run===generation)status(error.message,true);}finally{if(run===generation)$('watch-refresh').disabled=false;}
  }
  function historyLink(i){
    if(i.label_only)return (i.platform==='ebay'?'pending-orders.html?orderId=':'pending-'+i.platform+'-orders.html?search=')+encodeURIComponent(i.order_number);
    if(i.platform==='tiktok')return 'pending-tiktok-orders.html?view=history&search='+encodeURIComponent(i.order_number);
    if(i.platform==='whatnot')return 'pending-whatnot-orders.html?view=history&search='+encodeURIComponent(i.order_number);
    return 'ebay-order-history.html?orderHistorySearch='+encodeURIComponent(i.order_number);
  }
  function renderCoverage(data){
    const root=$('watch-history');root.hidden=!data?.runs?.length;if(root.hidden)return;
    const run=data.runs[0],end=new Date(Math.min(Date.parse(run.ends_at)-1,Date.parse(run.imported_at)));
    const day=value=>new Date(value).toLocaleDateString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric'});
    $('watch-history-summary').textContent=`${day(run.starts_at)} – ${day(end)} · ${data.history_packages} packages reviewed · ${data.marketplace_delivered} already confirmed delivered by a marketplace${data.recovered_orders?' · '+data.recovered_orders+' orders had tracking recovered from eBay':''}`;
    $('watch-history-review-count').textContent=`${data.review_count} labels need review`;
    $('watch-gap-summary').textContent=`${data.gap_count} orders need tracking review`;
    $('watch-gaps').innerHTML=(data.gaps||[]).map(g=>`<li><strong>${escape(g.customer||g.buyer||g.order_number)}</strong><small>${escape(market[g.platform])} · ${escape(g.order_number)} · ${escape(day(g.recorded_at))}</small><p>${escape(g.reason)}</p><a href="${escape(historyLink(g))}" target="_blank" rel="noopener">Open order &amp; saved evidence ↗</a></li>`).join('')||'<li>No missing tracking numbers in this review.</li>';
    $('watch-gap-prev').hidden=gapOffset===0;$('watch-gap-next').hidden=gapOffset+40>=data.gap_count;
    $('watch-gap-page').textContent=data.gap_count?`${gapOffset+1}–${Math.min(gapOffset+40,data.gap_count)} of ${data.gap_count}`:'';
  }
  function renderEvents(events){$('watch-events').innerHTML=(events||[]).map(e=>`<li><strong>${escape(date(e.created_at))}</strong><br>${escape(e.details)}</li>`).join('')||'<li>No updates yet.</li>';}
  async function detail(id){
    selected=packages.find(p=>p.id===id);if(!selected)return;
    const p=selected;$('watch-detail-title').textContent=(p.items?.[0]?.customer||p.items?.[0]?.buyer||'Package');
    $('watch-detail-body').innerHTML=`<p class="tracking">${escape(p.tracking_number)}</p><p>${packageBadge(p)}</p><p>${escape(reason(p))}</p><dl><dt>${escape(deadlineLabel(p))}</dt><dd>${escape(date(p.due_at))}</dd>${movementFacts(p)}</dl><p class="muted">${escape(deadlineNote(p))}</p>${p.accepted_at?'<p class="muted">Movement follow-up is due at the same New York time on the next weekday after the latest carrier scan. Weekends are skipped; holidays are not excluded. This is an internal follow-up reminder, not the carrier’s promised delivery date.</p>':''}<h3>${p.source==='historical'?'Historical orders linked to this tracking number':p.items?.some(i=>i.label_only)?'Orders linked to this label':'Items closed with this label'}</h3><ul class="detail-items">${(p.items||[]).map(i=>`<li><strong>${escape(i.title||'Item')}</strong>${i.quantity?' × '+i.quantity:''}<small>${escape(market[i.platform])} · Order ${escape(i.order_number)}<br>${i.label_only?'Packing unconfirmed · check before closing':(p.source==='historical'?'Record date ':'Closed ')+escape(date(i.closed_at))}</small><a href="${escape(historyLink(i))}" target="_blank" rel="noopener">${i.label_only?'Open pending order':'Open order history &amp; evidence'} ↗</a></li>`).join('')}</ul>${settings.can_control&&!p.registration_attempt_at?'<form id="watch-carrier-form" class="detail-form"><label>Confirm carrier<select id="watch-carrier"><option value="usps">USPS</option><option value="ups">UPS</option><option value="fedex">FedEx</option><option value="dhl_express">DHL Express</option></select></label><button>Save carrier</button></form>':''}<h3>Package timeline</h3><ol class="timeline" id="watch-events"><li>Loading timeline…</li></ol><form id="watch-note-form" class="detail-form"><label>Internal follow-up note<input id="watch-note" maxlength="2000" required placeholder="e.g. Checked the pickup bin"></label><button>Add note</button></form>${settings.can_control&&!p.stopped_at?'<form id="watch-stop-form" class="detail-form danger"><label>Stop monitoring this package<input id="watch-stop-reason" minlength="5" maxlength="500" required placeholder="Reason, e.g. label voided and replaced"></label><button>Record reason &amp; stop</button><small>This does not mark the package as scanned or delivered.</small></form>':''}`;
    $('watch-detail-status').textContent='';$('watch-detail').showModal();
    const identity=document.createElement('div');identity.innerHTML=buyers(p.items)+reviewNotice(p)+(elapsed(p)?`<p class="transit-clock">${escape(elapsed(p))}</p>`:'')+`<div id="watch-detail-money">${packageMoney(p,true)}</div>`;$('watch-detail-body').prepend(identity);
    if(p.scanned_tracking_number){const proof=document.createElement('p');proof.className='muted';proof.textContent='Original scanned label: '+p.scanned_tracking_number+'. Carrier tracking was verified against eBay; packing evidence is retained.';identity.append(proof);}
    if(p.state==='unavailable'&&p.status_details&&updateReason(p)!=='pending'){const note=document.createElement('p');note.textContent='Latest carrier response: '+p.status_details;identity.append(note);}
    if(settings.can_control&&!p.stopped_at&&!p.delivered_at&&!p.marketplace_delivered&&(!p.carrier||p.registration_attempt_at)){
      const button=document.createElement('button');button.type='button';button.textContent=p.carrier?'Recheck carrier tracking':'Verify carrier with eBay';
      button.addEventListener('click',()=>busy(button,async()=>{
        const {data,error}=await db.functions.invoke('shipment-watch',{body:{action:p.carrier?'check_tracking':'verify_carrier',packageId:id}});
        if(error||data?.error)throw Error(data?.error||'Could not complete the tracking check. Automatic verification will retry.');
        $('watch-detail-status').textContent=data.message;await refresh();
      },'watch-detail-status'));identity.append(button);
    }
    if(p.review_reason&&settings.can_control&&!p.stopped_at){const form=document.createElement('form');form.className='detail-form';form.innerHTML='<label>Confirm this historical label<input minlength="10" maxlength="1000" required placeholder="How did you verify the customer and full tracking number?"></label><button>Confirm label &amp; check tracking</button>';form.addEventListener('submit',event=>{event.preventDefault();busy(event.submitter,async()=>{await rpc('shipment_watch_confirm_history',{_id:id,_note:form.querySelector('input').value});$('watch-detail-status').textContent='Label review saved. Tracking will be checked within the monthly allowance.';form.remove();await refresh();},'watch-detail-status');});$('watch-detail-body').append(form);}
    try{const events=await rpc('shipment_watch_action',{_id:id,_action:'read'});if(selected?.id===id)renderEvents(events);}catch(error){$('watch-detail-status').textContent=error.message;}
    for(const [form,action,input] of [['watch-note-form','note','watch-note'],['watch-carrier-form','carrier','watch-carrier'],['watch-stop-form','stop','watch-stop-reason']]){
      $(form)?.addEventListener('submit',event=>{event.preventDefault();busy(event.submitter,async()=>{const events=await rpc('shipment_watch_action',{_id:id,_action:action,_text:$(input).value});renderEvents(events);if(action==='note')$(input).value='';$('watch-detail-status').textContent=action==='stop'?'Monitoring stopped. Reason saved.':'Saved.';await refresh();if(action!=='note')$(form).hidden=true;},'watch-detail-status');});
    }
  }
  function cost(){const limit=Number($('watch-limit').value);$('watch-cost').textContent=Number.isFinite(limit)?`Estimated tracking allowance: $${(limit*.02).toFixed(2)} / month`:'';}
  function openSettings(){
    $('watch-key').value='';$('watch-limit').value=settings.monthly_limit||1000;$('watch-days').value=settings.business_days||1;$('watch-enabled').checked=settings.enabled===true;
    $('watch-setup-status').textContent=`${settings.connected?'Shippo connected.':'Shippo not connected yet.'} ${settings.used_this_month||0} registrations used this month.`;cost();$('watch-settings').showModal();
  }
  async function start(){
    db=window.supabaseClient;if(!db?.auth)return;
    const {data}=await db.auth.getSession();if(!data.session){status('Sign in to Invsto to see Shipment Watch.');const a=document.createElement('a');a.href='index.html';a.textContent=' Sign in →';$('watch-status').append(a);$('watch-refresh').disabled=true;return;}
    $('watch-search').value=new URLSearchParams(location.search).get('shipment')||'';
    if($('watch-search').value)$('watch-filter').value='all';
    $('watch-review').addEventListener('click',()=>{
      $('watch-filter').value=reviewing?'active':'order_review';offset=0;refresh();
    });
    $('watch-refresh').addEventListener('click',()=>{financeCache=null;refresh();});
    $('watch-filters').addEventListener('submit',event=>{event.preventDefault();offset=0;refresh();});
    for(const id of ['watch-filter','watch-platform'])$(id).addEventListener('change',()=>{offset=0;refresh();});
    $('watch-stats').addEventListener('click',event=>{const button=event.target.closest('[data-filter]');if(button){$('watch-filter').value=button.dataset.filter;offset=0;refresh();}});
    $('watch-packages').addEventListener('click',event=>{const button=event.target.closest('[data-package]');if(button)detail(button.dataset.package);});
    const localChange=()=>{offset=0;renderPage().catch(error=>status(error.message,true));};
    for(const id of ['watch-sort','watch-min-value','watch-max-value','watch-scan-from','watch-scan-to','watch-min-hours','watch-max-hours'])$(id).addEventListener('change',localChange);
    $('watch-clear-extra').addEventListener('click',()=>{for(const id of ['watch-min-value','watch-max-value','watch-scan-from','watch-scan-to','watch-min-hours','watch-max-hours'])$(id).value='';$('watch-sort').value='deadline';localChange();});
    $('watch-prev').addEventListener('click',()=>{offset=Math.max(0,offset-40);renderPage().catch(error=>status(error.message,true));});$('watch-next').addEventListener('click',()=>{offset+=40;renderPage().catch(error=>status(error.message,true));});
    document.addEventListener('click',async event=>{const button=event.target.closest('[data-copy-buyer]');if(!button)return;const value=button.dataset.copyBuyer;let copied=false;
      try{await navigator.clipboard.writeText(value);copied=true;}catch{const input=document.createElement('textarea');input.value=value;input.style.position='fixed';input.style.opacity='0';(button.closest('dialog')||document.body).append(input);input.select();try{copied=document.execCommand('copy');}catch{}input.remove();}
      const hint=button.querySelector('small');hint.textContent=copied?'Copied ✓':'Copy unavailable';$('watch-copy-status').textContent=copied?`Copied ${value}`:`Could not copy automatically. Username: ${value}`;setTimeout(()=>{if(button.isConnected)hint.textContent='Copy';},2500);
    });
    $('watch-history-review').addEventListener('click',()=>{$('watch-filter').value='review';offset=0;refresh();});
    $('watch-gap-prev').addEventListener('click',()=>{gapOffset=Math.max(0,gapOffset-40);refresh();});$('watch-gap-next').addEventListener('click',()=>{gapOffset+=40;refresh();});
    document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.close).close()));
    $('watch-settings').addEventListener('close',()=>{$('watch-key').value='';});
    $('watch-setup').addEventListener('click',openSettings);$('watch-limit').addEventListener('input',cost);
    $('watch-connect').addEventListener('click',event=>busy(event.target,async()=>{
      const key=$('watch-key').value.trim();$('watch-key').value='';
      const {data,error}=await db.functions.invoke('shipment-watch',{body:{action:'connect',key}});
      if(error){let message='Unable to connect Shippo. Check that the token is live and try again.';try{message=(await error.context.json()).error||message;}catch{}throw Error(message);}
      if(data.error)throw Error(data.error);$('watch-setup-status').textContent=data.message;await refresh();
    },'watch-setup-status'));
    $('watch-settings-form').addEventListener('submit',event=>{event.preventDefault();busy(event.submitter,async()=>{
      await rpc('shipment_watch_control',{_enabled:$('watch-enabled').checked,_limit:Number($('watch-limit').value),_days:Number($('watch-days').value)});
      $('watch-setup-status').textContent='Settings saved.';await refresh();
    },'watch-setup-status');});
    await refresh();refreshTimer=setInterval(()=>{if(!document.hidden&&!$('watch-settings').open&&!$('watch-detail').open&&(financeReady||!settings.can_finance))refresh();},60000);
    db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){clearInterval(refreshTimer);generation++;pageGeneration++;packages=[];indexRows=[];orderRows=[];records.clear();financeCache=null;reviewKeys.clear();shownKeys.clear();$('watch-review').hidden=true;$('watch-review').textContent='';$('watch-finances').hidden=true;$('watch-money-summary').replaceChildren();$('watch-money-status').textContent='';$('watch-packages').replaceChildren();$('watch-stats').replaceChildren();$('watch-history').hidden=true;$('watch-gaps').replaceChildren();$('watch-detail-body').replaceChildren();$('watch-detail').close();$('watch-settings').close();status('You have signed out. Sign in to continue.');}});
  }
  if(window.supabaseClient)start();else document.addEventListener('supabase-ready',start,{once:true});
})();
