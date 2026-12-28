/* One live buyer batch per tab. These indicators never reserve or modify an order. */
(() => {
  'use strict';
  const idleMs=180000, renewMs=25000, fallbackMs=60000;
  let tabId, current=null, lastAction=0, lastSync=0, lastWrite=0, nextExpiry=Infinity;
  let readers=new Map(), pending=false, write=false, inFlight=null, retryWrite=false;
  let timer, disconnected=false, paused=false;

  // Group active buyer keys by person, including people working in multiple tabs.
  const byId=id=>document.getElementById(id);
  let snapshot=false, directoryVersion=0, extraOrders=null, directoryMarkup='';
  function workers(){
    const people=new Map();
    for(const [key,group] of readers){
      for(const [id,entry] of group){
        if(!people.has(id))people.set(id,{id,name:entry.name,keys:[]});
        people.get(id).keys.push(key);
      }
    }
    return [...people.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  }
  function staffLabel(person){
    return person.id===state.user.id?person.name+' (you)':person.name;
  }
  function paintDirectory(){
    const people=workers();
    for(const count of document.querySelectorAll('[data-worker-count]')){
      count.textContent=disconnected?'Offline':snapshot?String(people.length):'…';
    }
    if(!byId('working-names'))return;
    byId('working-names').textContent=disconnected?'Retrying…':people.map(staffLabel).join(', ');
    refreshDirectory(people);
  }
  function batchGroups(){
    // Use the same line totals as the buyer cards, before local date, hold and search filters.
    const relevant=line=>isOpenOrderLine(line)&&readers.get(getBuyerKey(line))?.size;
    const groups=new Map(groupLinesByBuyer(state.orders.filter(relevant)).map(g=>[g.key,g]));
    if(extraOrders){
      for(const g of groupLinesByBuyer(extraOrders.filter(relevant)))if(!groups.has(g.key))groups.set(g.key,g);
    }
    return groups;
  }
  function canJumpHere(group,visible){
    return group && group.lines.every(line=>visible.has(line.id)) && !state.bagScanLineId &&
      !state.selectedLiveLot && !state.stagedFulfillments.size && byId('fulfillment-workflow')?.classList.contains('hidden');
  }
  function batchAmount(group){
    if(!group)return extraOrders===null?'Loading…':'Total unavailable';
    const complete=Number.isFinite(group.totalValue)&&group.lines.every(line=>{
      const item=line.raw_payload?.line;
      const currency=item?.total?.currency||item?.lineItemCost?.currency||line.order?.raw_payload?.order?.pricingSummary?.total?.currency;
      const price=line.total_price||(line.sold_for??line.total_price);
      return (!currency||currency==='USD')&&price!=null&&String(price).trim()!==''&&Number.isFinite(Number(price));
    });
    return complete?formatMoney(group.totalValue):'Total unavailable';
  }
  function batchLink(person,key,group,visible){
    const otherTab=!canJumpHere(group,visible);
    const buyer=group?.lines[0]?.order?.buyer_username?.trim()||key.replace(/^order:/,'Order ');
    const notes=[];
    if(group){
      const orders=[...group.orderNumbers];
      if(orders.length)notes.push(orders.length===1?'Order '+orders[0]:orders.length+' orders');
      const found=group.lines.filter(isItemFound).length;
      notes.push(group.lines.length===1?(found?'Item found':'0 of 1 found'):found+' of '+group.lines.length+' lines found');
    }
    if(readers.get(key).size>1)notes.push('Shared batch');
    return `<a class="working-batch" data-working-buyer="${escapeHtml(key)}" data-working-user="${escapeHtml(person.id)}"
      href="pending-orders.html#batch=${encodeURIComponent(key)}" ${otherTab?'target="_blank" rel="noopener"':''}>
      <span class="working-buyer">${escapeHtml(buyer)}</span>
      <strong class="working-amount">${escapeHtml(batchAmount(group))}</strong>
      <span class="working-meta">${escapeHtml(notes.join(' · '))}</span>
      <span class="working-action">${otherTab?'Open full batch in new tab ↗':'View batch →'}</span>
    </a>`;
  }
  function refreshDirectory(people){
    const dialog=byId('working-dialog');
    if(!dialog?.open)return;
    people ||= workers();
    const query=byId('working-search').value.trim().toLowerCase();
    const groups=batchGroups(),visible=new Set(state.filteredOrders.map(line=>line.id));
    const sections=[];
    if(!disconnected)for(const person of people){
      const links=[];
      for(const key of person.keys.sort()){
        const group=groups.get(key);
        if(query&&![staffLabel(person),key,...(group?.orderNumbers||[])].some(s=>s.toLowerCase().includes(query)))continue;
        links.push(batchLink(person,key,group,visible));
      }
      if(links.length)sections.push(`<section><h3>${escapeHtml(staffLabel(person))}</h3>${links.join('')}</section>`);
    }
    const status=disconnected?'Live staff activity is unavailable. Retrying…':!snapshot?'Checking active batches…':
      !people.length?'No one is working on a batch right now.':!sections.length?'No matching staff or batches.':'';
    const message=byId('working-status');
    if(message.textContent!==status)message.textContent=status;
    const markup=sections.join('');
    if(directoryMarkup===markup)return;
    directoryMarkup=markup;
    const list=byId('working-list');
    const focus=document.activeElement.closest('[data-working-buyer]')?.dataset;
    list.innerHTML=markup;
    if(focus){
      const link=[...list.querySelectorAll('a')].find(a=>a.dataset.workingBuyer===focus.workingBuyer&&a.dataset.workingUser===focus.workingUser);
      (link||byId('working-close')).focus({preventScroll:true});
    }
  }

  // The Fulfilled view doesn't load open orders. Keep its lookup separate
  // from the working queue so inspecting staff can't replace any staged data.
  let loadingExtra=false,extraAt=0;
  async function loadMissingGroups(){
    if(!byId('working-dialog')?.open||loadingExtra||Date.now()-extraAt<60000)return;
    const version=directoryVersion;
    const loaded=new Set(state.orders.filter(isOpenOrderLine).map(getBuyerKey));
    if(![...readers].some(([key,group])=>group.size&&!loaded.has(key)))return;
    loadingExtra=true;
    let rows;
    try{rows=(await fetchOrderLineQueue('pending',false)).map(normalizeLine).filter(line=>!isUnpaidOrderLine(line));}
    catch{rows=[];}
    if(version!==directoryVersion)return;
    loadingExtra=false;extraAt=Date.now();extraOrders=rows;
    refreshDirectory();
  }
  function reveal(key){
    if(!isBuyerGroupExpanded(key)){
      setBuyerGroupExpanded(key,true,{render:false});
      renderOrders({buyerKey:key});
    }
    let attempts=0;
    function focus(){
      const card=byId('orders-list').querySelector(`[data-buyer-key="${CSS.escape(key)}"]`);
      if(!card&&state.orderRenderFrame&&++attempts<120)return requestAnimationFrame(focus);
      if(!card){setStatus('That batch is no longer in this view. Refresh Pending Orders to check again.','info');return;}
      card.tabIndex=-1;
      card.classList.add('working-target');
      card.scrollIntoView({block:'start',behavior:'instant'});
      card.focus({preventScroll:true});
      setTimeout(()=>card.classList.remove('working-target'),2200);
    }
    requestAnimationFrame(focus);
  }
  function openLinkedBatch(){
    const key=new URLSearchParams(location.hash.slice(1)).get('batch');
    if(!key)return;
    const line=state.orders.find(r=>isOpenOrderLine(r)&&getBuyerKey(r)===key);
    if(!line){setStatus('That batch is no longer in Pending Orders.','info');return;}
    byId('order-search').value=line.order?.buyer_username?.trim()||line.order?.order_number||'';
    state.ebayLaunchBuyerKeys=new Set([key]);
    setBuyerGroupExpanded(key,true,{render:false});
    applyOrderFilters();
    reveal(key);
  }
  function setupDirectory(){
    const dialog=byId('working-dialog');
    if(!dialog)return;
    function open(){
      byId('found-by-dialog')?.close();
      byId('working-search').value='';
      directoryVersion++;
      dialog.showModal();
      refreshDirectory();
      void sync();
    }
    for(const button of document.querySelectorAll('[aria-controls="working-dialog"]')){
      button.hidden=false;
      button.onclick=open;
    }
    byId('working-close').onclick=()=>dialog.close();
    dialog.onclose=()=>{
      if(dialog.open)return;
      directoryVersion++;extraOrders=null;loadingExtra=false;extraAt=0;
      directoryMarkup='';byId('working-list').replaceChildren();
    };
    dialog.onkeydown=e=>e.stopPropagation();
    byId('working-search').oninput=()=>refreshDirectory();
    byId('working-list').onclick=e=>{
      const link=e.target.closest('[data-working-buyer]');
      if(!link||link.target||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();
      const {workingBuyer:key,workingUser:id}=link.dataset;
      if(!readers.get(key)?.has(id)||disconnected||state.busy)return;
      dialog.close();
      window.PendingOrdersMobile?.closeTools({restoreFocus:false});
      reveal(key);
    };
  }

  function paint(host,key){
    if(!host)return;
    const names=[], me=state.user?.id;
    for(const [id,entry] of readers.get(key)||[]){
      if(id===me)names.unshift('You');
      else names.push(entry.name);
    }
    const own=key===current?.key;
    const label=names.length?'Working now · '+names.join(', '):'';
    const signature=JSON.stringify([label,own]);
    if(host.dataset.activityState===signature)return;
    host.dataset.activityState=signature;
    host.hidden=!label;
    host.replaceChildren();
    if(!label)return;
    const text=document.createElement('span');
    text.textContent=label;
    host.append(text);
    if(own){
      const leave=document.createElement('button');
      leave.type='button';leave.textContent='Step away';
      leave.title='Clear your activity indicator for this tab. Your work stays saved.';
      leave.dataset.stepAway=key;
      leave.onclick=e=>{e.stopPropagation();release(key);};
      host.append(leave);
    }
  }

  function paintCard(card){
    paint(card.querySelector('[data-batch-activity]'),card.dataset.buyerKey);
  }
  function paintDetail(){
    paint(document.getElementById('packing-batch-activity'),state.selectedLine?getBuyerKey(state.selectedLine):'');
  }
  function repaint(){
    for(const card of document.querySelectorAll('.buyer-order-card[data-buyer-key]'))paintCard(card);
    paintDetail();
    const error=document.getElementById('batch-activity-status');
    if(error)error.hidden=!disconnected;
    paintDirectory();
  }
  function receive(rows,now){
    snapshot=true;readers=new Map();nextExpiry=Infinity;
    for(const row of rows){
      const until=now+Number(row.seconds_left)*1000;
      if(!row.buyer_key||!row.staff_id||!(until>now))continue;
      if(!readers.has(row.buyer_key))readers.set(row.buyer_key,new Map());
      const group=readers.get(row.buyer_key);
      if((group.get(row.staff_id)?.until||0)<until)group.set(row.staff_id,{name:row.staff_name,until});
      nextExpiry=Math.min(nextExpiry,until);
    }
    repaint();
    void loadMissingGroups();
  }
  // Serialize writes, including switches made while the previous request is still in flight.
  function sync(change=false){
    if(!tabId||(!change&&(paused||document.hidden)))return;
    pending=true;write ||= change||retryWrite;
    if(!inFlight)inFlight=flush().finally(()=>{inFlight=null;if(pending)sync(write);});
    return inFlight;
  }
  async function flush(){
    while(pending){
      pending=false;
      const updating=write;
      const args=updating?{_tab_id:tabId,_line_id:current?.lineId||null}:{};
      write=false;retryWrite=false;
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),10000);
      try{
        const request=supabase.rpc('sync_pending_batch_activity',args);
        const {data,error}=await (request.abortSignal?request.abortSignal(controller.signal):request);
        if(error||!Array.isArray(data))throw error||Error('Could not check active staff.');
        disconnected=false;
        if(updating)lastWrite=Date.now();
        if(!write)receive(data,Date.now());
      }catch{
        retryWrite=updating;
        if(pending&&updating)write=true;
        disconnected=true;repaint();
      }finally{clearTimeout(timeout);lastSync=Date.now();}
    }
  }

  function activate(key){
    if(!tabId||!key||paused||document.hidden||document.body.classList.contains('reviewing-payment'))return;
    if(current?.key===key){lastAction=Date.now();return;}
    const row=state.orders.find(r=>isOpenOrderLine(r)&&getBuyerKey(r)===key);
    if(!row)return;
    current={key,lineId:row.id};lastAction=Date.now();
    sync(true);
  }
  function release(key){
    if(!current||(key&&current.key!==key))return;
    current=null;
    return sync(true);
  }
  function jump(key){
    // Looking up a teammate's find should never claim their batch.
    if(current?.key===key)lastAction=Date.now();
    else release();
  }
  function reconcile(){
    if(!tabId)return;
    paintDetail();
    refreshDirectory();
    if(!current)return;
    const {key,lineId}=current;
    const packing=state.selectedLine&&getBuyerKey(state.selectedLine)===key&&
      !document.getElementById('fulfillment-workflow')?.classList.contains('hidden');
    const row=state.orders.find(r=>isOpenOrderLine(r)&&getBuyerKey(r)===key);
    // A background queue reload briefly clears every visible group while holds load.
    if(!row||(!packing&&state.filteredOrders.length&&!state.filteredOrders.some(r=>getBuyerKey(r)===key))){release();return;}
    if(row.id!==lineId){current.lineId=row.id;sync(true);}
  }
  function tick(){
    const now=Date.now();
    if(now>=nextExpiry){
      nextExpiry=Infinity;
      for(const group of readers.values())for(const [id,entry] of group){
        if(entry.until<=now)group.delete(id);
        else nextExpiry=Math.min(nextExpiry,entry.until);
      }
      repaint();
    }
    if(current&&now-lastAction>=idleMs){release();return;}
    if(document.hidden||paused||inFlight)return;
    if(disconnected){if(now-lastSync>=10000)sync(!!current);return;}
    if(current&&now-lastWrite>=renewMs)sync(true);
    else if(now-lastSync>=(readers.size?renewMs:fallbackMs))sync();
  }
  function interaction(e){
    const target=e.target;
    if(!target?.closest||target.closest('#working-dialog, #found-by-dialog, [data-step-away], [data-jump-found-buyer], [data-buyer-expand-key], [data-buyer-insights], #close-mobile-order-detail, #clear-selection'))return;
    if(target.closest('#payment-tab')){release();return;}
    const card=target.closest('.buyer-order-card[data-buyer-key]');
    if(card&&target.closest('button,input,select,textarea,summary,.buyer-line-btn')){
      activate(card.dataset.buyerKey);
    }else if(target.closest('#fulfillment-workflow, #worker-no-inventory-modal, #bundle-review-modal, #item-confirm-modal')&&state.selectedLine){
      activate(getBuyerKey(state.selectedLine));
    }else if(current&&target.closest('dialog[open],.packing-modal:not(.hidden),#bag-scan-found')){
      lastAction=Date.now();
    }
  }
  function start(){
    if(tabId||!state.user?.id)return;
    tabId=crypto.randomUUID();
    setupDirectory();
    document.addEventListener('click',interaction,true);
    document.addEventListener('input',interaction,true);
    document.getElementById('order-status-filter')?.addEventListener('change',()=>release());
    window.OGOrderLiveUpdates?.subscribe(supabase,change=>{
      if(change.kind!=='batch_activity'&&change.kind!=='reconnected')return;
      clearTimeout(timer);timer=setTimeout(()=>sync(change.kind==='reconnected'&&!!current),150);
    });
    const resume=()=>{
      if(document.hidden)return;
      paused=false;
      if(current&&Date.now()-lastAction>=idleMs)release();
      else sync(!!current);
    };
    window.addEventListener('pagehide',()=>{paused=true;release();});
    window.addEventListener('pageshow',e=>{if(e.persisted)resume();});
    window.addEventListener('online',resume);
    document.addEventListener('visibilitychange',resume);
    window.setInterval(tick,5000);
    sync();
  }
  window.OGPendingBatches={start,activate,release,jump,paintCard,reconcile,openLinkedBatch,refreshDirectory};
})();
