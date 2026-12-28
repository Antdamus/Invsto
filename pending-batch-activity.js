/* One live buyer batch per tab. These indicators never reserve or modify an order. */
(() => {
  'use strict';
  const idleMs=180000, renewMs=25000, fallbackMs=60000;
  let tabId, current=null, lastAction=0, lastSync=0, lastWrite=0, nextExpiry=Infinity;
  let readers=new Map(), pending=false, write=false, inFlight=null, retryWrite=false;
  let timer, disconnected=false, paused=false;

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
  }
  function receive(rows,now){
    readers=new Map();nextExpiry=Infinity;
    for(const row of rows){
      const until=now+Number(row.seconds_left)*1000;
      if(!row.buyer_key||!row.staff_id||!(until>now))continue;
      if(!readers.has(row.buyer_key))readers.set(row.buyer_key,new Map());
      const group=readers.get(row.buyer_key);
      if((group.get(row.staff_id)?.until||0)<until)group.set(row.staff_id,{name:row.staff_name,until});
      nextExpiry=Math.min(nextExpiry,until);
    }
    repaint();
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
    if(!target?.closest||target.closest('[data-step-away], [data-jump-found-buyer], [data-buyer-expand-key], [data-buyer-insights], #close-mobile-order-detail, #clear-selection'))return;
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
  window.OGPendingBatches={start,activate,release,jump,paintCard,reconcile};
})();
