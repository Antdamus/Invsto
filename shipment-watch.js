(() => {
  'use strict';
  const $=id=>document.getElementById(id),escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labels={review:'Historical label needs review',overdue:'No scan · overdue',stalled:'No movement · 1 business day',awaiting:'Awaiting first scan',unverified:'Not yet checked',unavailable:'Tracking unavailable',needs_carrier:'Confirm carrier',moving:'Carrier received',delivered:'Delivered',exception:'Carrier problem',stopped:'Monitoring stopped'};
  const market={ebay:'eBay',tiktok:'TikTok',whatnot:'Whatnot'};
  const date=value=>value?new Date(value).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' ET':'—';
  const deadlineLabel=p=>p.due_source==='ebay'?'eBay ship-by deadline':'Invsto fallback deadline';
  const deadlineNote=p=>p.due_source==='ebay'?'From eBay’s saved ship-by date. When orders share a package, the earliest deadline applies.':'No saved eBay ship-by date is available for this package. This deadline uses Invsto’s business-day rule.';
  const movementFacts=p=>p.accepted_at?`<div><dt>Latest carrier movement</dt><dd>${escape(p.last_movement_at?date(p.last_movement_at):'Checking carrier history')}</dd></div>${!p.delivered_at&&!p.marketplace_delivered&&!p.stopped_at&&p.movement_due_at?`<div><dt>Movement follow-up due</dt><dd>${escape(date(p.movement_due_at))}</dd></div>`:''}`:'';
  let db,settings={},packages=[],offset=0,gapOffset=0,generation=0,selected,refreshTimer;
  async function rpc(name,args){const {data,error}=await db.rpc(name,args);if(error)throw Error(error.message);return data;}
  function status(message,error=false){$('watch-status').textContent=message;$('watch-status').classList.toggle('error',error);}
  async function busy(button,fn,target='watch-status'){
    button.disabled=true;try{await fn();}catch(error){$(target).textContent=error.message||'Please try again.';}finally{button.disabled=false;}
  }
  const reason=p=>p.stopped_at?p.stop_reason:p.review_reason||(p.marketplace_delivered?'The marketplace has already confirmed delivery for this tracking record.':p.last_error)||({stalled:'Carrier receipt is confirmed, but no new movement scan has been reported for one business day. Check with the carrier.',overdue:`The carrier still reports pre-transit after the ${p.due_source==='ebay'?'eBay ship-by':'Invsto fallback'} deadline.`,awaiting:'Label recorded. Waiting for the carrier’s first acceptance or movement scan.',unverified:settings.enabled?'Queued for the first carrier check.':'Connect and enable Shippo to verify carrier scans.',unavailable:p.accepted_at?'Carrier receipt is confirmed. The latest movement history needs a fresh check; this does not confirm that the package is stuck.':'A current carrier status is unavailable. This does not confirm a missing scan.',needs_carrier:'The barcode does not identify the carrier reliably. An administrator must confirm it.',moving:'The carrier has reported possession or movement. A new movement scan resets the one-business-day follow-up timer.',delivered:'The carrier has reported delivery.',exception:p.status_details||'Review the carrier’s shipment update.'}[p.state]||'Waiting for the next carrier update.');
  function card(p){
    const items=p.items||[],first=items[0]||{},orders=new Set(items.map(i=>i.order_number)),platforms=[...new Set(items.map(i=>market[i.platform]))];
    const milestone=p.delivered_at?['Delivered',date(p.delivered_at)]:p.marketplace_delivered?['Delivery confirmed','By marketplace']:p.accepted_at?['Carrier received',date(p.accepted_at)]:null;
    return `<article class="package is-${escape(p.state)}"><div class="package-head"><span class="badge ${escape(p.state)}">${escape(labels[p.state]||p.state)}</span><span class="muted">${escape(platforms.join(' · '))}</span></div><h3>${escape(first.customer||first.buyer||'Package')}</h3><p>${orders.size} order${orders.size===1?'':'s'} · ${items.every(i=>i.quantity>0)?items.reduce((n,i)=>n+i.quantity,0)+' items':'Contents need review'} · ${escape((p.carrier||'Carrier unconfirmed').toUpperCase())}</p><div class="tracking">${escape(p.tracking_number)}</div><dl><div><dt>${p.source==='historical'?'Historical '+p.date_basis+' date':'Closed at packing'}</dt><dd>${escape(date(p.packed_at))}</dd></div><div><dt>${escape(deadlineLabel(p))}</dt><dd>${escape(date(p.due_at))}</dd></div>${milestone?`<div><dt>${escape(milestone[0])}</dt><dd>${escape(milestone[1])}</dd></div>`:""}${movementFacts(p)}</dl><p class="reason">${escape(reason(p))}</p><p>Last carrier check: ${escape(date(p.last_checked_at))}</p><button data-package="${escape(p.id)}">Review package &amp; orders →</button></article>`;
  }
  function render(data){
    settings=data.settings;packages=data.packages||[];
    $('watch-setup').hidden=!settings.can_control;
    const c=data.counts||{},notVerified=(c.unverified||0)+(c.unavailable||0)+(c.needs_carrier||0);
    $('watch-stats').innerHTML=[['overdue','No scan · overdue',c.overdue||0,'Past the shipping deadline','alert'],['stalled','No carrier movement',c.stalled||0,'1 business day without a new scan','alert'],['awaiting','Awaiting first scan',c.awaiting||0,'Within the shipping deadline',''],['verification','Needs verification',notVerified,'Unchecked, unavailable or carrier missing',''],['moving','Carrier received',c.moving||0,'Acceptance or movement confirmed','']].map(([filter,title,count,detail,cls])=>`<button class="stat ${cls}" data-filter="${filter}"><span>${title}</span><strong>${count}</strong><small>${detail}</small></button>`).join('');
    $('watch-connection').hidden=settings.enabled&&!settings.last_error;
    $('watch-connection').innerHTML=`<strong>${settings.enabled?'Tracking needs attention':settings.connected?'Live tracking is paused':'Connect Shippo to verify carrier scans'}</strong>${escape(settings.last_error||'Packages are still recorded here when workers close them. Carrier checks start when live monitoring is enabled.')}<small>${settings.can_control?'Use Shippo settings to connect your account and choose a monthly limit.':'An administrator can connect Shippo and enable monitoring.'}</small>`;
    $('watch-count').textContent=`(${data.total})`;
    $('watch-packages').innerHTML=packages.length?packages.map(card).join(''):`<div class="empty"><strong>${$('watch-search').value?'No matching packages':'Nothing in this view yet'}</strong><p>New packages appear automatically after a worker scans the correct label and closes the items. Use Historical coverage to review imported orders and missing tracking numbers.</p></div>`;
    $('watch-prev').hidden=offset===0;$('watch-next').hidden=offset+40>=data.total;
    $('watch-page').textContent=data.total?`${offset+1}–${Math.min(offset+40,data.total)} of ${data.total}`:'';
    $('watch-updated').textContent='Updated '+new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
  }
  async function refresh(){
    const run=++generation;status('Checking packages…');$('watch-refresh').disabled=true;
    try{const [data,coverage]=await Promise.all([rpc('shipment_watch_list',{_filter:$('watch-filter').value,_search:$('watch-search').value.trim(),_offset:offset,_platform:$('watch-platform').value}),rpc('shipment_watch_coverage',{_offset:gapOffset})]);if(run!==generation)return;render(data);renderCoverage(coverage);status('');}
    catch(error){if(run===generation)status(error.message,true);}finally{if(run===generation)$('watch-refresh').disabled=false;}
  }
  function historyLink(i){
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
    $('watch-detail-body').innerHTML=`<p class="tracking">${escape(p.tracking_number)}</p><p><span class="badge ${escape(p.state)}">${escape(labels[p.state])}</span></p><p>${escape(reason(p))}</p><dl><dt>${escape(deadlineLabel(p))}</dt><dd>${escape(date(p.due_at))}</dd>${movementFacts(p)}</dl><p class="muted">${escape(deadlineNote(p))}</p>${p.accepted_at?'<p class="muted">Movement follow-up is due at the same New York time on the next weekday after the latest carrier scan. Weekends are skipped; holidays are not excluded. This is an internal follow-up reminder, not the carrier’s promised delivery date.</p>':''}<h3>${p.source==='historical'?'Historical orders linked to this tracking number':'Items closed with this label'}</h3><ul class="detail-items">${(p.items||[]).map(i=>`<li><strong>${escape(i.title||'Item')}</strong>${i.quantity?' × '+i.quantity:''}<small>${escape(market[i.platform])} · Order ${escape(i.order_number)}<br>${p.source==='historical'?'Record date':'Closed'} ${escape(date(i.closed_at))}</small><a href="${escape(historyLink(i))}" target="_blank" rel="noopener">Open order history &amp; evidence ↗</a></li>`).join('')}</ul>${settings.can_control&&!p.registration_attempt_at?'<form id="watch-carrier-form" class="detail-form"><label>Confirm carrier<select id="watch-carrier"><option value="usps">USPS</option><option value="ups">UPS</option><option value="fedex">FedEx</option><option value="dhl_express">DHL Express</option></select></label><button>Save carrier</button></form>':''}<h3>Package timeline</h3><ol class="timeline" id="watch-events"><li>Loading timeline…</li></ol><form id="watch-note-form" class="detail-form"><label>Internal follow-up note<input id="watch-note" maxlength="2000" required placeholder="e.g. Checked the pickup bin"></label><button>Add note</button></form>${settings.can_control&&!p.stopped_at?'<form id="watch-stop-form" class="detail-form danger"><label>Stop monitoring this package<input id="watch-stop-reason" minlength="5" maxlength="500" required placeholder="Reason, e.g. label voided and replaced"></label><button>Record reason &amp; stop</button><small>This does not mark the package as scanned or delivered.</small></form>':''}`;
    $('watch-detail-status').textContent='';$('watch-detail').showModal();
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
    $('watch-refresh').addEventListener('click',refresh);
    $('watch-filters').addEventListener('submit',event=>{event.preventDefault();offset=0;refresh();});
    for(const id of ['watch-filter','watch-platform'])$(id).addEventListener('change',()=>{offset=0;refresh();});
    $('watch-stats').addEventListener('click',event=>{const button=event.target.closest('[data-filter]');if(button){$('watch-filter').value=button.dataset.filter;offset=0;refresh();}});
    $('watch-packages').addEventListener('click',event=>{const button=event.target.closest('[data-package]');if(button)detail(button.dataset.package);});
    $('watch-prev').addEventListener('click',()=>{offset=Math.max(0,offset-40);refresh();});$('watch-next').addEventListener('click',()=>{offset+=40;refresh();});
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
    await refresh();refreshTimer=setInterval(()=>{if(!document.hidden&&!$('watch-settings').open&&!$('watch-detail').open)refresh();},60000);
    db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){clearInterval(refreshTimer);generation++;packages=[];$('watch-packages').replaceChildren();$('watch-stats').replaceChildren();$('watch-history').hidden=true;$('watch-gaps').replaceChildren();$('watch-detail-body').replaceChildren();$('watch-detail').close();$('watch-settings').close();status('You have signed out. Sign in to continue.');}});
  }
  if(window.supabaseClient)start();else document.addEventListener('supabase-ready',start,{once:true});
})();
