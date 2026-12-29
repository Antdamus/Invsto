/* Explicit blockers decide the work queue; ordinary customer tasks remain notes. */
(() => {
  const records = new Map(), known = new Set();
  let view = 'ready', watchFilter = '', showAllBuyerLines = false, failure = '', generation = 0, started = false, timer, filterRows = [];
  let dialog, context, requestId, saving = false, dialogRun = 0;
  let notice, undoEntry = null, undoBusy = false;
  const esc = value => escapeHtml(String(value ?? ''));
  const openRows = rows => rows.filter(isOpenOrderLine);
  const forBuyer = key => [...records.values()].filter(b => b.buyer_key === key);
  const active = key => forBuyer(key).filter(b => b.active);
  const cglFor = id => [...records.values()].find(b => b.kind === 'cgl' && b.line_ids.includes(id));
  const pendingCgl = key => active(key).filter(b => b.kind === 'cgl');
  // Older CGL holds have a generic reason and no watch identifier.
  const cglPrefix = 'Pending CGL · ';
  const watchDetails = id => window.OGOrderWatches?.details?.(id);
  const hasPhotos = id => Boolean(watchDetails(id)?.watch_photo_paths?.length);
  function savedNumber(id) {
    const w=watchDetails(id);
    return [w?.watch_model&&'Model number '+w.watch_model,w?.watch_serial&&'Serial number '+w.watch_serial].filter(Boolean).join(' · ');
  }
  function cglReference(b) {
    const value=b?.reason?.startsWith(cglPrefix)?b.reason.slice(cglPrefix.length):'';
    return value&&value!=='Serial number not visible'?value:savedNumber(b.line_ids[0]);
  }
  const compactNumber = value => value.toUpperCase().replace(/[^A-Z0-9]/g,'');
  let cglMatches = null;
  function matchingCglLines(term) {
    const needle=compactNumber(term), ids=new Set();
    if(!needle||failure)return ids;
    for(const b of records.values()){
      if(b.kind!=='cgl'||!b.active)continue;
      // Search each saved value separately, never its label or the boundary between fields.
      const fields=cglReference(b).split(' · ');
      if(fields.some(field=>compactNumber(field.replace(/^(Model|Serial) number /,'')).includes(needle))){
        for(const id of b.line_ids)ids.add(id);
      }
    }
    return ids;
  }
  function watchNumberMarkup(b) {
    const reference=cglReference(b);
    if(!reference)return window.OGWatchDetails?.photoButton(b.line_ids[0])||'';
    const tag=cglMatches?.has(b.line_ids[0])?'mark':'span';
    return `<${tag} class="pending-cgl-reference">${esc(reference)}</${tag}>`;
  }
  const missingWatches = key => active(key).filter(b => b.kind === 'watch_missing');
  const missingBoxes = key => active(key).filter(b => b.kind === 'box_missing');
  const boxesByLine = new Map(), remakesByLine = new Map();
  const remakeFor = id => remakesByLine.get(id);
  const boxFor = id => boxesByLine.get(id);
  const missingFor = id => [...records.values()].find(b => b.kind === 'watch_missing' && b.active && b.line_ids.includes(id));
  const pendingCancellations = key => active(key).filter(b => b.kind === 'pending_cancel');
  const cancellationFor = id => [...records.values()].find(b => b.kind === 'pending_cancel' && b.active && b.line_ids.includes(id));
  const isNotFound = row => isOpenOrderLine(row) && row.item_search?.is_missing === true;
  const isKnown = key => known.has(key);
  const $ = id => document.getElementById(id);
  const stamp = value => formatDate(value);
  function showNotice(text, entry=null, error=false) {
    if(!notice){
      notice=document.createElement('aside');notice.className='pending-work-notice';notice.setAttribute('aria-label','Waiting update');
      notice.innerHTML='<p role="status" aria-live="polite"></p><button type="button" data-work-undo>Undo</button><button type="button" data-work-dismiss aria-label="Dismiss waiting update">×</button>';
      document.body.append(notice);
      notice.querySelector('[data-work-undo]').onclick=undoLast;
      notice.querySelector('[data-work-dismiss]').onclick=()=>{if(!undoBusy){notice.hidden=true;undoEntry=null;}};
    }
    undoEntry=entry;notice.hidden=false;notice.classList.toggle('is-error',error);
    notice.querySelector('p').textContent=text;
    notice.querySelector('[data-work-undo]').hidden=!entry;
    notice.querySelector('[data-work-undo]').disabled=undoBusy||saving;
    notice.querySelector('[data-work-dismiss]').disabled=undoBusy;
  }
  const removalMessage = key => active(key).length
    ? `Hold removed. This order is still Waiting on ${active(key).length} other ${active(key).length===1?'requirement':'requirements'}.`
    : 'Removed from Waiting. The order is back in Ready to work.';
  async function undoLast() {
    if(!undoEntry||undoBusy||saving)return;
    const entry=undoEntry;undoBusy=true;showNotice('Undoing the last waiting change…',entry);
    try{
      // Use the original revision. Never undo a later change by another employee.
      const reason='Added to Waiting by mistake — undone by staff';
      const result=entry.kind==='cgl'
        ? await supabase.rpc('confirm_pending_cgl',{_id:entry.id,_expected_revision:entry.revision,_correction_reason:reason})
        : await supabase.rpc('release_pending_order_work',{_id:entry.id,_expected_revision:entry.revision,_reason:reason});
      if(result.error)throw result.error;
      await load();
      showNotice(failure?'Undone, but the queue could not refresh. Use Retry to check its status.':removalMessage(entry.key));
      if(dialog?.open)await renderExisting();
    }catch(error){
      const changed=error.code==='40001';
      showNotice(changed?'This hold changed after you added it. Open Manage waiting to review it.':error.message||'Could not undo. Try again.',changed?null:entry,true);
    }finally{
      undoBusy=false;notice.querySelectorAll('button').forEach(button=>button.disabled=false);
    }
  }
  function reset() { generation++; records.clear(); boxesByLine.clear(); remakesByLine.clear(); known.clear(); failure = ''; filterRows = []; }
  function snapshot() { return JSON.stringify([...records.values()].sort((a,b) => a.id.localeCompare(b.id))); }
  async function load(rows = state.orders, {paint = true} = {}) {
    const run = ++generation, before = snapshot(), previous = new Map([...records].map(([id,b])=>[id,{key:b.buyer_key,value:JSON.stringify(b)}])), beforeKnown = [...known].sort().join(), beforeFailure = failure;
    const ids = [...new Set(openRows(rows).map(r => r.id))], next = new Map(), loaded = new Set();
    try {
      for (let i=0;i<ids.length;i+=250) {
        const batch=ids.slice(i,i+250);
        for(let offset=0;;offset+=500) {
          const {data,error}=await supabase.rpc('list_pending_order_work',{_line_ids:batch}).range(offset,offset+499);
          if(error)throw error;
          for(const b of data||[])next.set(b.id,b);
          if(!data||data.length<500)break;
        }
        rows.filter(r=>batch.includes(r.id)).forEach(r=>loaded.add(getBuyerKey(r)));
      }
      if(run!==generation)return;
      records.clear();boxesByLine.clear();remakesByLine.clear();
      for(const [id,b] of next){
        records.set(id,b);
        if(b.kind==='box_missing'&&b.active)for(const lineId of b.line_ids)boxesByLine.set(lineId,b);
        if(b.kind==='cgl_remake'&&b.active)for(const lineId of b.line_ids)remakesByLine.set(lineId,b);
      }
      known.clear();loaded.forEach(key=>known.add(key));failure='';
    } catch(error) {
      if(run!==generation)return;
      // Never present an unverified buyer as ready after a failed refresh.
      known.clear();failure='Waiting status could not be checked. Retry before completing an order.';
      console.warn('Pending work refresh failed',error);
    }
    if(before!==snapshot()){
      const changed=new Set();
      for(const [id,b] of records)if(previous.get(id)?.value!==JSON.stringify(b))changed.add(b.buyer_key);
      for(const [id,b] of previous)if(!records.has(id))changed.add(b.key);
      for(const row of rows)if(changed.has(getBuyerKey(row))){state.customerTaskNotes?.delete(getBuyerKey(row));state.sharedOrderNoteHistory?.delete(row.order_id);}
    }
    if(paint&&(before!==snapshot()||beforeKnown!==[...known].sort().join()||beforeFailure!==failure))refreshView();
  }
  function refreshView() {
    const anchors=[...document.querySelectorAll('.buyer-order-card')].map(el=>({key:el.dataset.buyerKey,top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom})).filter(r=>r.bottom>140);
    applyOrderFilters();
    let tries=0;
    const restore=()=>{
      const cards=[...document.querySelectorAll('.buyer-order-card')];
      for(const anchor of anchors){const card=cards.find(el=>el.dataset.buyerKey===anchor.key);if(card){window.scrollBy(0,card.getBoundingClientRect().top-anchor.top);return;}}
      if(anchors.length&&++tries<20)requestAnimationFrame(restore);
    };
    requestAnimationFrame(restore);
  }
  function isSearch() {
    return Boolean($('order-search')?.value.trim() || state.selectedLiveLot || state.ebayLaunchBuyerKeys?.size || state.ebayLaunchOrderNumbers?.size);
  }
  function filter(rows) {
    filterRows=rows;
    const groups=groupLinesByBuyer(rows), history=$('order-status-filter')?.value==='fulfilled';
    const searching=isSearch();
    const itemFilter=history||searching?'':watchFilter, workView=history||searching?'all':view;
    const photoOnly=itemFilter==='photo'||itemFilter==='cgl-photo';
    const cglOnly=itemFilter==='cgl'||itemFilter==='cgl-photo';
    const photoMatch=row=>isOpenOrderLine(row)&&hasPhotos(row.id)&&(!cglOnly||cglFor(row.id)?.active);
    const lookup=$('pending-cgl-lookup'),input=$('pending-cgl-search');
    if(lookup)lookup.hidden=itemFilter!=='cgl';
    if(input&&itemFilter!=='cgl')input.value='';
    const query=input?.value.trim();
    cglMatches=query?matchingCglLines(query):null;
    const matchesCgl=row=>isOpenOrderLine(row)&&cglMatches.has(row.id);
    const brand=itemFilter.startsWith('brand:')?itemFilter.slice(6):'';
    window.OGOrderWatches?.counters?.(brand);
    const matchesBrand=row=>window.OGOrderWatches?.matches?.(row,brand);
    const lineOnly=photoOnly||['not-found','missing','boxes','remake'].includes(itemFilter);
    const matchesLine=row=>{
      if(!isOpenOrderLine(row))return false;
      if(photoOnly)return photoMatch(row);
      if(itemFilter==='not-found')return isNotFound(row);
      if(itemFilter==='remake')return Boolean(remakeFor(row.id));
      return Boolean(itemFilter==='boxes'?boxFor(row.id):missingFor(row.id));
    };
    const matchesItem=g=>{
      if(!itemFilter)return true;
      if(cglMatches)return g.lines.some(matchesCgl);
      if(brand)return g.lines.some(matchesBrand);
      if(itemFilter==='missing')return missingWatches(g.key).length>0;
      if(lineOnly)return g.lines.some(matchesLine);
      return (itemFilter==='cgl'?pendingCgl(g.key):pendingCancellations(g.key)).length>0;
    };
    const matchesView=g=>workView==='all'||(isKnown(g.key)&&(workView==='waiting')===Boolean(active(g.key).length));
    // Each set of counts applies the other filter, so it describes the buyers/items
    // that choosing that button will show instead of the unfiltered queue.
    const matching=groups.filter(matchesItem), visible=matching.filter(matchesView);
    const counts={ready:0,waiting:0,all:matching.length,cgl:0,missing:0,boxes:0,remake:0,cancel:0,'not-found':0,checking:0};
    for(const g of matching){
      if(!g.lines.some(isOpenOrderLine))continue;
      if(!isKnown(g.key))counts.checking++;
      else counts[active(g.key).length?'waiting':'ready']++;
    }
    const workUnknown=groups.some(g=>g.lines.some(isOpenOrderLine)&&!isKnown(g.key));
    const itemUnknown=Boolean(itemFilter&&!brand&&itemFilter!=='not-found'&&workUnknown);
    for(const g of groups){
      if(!matchesView(g))continue;
      if(!g.lines.some(isOpenOrderLine))continue;
      counts.cgl+=cglMatches?g.lines.filter(matchesCgl).length:pendingCgl(g.key).length;
      counts.missing+=missingWatches(g.key).length;
      counts.boxes+=g.lines.filter(row=>isOpenOrderLine(row)&&boxFor(row.id)).length;
      counts.remake+=g.lines.filter(row=>isOpenOrderLine(row)&&remakeFor(row.id)).length;
      counts.cancel+=pendingCancellations(g.key).length;
      counts['not-found']+=g.lines.filter(isNotFound).length;
    }
    document.querySelectorAll('[data-work-view]').forEach(b=>{
      b.setAttribute('aria-pressed',String(!searching&&b.dataset.workView===view));b.disabled=history||searching;
      const counter=b.querySelector('[data-work-count]');if(counter)counter.textContent=itemUnknown||(counts.checking&&b.dataset.workView!=='all')?'…':String(counts[b.dataset.workView]);
    });
    // Selecting Remake opens Waiting, even from the default Ready view.
    if(workView==='ready'&&itemFilter!=='remake')counts.remake=rows.filter(row=>isOpenOrderLine(row)&&remakeFor(row.id)).length;
    // The photo shortcut opens All by default. Once active, count only matching visible lines.
    const photoCount=(photoOnly?visible:groups).reduce((total,g)=>total+g.lines.filter(photoMatch).length,0);
    const photoButton=$('pending-work-photo');
    if(photoButton){
      photoButton.disabled=history||searching;
      photoButton.setAttribute('aria-pressed',String(photoOnly));
      photoButton.querySelector('span').textContent=workUnknown?'…':String(photoCount);
    }
    for(const kind of ['cgl','remake','missing','boxes','cancel','not-found']){
      const button=$(`pending-work-${kind}`);
      if(button){button.setAttribute('aria-pressed',String(kind==='cgl'?cglOnly:!searching&&watchFilter===kind));button.disabled=history||searching;button.querySelector('span').textContent=workUnknown&&(kind!=='not-found'||workView!=='all')?'…':String(counts[kind]);}
    }
    for(const id of ['summary-cancel-button','phone-summary-cancel-button'])$(id)?.setAttribute('aria-pressed',String(!history&&!searching&&watchFilter==='cancel'));
    for(const id of ['summary-boxes-button','phone-summary-boxes-button'])$(id)?.setAttribute('aria-pressed',String(!history&&!searching&&watchFilter==='boxes'));
    for(const id of ['summary-remake-button','phone-summary-remake-button'])$(id)?.setAttribute('aria-pressed',String(!history&&!searching&&watchFilter==='remake'));
    for(const id of ['summary-not-found-button','phone-summary-not-found-button'])$(id)?.setAttribute('aria-pressed',String(!history&&!searching&&watchFilter==='not-found'));
    if(lookup&&!lookup.hidden){
      $('pending-cgl-clear').hidden=!input.value;
      $('pending-cgl-results').textContent=failure?'CGL details unavailable. Retry the status check.':workUnknown?'Checking pending CGLs…'
        :!query?'Enter all or part of a saved model or serial number.'
        :!counts.cgl?'No matching watches in this view.'
        :`${counts.cgl} matching ${counts.cgl===1?'watch':'watches'} · ${visible.length} ${visible.length===1?'buyer':'buyers'}`;
    }
    const showAll=$('pending-work-show-all');
    const boxesOnly=itemFilter==='boxes';
    const lineLabel=photoOnly?'watches identified by photo':itemFilter==='remake'?'items needing a CGL remake':boxesOnly?'lines missing a box':'missing order lines';
    const itemName=itemFilter==='remake'?'CGL remake':boxesOnly?'missing box':'missing item line';
    const countLabel=photoOnly?(photoCount===1?'watch identified by photo':'watches identified by photo'):counts[itemFilter]===1?itemName:itemName+(boxesOnly?'es':'s');
    if(showAll){showAll.hidden=!lineOnly;showAll.setAttribute('aria-pressed',String(showAllBuyerLines));showAll.textContent=showAllBuyerLines?'Show only '+lineLabel:'Show all buyer order lines';}
    const help=$('pending-work-status');
    if(help){help.innerHTML=failure?`${esc(failure)} <button type="button" data-work-retry>Retry</button>`
      :history?'Completed orders are shown here.':searching?'Search and scans include ready and waiting orders.':counts.checking||itemUnknown?'Checking which orders are ready…':lineOnly?`Showing ${visible.length} ${visible.length===1?'buyer':'buyers'} with ${photoOnly?photoCount:counts[itemFilter]} ${countLabel}. ${showAllBuyerLines?'All their order lines are included.':'Only '+lineLabel+' are shown.'} Ready, Waiting and All count matching buyers.`:'Buyer counts match the selected item filter; item counts match the selected work status. Click the selected item filter again to clear it.';}
    if(history||searching)return rows;
    const keys=new Set(visible.map(g=>g.key));
    return rows.filter(r=>keys.has(getBuyerKey(r))&&(!brand||matchesBrand(r))&&(!lineOnly||showAllBuyerLines||matchesLine(r)));
  }
  function watchDetailsChanged() {
    if(watchFilter==='photo'||watchFilter==='cgl-photo'||watchFilter==='cgl'||isSearch())refreshView();
    else filter(filterRows);
  }
  function itemSearchChanged() {
    // The existing item-search stream supplies changes; no extra reads or writes.
    notFoundCounts();
    if(watchFilter==='not-found'&&!isSearch())refreshView();
    else filter(filterRows);
  }
  function notFoundCounts() {
    const count=$('order-status-filter')?.value==='fulfilled'?'—':String(state.orders.filter(isNotFound).length);
    for(const id of ['summary-not-found','phone-summary-not-found']){const el=$(id);if(el&&el.textContent!==count)el.textContent=count;}
  }
  function summaryCounts() {
    notFoundCounts();
    const groups=groupLinesByBuyer(openRows(state.orders));
    for(const name of ['all','overdue','today','tomorrow']){
      const matching=groups.filter(g=>name==='all'||g.lines.some(l=>getOrderUrgency(l.order?.ship_by_date)?.level===name));
      const host=document.querySelector(`[data-work-summary="${name}"]`);if(!host)continue;
      const ready=matching.filter(g=>isKnown(g.key)&&!active(g.key).length).length;
      const waiting=matching.filter(g=>isKnown(g.key)&&active(g.key).length).length;
      host.innerHTML=matching.some(g=>!isKnown(g.key))?'Checking work status…':`<button type="button" data-work-summary-view="ready" data-work-due="${name}">${ready} ready</button><span> · </span><button type="button" data-work-summary-view="waiting" data-work-due="${name}">${waiting} waiting</button>`;
    }
    const total=$('summary-pending-cgl');if(total)total.textContent=groups.some(g=>!isKnown(g.key))?'…':String(groups.reduce((n,g)=>n+pendingCgl(g.key).length,0));
    const missing=$('summary-missing-watches');if(missing)missing.textContent=groups.some(g=>!isKnown(g.key))?'…':String(groups.reduce((n,g)=>n+missingWatches(g.key).length,0));
    const remakes=$('order-status-filter')?.value==='fulfilled'?'—':groups.some(g=>!isKnown(g.key))?'…':String(openRows(state.orders).filter(row=>remakeFor(row.id)).length);
    for(const id of ['summary-cgl-remake','phone-summary-cgl-remake']){const el=$(id);if(el&&el.textContent!==remakes)el.textContent=remakes;}
    const boxes=$('order-status-filter')?.value==='fulfilled'?'—':groups.some(g=>!isKnown(g.key))?'…':String(groups.reduce((n,g)=>n+missingBoxes(g.key).length,0));
    for(const id of ['summary-missing-boxes','phone-summary-missing-boxes']){const el=$(id);if(el&&el.textContent!==boxes)el.textContent=boxes;}
    const cancellations=$('order-status-filter')?.value==='fulfilled'?'—':groups.some(g=>!isKnown(g.key))?'…':String(groups.reduce((n,g)=>n+pendingCancellations(g.key).length,0));
    for(const id of ['summary-pending-cancel','phone-summary-pending-cancel']){const el=$(id);if(el&&el.textContent!==cancellations)el.textContent=cancellations;}
  }
  function control(group) {
    if(!group.lines.some(isOpenOrderLine))return '';
    return `<button type="button" class="buyer-card-expand-btn pending-work-action" data-work-buyer="${esc(group.key)}" ${isKnown(group.key)?'':'disabled'}>${!isKnown(group.key)?'Checking work…':active(group.key).length?'Manage waiting':'Set as waiting'}</button>`;
  }
  function summary(group) {
    const blockers=active(group.key);
    const photosOnly=(watchFilter==='photo'||watchFilter==='cgl-photo')&&!isSearch();
    const identified=photosOnly?group.lines.filter(row=>isOpenOrderLine(row)&&hasPhotos(row.id)&&!cglFor(row.id)?.active)
      .map(row=>`<p>${esc(row.order?.order_number||row.item_title||'Watch')} · ${window.OGWatchDetails.photoButton(row.id)}</p>`).join(''):'';
    if(!blockers.length)return identified?`<div class="pending-work-summary">${identified}</div>`:'';
    const certificates=blockers.filter(b=>b.kind==='cgl');
    const cgl=certificates.length;
    const references=identified+certificates.map(b=>{
      if(photosOnly&&!group.lines.some(row=>b.line_ids.includes(row.id)))return '';
      const reference=watchNumberMarkup(b);if(!reference)return '';
      const row=state.orders.find(r=>b.line_ids.includes(r.id));
      return `<p>Pending CGL · ${esc(row?.order?.order_number||row?.item_title||'Watch')} · ${reference}</p>`;
    }).join('');
    const missing=blockers.filter(b=>b.kind==='watch_missing').length;
    const boxes=missingBoxes(group.key).length;
    const remakes=blockers.filter(b=>b.kind==='cgl_remake');
    const remakeSummary=remakes.length?`<button type="button" data-work-buyer="${esc(group.key)}">CGL remake · ${remakes.length} ${remakes.length===1?'item':'items'}</button>`:'';
    const remakeReasons=remakes.map(b=>{
      const row=state.orders.find(r=>b.line_ids.includes(r.id));
      const order=row?.order?.order_number;
      return `<p class="remake-reason">${esc(order||'CGL remake')} · ${esc(b.reason)}</p>`;
    }).join('');
    const cancellations=blockers.filter(b=>b.kind==='pending_cancel').length;
    const ordinary=blockers.filter(b=>!['cgl','watch_missing','box_missing','cgl_remake','pending_cancel'].includes(b.kind));
    return `<div class="pending-work-summary" role="note"><div class="pending-work-badges"><strong>Waiting</strong>${remakeSummary}${cancellations?`<button type="button" class="pending-cancel-badge" data-work-buyer="${esc(group.key)}">Pending to cancel · ${cancellations} ${cancellations===1?'item':'items'}</button>`:''}${boxes?`<button type="button" class="missing-watch-badge" data-work-buyer="${esc(group.key)}">Missing ${boxes===1?"box":"boxes"} · ${boxes} ${boxes===1?"item":"items"}</button>`:""}${missing?`<button type="button" class="missing-watch-badge" data-work-buyer="${esc(group.key)}">Watch missing · ${missing} ${missing===1?'item':'items'}</button>`:''}${cgl?`<button type="button" data-work-buyer="${esc(group.key)}">Pending CGL · ${cgl} ${cgl===1?'item':'items'}</button>`:''}${ordinary.length?`<span>${ordinary.length} ${ordinary.length===1?'blocker':'blockers'}</span>`:''}</div>${references}${remakeReasons}${ordinary.slice(0,2).map(b=>`<p>${esc(b.reason)} <small>${esc(b.assignee)} · Since ${esc(stamp(b.created_at))}${b.task_id?` · <a href="team-tasks.html?taskId=${encodeURIComponent(b.task_id)}">Open task</a>`:''}</small></p>`).join('')}${ordinary.length>2?`<button type="button" data-work-buyer="${esc(group.key)}">View all ${ordinary.length} blockers</button>`:''}</div>`;
  }
  function line(row, {watchOnly=false, cancellationOnly=false} = {}) {
    if(!isOpenOrderLine(row))return '';
    const cgl=cglFor(row.id),missing=missingFor(row.id),cancellation=cancellationFor(row.id);
    const disabled=isKnown(getBuyerKey(row))?'':'disabled';
    const cancel=watchOnly?'':`<button type="button" class="line-cgl-toggle line-cancel-toggle ${cancellation?'is-pending-cancel':''}" ${cancellation?'data-work-cancel-clear':'data-work-cancel-add'}="${esc(row.id)}" aria-pressed="${Boolean(cancellation)}" title="${cancellation?'Clear this reminder and keep the order open':'Mark for cancellation and move this buyer’s package to Waiting'}" ${disabled}>${cancellation?'Pending to cancel · Clear':'Pending to cancel'}</button>`;
    if(cancellationOnly)return cancel;
    const box=boxFor(row.id);
    const boxControl=box
      ? `<span class="missing-watch-badge">Missing box</span><button type="button" class="line-cgl-toggle line-box-found" data-work-box-found="${esc(box.id)}" ${disabled}>Box found</button>`
      : `<button type="button" class="line-cgl-toggle line-missing-toggle" data-work-box-add="${esc(row.id)}" ${disabled}>Missing box</button>`;
    const remake=remakeFor(row.id);
    const remakeControl=remake
      ? `<span class="remake-reason"><strong>CGL remake</strong> · ${esc(remake.reason)}</span><button type="button" class="line-cgl-toggle line-box-found" data-work-remake-done="${esc(remake.id)}" ${disabled}>Remake complete</button>`
      : `<button type="button" class="line-cgl-toggle" data-work-remake-add="${esc(row.id)}" aria-haspopup="dialog" ${disabled}>CGL remake</button>`;
    if(!cgl&&!missing&&!window.OGOrderWatches?.marked(row.id))return remakeControl+boxControl+cancel;
    const certificate=cgl
      ? `<button type="button" class="line-cgl-toggle ${cgl.active?'is-pending':'is-confirmed'}" data-work-cgl-manage="${esc(row.id)}">${cgl.active?'Pending CGL':remake?'Previous CGL confirmed':'CGL confirmed'}</button>`+
        (cgl.active?watchNumberMarkup(cgl):'')
      : `<button type="button" class="line-cgl-toggle" data-work-cgl-add="${esc(row.id)}" aria-haspopup="dialog" ${disabled}>Set Pending CGL</button>`;
    const number=savedNumber(row.id);
    const identity=cgl?.active?'':number?`<span class="pending-cgl-reference">${esc(number)}</span>`:window.OGWatchDetails?.photoButton(row.id)||'';
    return certificate+identity+`<button type="button" class="line-cgl-toggle line-missing-toggle ${missing?'is-missing':''}" ${missing?'data-work-missing-manage':'data-work-missing-add'}="${esc(row.id)}" ${disabled}>${missing?'Watch missing · Mark found':'Watch missing'}</button>`+remakeControl+boxControl+cancel;
  }
  function createDialog() {
    if(dialog)return;
    dialog=document.createElement('dialog');dialog.id='pending-work-dialog';dialog.className='pending-work-dialog';dialog.setAttribute('aria-labelledby','pending-work-title');
    dialog.innerHTML=`<header><div><small>ORDER PROCESSING</small><h2 id="pending-work-title">Waiting on follow-up</h2></div><button type="button" id="pending-work-close" aria-label="Close waiting details">×</button></header><p id="pending-work-buyer"></p><section id="pending-work-existing"></section><form id="pending-work-form"><label for="pending-work-task">What is holding this package?</label><select id="pending-work-task"><option value="">A waiting reason without a task</option></select><label for="pending-work-reason">Waiting reason</label><textarea id="pending-work-reason" maxlength="2000" rows="3" required placeholder="For example: waiting for the replacement clasp"></textarea><p class="pending-work-hint">A linked task clears this hold when it is fully resolved or accepted. Completing only your part keeps it waiting for review.</p><button type="submit" class="primary-btn" id="pending-work-save">Set as waiting</button></form><p id="pending-work-message" role="status" aria-live="polite"></p>`;
    document.body.append(dialog);
    $('pending-work-close').onclick=()=>{if(!saving)dialog.close();};
    dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
    dialog.addEventListener('close',()=>{dialogRun++;context=null;});
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    dialog.addEventListener('click',e=>{if(!e.target.closest('[data-certificate-line]'))e.stopPropagation();});
    $('pending-work-form').onsubmit=saveHold;
    $('pending-work-task').onchange=()=>{const o=$('pending-work-task').selectedOptions[0];if(o.value)$('pending-work-reason').value=o.dataset.reason||o.textContent;};
    $('pending-work-existing').onclick=event=>{
      const release=event.target.closest('[data-work-release]');if(release)void releaseHold(release.dataset.workRelease);
      const confirm=event.target.closest('[data-work-confirm]');if(confirm)void confirmCgl(confirm.dataset.workConfirm);
      const correction=event.target.closest('[data-work-correct]');if(correction)void correctCgl(correction.dataset.workCorrect);
      const found=event.target.closest('[data-work-found]');if(found)void markWatchFound(found.dataset.workFound);
    };
  }
  function message(text,error=false){$('pending-work-message').textContent=text;$('pending-work-message').classList.toggle('is-error',error);}
  function setBusy(value){saving=value;dialog?.querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=value);if(notice)notice.querySelector('[data-work-undo]').disabled=value||undoBusy;}
  async function show(key, {onlyCgl = null, onlyMissing = null} = {}) {
    createDialog();const group=groupLinesByBuyer(state.orders).find(g=>g.key===key);if(!group)return;
    context={group,onlyCgl,onlyMissing};requestId=crypto.randomUUID();const run=++dialogRun;
    $('pending-work-buyer').textContent=`${group.buyer} · ${openRows(group.lines).length} pending item lines`;
    $('pending-work-form').hidden=Boolean(onlyCgl||onlyMissing);$('pending-work-reason').value='';
    $('pending-work-task').innerHTML='<option value="">A waiting reason without a task</option>';
    $('pending-work-title').textContent=onlyCgl?'Watch certificate':onlyMissing?'Missing watch':'Waiting on follow-up';
    message('Loading waiting details…');dialog.showModal();
    await load(state.orders);
    if(run!==dialogRun)return;
    if(failure){message(failure,true);return;}
    await renderExisting(run);
    if(run!==dialogRun)return;
    message('');
    if(!onlyCgl&&!onlyMissing){try{
      // Fetch current choices; a task completed in another tab must not be offered.
      getGroupCustomerTaskKeys(group.lines).forEach(b=>state.customerTaskNotes.delete(b));
      const tasks=(await loadCustomerTaskNotes(group.lines)).flat();
      if(run!==dialogRun)return;
      $('pending-work-task').innerHTML='<option value="">A waiting reason without a task</option>'+tasks.map(t=>`<option value="${esc(`${t.source}:${t.id}`)}" data-reason="${esc(t.question||t.title)}">${esc(t.question||t.title)} — ${esc(t.assignee_name||t.assigned_to_email||'Unassigned')}</option>`).join('');
    }catch{if(run===dialogRun)message('Tasks could not be loaded. You can still enter a waiting reason.',true);}}
  }
  async function renderExisting(run=dialogRun) {
    if(!context)return;
    const entries=forBuyer(context.group.key).filter(b=>context.onlyCgl?b.kind==='cgl'&&b.line_ids.includes(context.onlyCgl):context.onlyMissing?b.kind==='watch_missing'&&b.active&&b.line_ids.includes(context.onlyMissing):b.active);
    $('pending-work-existing').innerHTML=entries.map(b=>{
      const row=state.orders.find(r=>b.line_ids.includes(r.id));
      if(b.kind==='cgl_remake')return `<article class="pending-work-entry"><h3>${esc(row?.item_title||'Order item')}</h3><strong>CGL remake</strong><p class="remake-reason">${esc(b.reason)}</p><p>${esc(row?.order?.order_number)} · ${esc(b.assignee)} · Since ${esc(stamp(b.created_at))}</p><button type="button" class="secondary-btn" data-certificate-line="${esc(row?.id)}" data-certificate-title="${esc(row?.item_title)}">Open / add certificate</button> <button type="button" class="primary-btn" data-work-remake-done="${esc(b.id)}">Remake complete</button></article>`;
      if(b.kind==='box_missing')return `<article class="pending-work-entry"><h3>${esc(row?.item_title||'Order item')}</h3><strong class="missing-watch-badge">Missing box</strong><p>${esc(row?.order?.order_number)} · ${esc(b.assignee)} · Since ${esc(stamp(b.created_at))}</p><p>Leave this item unchecked to ship other available items.</p><button type="button" class="primary-btn" data-work-box-found="${esc(b.id)}">Box found</button></article>`;
      if(b.kind==='pending_cancel')return `<article class="pending-work-entry"><h3>${esc(row?.item_title||'Order item')}</h3><strong class="pending-cancel-badge">Pending to cancel</strong><p>${esc(b.assignee)} · Since ${esc(stamp(b.created_at))}</p><p>This is a reminder; the order has not been cancelled. Use the normal Cancel action when ready.</p><button type="button" data-work-cancel-clear="${esc(row?.id)}">Clear cancellation marker</button></article>`;
      if(b.kind==='watch_missing')return `<article class="pending-work-entry"><h3>${esc(row?.item_title||'Watch')}</h3><strong class="missing-watch-badge">Watch missing</strong><p>${esc(b.assignee)} · Since ${esc(stamp(b.created_at))}</p><p>This watch stays in Waiting until it is found. Leave its line unchecked to complete and ship the available items as a partial order. Other requirements, including CGL, still apply.</p><label class="pending-work-check"><input type="checkbox" id="found-${esc(b.id)}">I have located and checked this watch.</label><button type="button" class="primary-btn" data-work-found="${esc(b.id)}">Mark watch found</button><details><summary>Marked missing by mistake</summary><label for="release-${esc(b.id)}">Correction reason</label><textarea id="release-${esc(b.id)}" rows="2" maxlength="2000"></textarea><button type="button" data-work-release="${esc(b.id)}">Remove missing marker</button></details></article>`;
      if(b.kind==='cgl')return `<article class="pending-work-entry"><h3>${esc(row?.item_title||'Watch')}</h3><strong>${b.active?'Pending CGL':'CGL confirmed'}</strong>${watchNumberMarkup(b)?`<p>${watchNumberMarkup(b)}</p>`:''}<p>A saved copy must match this watch before its package can be completed.</p><button type="button" class="secondary-btn" data-certificate-line="${esc(row?.id)}" data-certificate-title="${esc(row?.item_title)}">Open / add certificate</button><div data-work-certificates="${esc(b.id)}">Loading saved certificates…</div><details><summary>CGL is not required / marked by mistake</summary><label for="correct-${esc(b.id)}">Correction reason</label><textarea id="correct-${esc(b.id)}" rows="2" maxlength="2000"></textarea><button type="button" data-work-correct="${esc(b.id)}">Remove requirement</button></details></article>`;
      return `<article class="pending-work-entry"><strong>${esc(b.reason)}</strong><p>${esc(b.assignee)} · Since ${esc(stamp(b.created_at))}</p>${b.task_id?`<a href="team-tasks.html?taskId=${encodeURIComponent(b.task_id)}">Open linked task</a><p class="pending-work-hint">Removing this hold leaves the task open.</p>`:''}<p class="pending-work-hint">Resolved or sent here by mistake? Remove this hold. Other requirements will still apply.</p><label for="release-${esc(b.id)}">Reason for removing (optional)</label><textarea id="release-${esc(b.id)}" rows="2" maxlength="2000" placeholder="For example: sent to Waiting by mistake"></textarea><button type="button" data-work-release="${esc(b.id)}">Remove from waiting</button></article>`;
    }).join('')||'<p class="pending-work-hint">No active blockers for this buyer.</p>';
    for(const b of entries.filter(b=>b.kind==='cgl')) {
      try{
        const {data,error}=await supabase.from('ebay_order_line_certificates').select('id,report_number,watch_serial,created_at').in('order_line_id',b.line_ids).is('voided_at',null).order('created_at',{ascending:false});if(error)throw error;
        if(run!==dialogRun)return;
        const host=dialog.querySelector(`[data-work-certificates="${b.id}"]`);if(!host)continue;
        host.innerHTML=!b.active?'<p class="pending-work-hint">Certificate confirmed. If it is marked incorrect, this requirement reopens automatically.</p>':data?.length?`<label for="certificate-${b.id}">Saved certificate</label><select id="certificate-${b.id}">${data.map(c=>`<option value="${esc(c.id)}">${esc(c.report_number||'Certificate copy')}${c.watch_serial?` · Serial ${esc(c.watch_serial)}`:''} · ${esc(stamp(c.created_at))}</option>`).join('')}</select><label class="pending-work-check"><input type="checkbox" id="verified-${b.id}">I checked that this certificate belongs to this watch.</label><button type="button" class="primary-btn" data-work-confirm="${b.id}">Confirm certificate</button>`:'<p class="pending-work-hint">Add a PDF or photo copy first, then return here to confirm it.</p>';
      }catch{if(run===dialogRun){const host=dialog.querySelector(`[data-work-certificates="${b.id}"]`);if(host)host.textContent='Could not load saved certificates. Close and reopen to retry.';}}
    }
  }
  async function mutate(operation, success, close=false, undo=null) {
    if(saving)return;setBusy(true);message('Saving…');
    try{const {data,error,cancelled}=await operation();if(cancelled){message('');return;}if(error)throw error;
      if(undo&&data===undo.id)showNotice(`Moved to Waiting · ${undo.buyer}`,undo);
      await load();if(failure)throw Error('Saved, but the queue could not refresh. Retry the status check.');
      const text=typeof success==='function'?success():success;
      if(close){dialog.close();setStatus(text,'success');if(!undo)showNotice(text);}else{await renderExisting();message(text);}
    }catch(error){message(error.message||'Could not save. Retry.',true);}finally{setBusy(false);}
  }
  async function saveHold(event) {
    event.preventDefault();if(!context||saving)return;
    const reason=$('pending-work-reason').value.trim(),value=$('pending-work-task').value;
    if(!reason){message('Enter a waiting reason.',true);return;}
    const [source,id]=value.split(':');
    const undo={id:requestId,kind:value?'task':'manual',revision:1,key:context.group.key,buyer:context.group.buyer};
    await mutate(()=>supabase.rpc('create_pending_order_work',{_id:undo.id,_line_ids:openRows(context.group.lines).map(r=>r.id),_kind:undo.kind,_reason:reason,_task_source:source||null,_task_id:id||null}), 'Moved to Waiting.',true,undo);
  }
  async function releaseHold(id) {
    const b=records.get(id);if(!b)return;
    const ordinary=['manual','task'].includes(b.kind);
    const reason=$(`release-${id}`).value.trim()||(ordinary?'Waiting hold removed by staff — resolved or added by mistake':'');
    if(!reason){message('Enter the correction reason.',true);return;}
    await mutate(()=>supabase.rpc('release_pending_order_work',{_id:id,_expected_revision:b.revision,_reason:reason}),()=>removalMessage(b.buyer_key),ordinary);
  }
  async function confirmCgl(id) {
    const b=records.get(id);if(!b||!$(`verified-${id}`)?.checked){message('Check that the saved certificate belongs to this watch first.',true);return;}
    await mutate(()=>supabase.rpc('confirm_pending_cgl',{_id:id,_expected_revision:b.revision,_certificate_id:$(`certificate-${id}`).value}),'Certificate confirmed. Any other blockers still apply.');
  }
  async function markWatchFound(id) {
    const b=records.get(id);if(!b||!$(`found-${id}`)?.checked){message('Confirm that you located and checked this watch first.',true);return;}
    const row=state.orders.find(r=>r.id===b.line_ids[0]);if(!row)return;
    await mutate(async()=>{
      const saved=await window.OGWatchDetails.run(row,'watch_found',{_work_id:id,_revision:b.revision});
      return {cancelled:!saved};
    },'Watch marked found. Any other blockers still apply.',Boolean(context.onlyMissing));
  }
  async function correctCgl(id) {
    const b=records.get(id),reason=$(`correct-${id}`).value.trim();if(!b||!reason){message('Enter why CGL is not required.',true);return;}
    await mutate(()=>supabase.rpc('confirm_pending_cgl',{_id:id,_expected_revision:b.revision,_correction_reason:reason}),'CGL requirement removed; the correction is saved in history.');
  }
  async function openCglRequest(lineId,kind) {
    const row=state.orders.find(r=>r.id===lineId);
    const remake=kind==='cgl_remake';
    if(!row||!isOpenOrderLine(row)||!isKnown(getBuyerKey(row))||(remake?remakeFor(lineId):cglFor(lineId)))return;
    if(saving||undoBusy)return;
    const id=crypto.randomUUID(),buyer=getBuyerLabel(row),label=remake?'CGL remake':'Pending CGL';
    async function finish(data){
      await load();
      if(data!==id){
        showNotice(remake?'A teammate already requested this remake. The original reason is still saved.':'This watch already has a CGL requirement. Your entry was not saved. Open Pending CGL to review it.');
      }else if(failure){
        showNotice('Request saved. Retry the status check to refresh the list.',null,true);
      }else{
        showNotice(`${label} saved · ${buyer}`,{id,kind,revision:1,key:getBuyerKey(row),buyer});
        setStatus(`${label} saved. This item is waiting.`,'success');
      }
    }
    if(!remake){
      setBusy(true);
      try{
        const saved=await window.OGWatchDetails.run(row,'cgl',{_work_id:id});
        if(saved)await finish(saved.work_id);
      }catch(error){showNotice(error.message||'Could not set Pending CGL.',null,true);}
      finally{setBusy(false);}
      return;
    }
    const prefix='cgl-remake',picker=$(prefix+'-dialog'),form=$(prefix+'-form'),status=$(prefix+'-status');
    $(prefix+'-item').textContent=[buyer,row.order?.order_number,row.item_title].filter(Boolean).join(' · ');
    form.reset();form.hidden=true;status.textContent='';
    $(prefix+'-close').onclick=()=>picker.close();
    picker.oncancel=e=>{if(saving)e.preventDefault();};
    picker.onkeydown=e=>e.stopPropagation();
    async function save(reason) {
      if(saving||undoBusy||!picker.open)return;
      setBusy(true);status.textContent='Saving…';
      const controls=picker.querySelectorAll('button,input,textarea');
      controls.forEach(el=>el.disabled=true);
      try{
        const {data,error}=await supabase.rpc('create_pending_order_work',{
          _id:id,_line_ids:[lineId],_kind:kind,_reason:reason
        });
        if(error)throw error;
        picker.close();
        await finish(data);
      }catch(error){
        status.textContent=error.message||'Could not save. Try again.';
      }finally{
        controls.forEach(el=>el.disabled=false);setBusy(false);
      }
    }
    const quick=$('cgl-remake-bracelet'),other=$('cgl-remake-other'),note=$('cgl-remake-reason');
    other.setAttribute('aria-expanded','false');
    other.onclick=()=>{
      form.hidden=false;other.setAttribute('aria-expanded','true');
      note.focus();
    };
    quick.onclick=()=>void save('Bracelet changed during show');
    form.onsubmit=e=>{
      e.preventDefault();
      const text=note.value.trim();
      if(!text){status.textContent='Enter a reason.';note.focus();return;}
      void save('Other · '+text);
    };
    picker.showModal();
  }
  const lineHolds={
    pending_cancel:['Pending to cancel','Pending to cancel — cancellation not yet completed'],
    watch_missing:['Watch missing','Watch missing — locate before shipping'],
    box_missing:['Missing box','Missing box — locate before shipping']
  };
  async function addLineHold(id,button,kind) {
    const row=state.orders.find(r=>r.id===id);if(!row||button.disabled||saving)return;
    button.disabled=true;setBusy(true);
    const [label,reason]=lineHolds[kind];
    const undo={id:crypto.randomUUID(),kind,revision:1,key:getBuyerKey(row),buyer:getBuyerLabel(row)};
    try{const {data,error}=await supabase.rpc('create_pending_order_work',{_id:undo.id,_line_ids:[id],_kind:kind,_reason:reason});if(error)throw error;
      if(data===undo.id)showNotice(`${label} saved · ${undo.buyer}`,undo);
      await load();if(failure)throw Error('Saved, but the queue could not refresh. Retry the status check.');setStatus(`${label} saved. This buyer’s package is now Waiting.`,'success');
    }catch(error){setStatus(error.message||`Could not set ${label}.`,'error');button.disabled=false;}finally{setBusy(false);}
  }
  function clearCancellation(id,button) {
    return clearMarker(cancellationFor(id),button);
  }
  async function clearMarker(b,button) {
    if(!b||!b.active||button.disabled||saving)return;
    const box=b.kind==='box_missing';
    const remake=b.kind==='cgl_remake';
    if(!box&&!remake&&b.kind!=='pending_cancel')return;
    button.disabled=true;setBusy(true);
    try{
      const {error}=await supabase.rpc('release_pending_order_work',{_id:b.id,_expected_revision:b.revision,_reason:remake?'CGL remake complete':box?'Box found':'Pending-to-cancel marker cleared by staff'});
      if(error)throw error;
      await load();
      const text=failure?'Marker cleared, but the queue could not refresh. Use Retry to check its status.':`${remake?'CGL remake complete.':box?'Box found.':'Cancellation marker cleared.'} ${removalMessage(b.buyer_key)}`;
      showNotice(text);setStatus(text,failure?'error':'success');
      if(dialog?.open)await renderExisting();
    }catch(error){
      const text=error.code==='40001'?'This marker changed. Refresh the queue and try again.':error.message||'Could not clear the marker. Try again.';
      showNotice(text,null,true);setStatus(text,'error');button.disabled=false;
    }finally{setBusy(false);}
  }
  async function assertReady(rows) {
    await load(state.orders);
    if(failure)throw Error(failure);
    for(const row of rows){
      const key=getBuyerKey(row);
      if(!isKnown(key))throw Error('Waiting status has not loaded. Refresh Pending Orders.');
      const b=active(key).find(b=>!['watch_missing','box_missing','cgl_remake','cgl'].includes(b.kind)||b.line_ids.includes(row.id));
      if(b?.kind==='cgl')throw Error('Pending CGL. Leave this item unchecked or confirm its certificate before completing it.');
      if(b?.kind==='watch_missing')throw Error('Watch missing: leave this item unselected to ship the available items, or mark the watch found after checking it.');
      if(b?.kind==='box_missing')throw Error('Missing box. Leave this item unselected to ship the others, or select Box found once you have the box.');
      if(b?.kind==='cgl_remake')throw Error('CGL remake needed. Leave this item unchecked or complete the remake first.');
      if(b)throw Error(`Package is waiting: ${b.reason}. Open Manage waiting on the buyer summary.`);
    }
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(()=>{if(document.visibilityState!=='hidden')void load();},250);}
  async function showPendingItemFilter(kind) {
    const brand=kind.startsWith('brand:');
    view=kind==='not-found'||brand?'all':'waiting';watchFilter=kind;showAllBuyerLines=false;state.orderDueFilter='all';
    clearOrderSearch({apply:false});clearOrderCreatedDateFilter({apply:false});clearEbayLaunchFilter({apply:false});
    for(const id of ['buyer-refund-filter','buyer-refund-timing']){const el=$(id);if(el)el.value='all';}
    if(brand||kind==='remake')for(const id of ['pending-hold-reason','pending-hold-release-date']){const el=$(id);if(el)el.value='all';}
    if(state.selectedLiveLot){clearLiveLotSelection({render:false});renderLiveLotPanel();}
    const status=$('order-status-filter'),previous=status?.value;
    if(status)status.value='pending';
    if(previous==='fulfilled'||previous==='all')await loadOrders();
    else applyOrderFilters();
    const filterButton=$(`pending-work-${kind}`);
    filterButton?.closest('.pending-work-filters')?.scrollIntoView({block:'start',behavior:'smooth'});
    filterButton?.focus({preventScroll:true});
  }
  function start() {
    if(started)return;started=true;
    const search=$('pending-cgl-search');
    search?.addEventListener('input',()=>applyOrderFilters());
    $('pending-cgl-clear')?.addEventListener('click',()=>{
      search.value='';applyOrderFilters();search.focus();
    });
    document.addEventListener('click',event=>{
      const brandButton=event.target.closest('[data-watch-filter]');
      if(brandButton&&!brandButton.disabled){
        const kind='brand:'+brandButton.dataset.watchFilter;
        event.preventDefault();event.stopPropagation();
        if(watchFilter===kind&&!isSearch()){watchFilter='';applyOrderFilters();}
        else void showPendingItemFilter(kind);
        return;
      }
      const b=event.target.closest('[data-work-view],[data-work-summary-view],[data-work-buyer],[data-work-cgl-add],[data-work-cgl-manage],[data-work-remake-add],[data-work-remake-done],[data-work-box-add],[data-work-box-found],[data-work-missing-add],[data-work-missing-manage],[data-work-cancel-add],[data-work-cancel-clear],[data-work-retry],#pending-work-cgl,#pending-work-photo,#pending-work-missing,#pending-work-boxes,#pending-work-remake,#summary-remake-button,#phone-summary-remake-button,#summary-boxes-button,#phone-summary-boxes-button,#pending-work-cancel,#pending-work-not-found,#pending-work-show-all,#summary-cgl-button,#summary-missing-button,#summary-cancel-button,#phone-summary-cancel-button,#summary-not-found-button,#phone-summary-not-found-button');if(!b)return;
      event.preventDefault();event.stopPropagation();
      if(b.disabled||saving||undoBusy)return;
      if(b.id==='pending-work-show-all'){showAllBuyerLines=!showAllBuyerLines;applyOrderFilters();return;}
      if(b.hasAttribute('data-work-retry')){void load();return;}
      if(['summary-cancel-button','phone-summary-cancel-button'].includes(b.id)){void showPendingItemFilter('cancel');return;}
      if(['summary-not-found-button','phone-summary-not-found-button'].includes(b.id)){void showPendingItemFilter('not-found');return;}
      if(b.dataset.workCglAdd){openCglRequest(b.dataset.workCglAdd,'cgl');return;}
      if(['summary-boxes-button','phone-summary-boxes-button'].includes(b.id)){void showPendingItemFilter('boxes');return;}
      if(['summary-remake-button','phone-summary-remake-button'].includes(b.id)){void showPendingItemFilter('remake');return;}
      if(b.dataset.workRemakeAdd){openCglRequest(b.dataset.workRemakeAdd,'cgl_remake');return;}
      if(b.dataset.workRemakeDone){
        const request=records.get(b.dataset.workRemakeDone);
        if(request?.kind==='cgl_remake')void clearMarker(request,b);
        return;
      }
      if(b.dataset.workBoxAdd){void addLineHold(b.dataset.workBoxAdd,b,'box_missing');return;}
      if(b.dataset.workBoxFound){
        const box=records.get(b.dataset.workBoxFound);
        if(box?.kind==='box_missing')void clearMarker(box,b);
        return;
      }
      if(b.dataset.workMissingAdd){void addLineHold(b.dataset.workMissingAdd,b,'watch_missing');return;}
      if(b.dataset.workCancelAdd){void addLineHold(b.dataset.workCancelAdd,b,'pending_cancel');return;}
      if(b.dataset.workCancelClear){void clearCancellation(b.dataset.workCancelClear,b);return;}
      if(b.dataset.workMissingManage){const row=state.orders.find(r=>r.id===b.dataset.workMissingManage);if(row)void show(getBuyerKey(row),{onlyMissing:row.id});return;}
      if(b.dataset.workCglManage){const row=state.orders.find(r=>r.id===b.dataset.workCglManage);if(row)void show(getBuyerKey(row),{onlyCgl:row.id});return;}
      if(b.dataset.workBuyer){void show(b.dataset.workBuyer);return;}
      if(b.id==='pending-work-photo'){
        const withCgl=watchFilter==='cgl'||watchFilter==='cgl-photo';
        watchFilter=withCgl?(watchFilter==='cgl'?'cgl-photo':'cgl'):(watchFilter==='photo'?'':'photo');
        showAllBuyerLines=false;view=withCgl?'waiting':'all';
      }else if(b.id==='pending-work-cgl'&&(watchFilter==='photo'||watchFilter==='cgl-photo')){
        watchFilter=watchFilter==='photo'?'cgl-photo':'photo';
        showAllBuyerLines=false;view=watchFilter==='photo'?'all':'waiting';
      }else if(['pending-work-cgl','pending-work-missing','pending-work-boxes','pending-work-remake','pending-work-cancel','pending-work-not-found'].includes(b.id)){const kind=b.id.slice('pending-work-'.length);watchFilter=watchFilter===kind?'':kind;showAllBuyerLines=false;if(watchFilter)view=kind==='not-found'?'all':'waiting';}
      else if(['summary-cgl-button','summary-missing-button'].includes(b.id)){watchFilter=b.id==='summary-cgl-button'?'cgl':'missing';showAllBuyerLines=false;view='waiting';state.orderDueFilter='all';clearOrderSearch({apply:false});}
      else{view=b.dataset.workView||b.dataset.workSummaryView;if(b.dataset.workDue){watchFilter='';state.orderDueFilter=b.dataset.workDue;clearOrderSearch({apply:false});}}
      applyOrderFilters();
      if(b.id==='summary-cgl-button')$('pending-cgl-lookup')?.scrollIntoView({block:'center'});
    },true);
    window.OGOrderLiveUpdates?.subscribe(supabase,change=>{if(['work_blocker','reconnected'].includes(change.kind))schedule();});
    window.addEventListener('online',schedule);document.addEventListener('visibilitychange',schedule);
    window.addEventListener('order-certificate-changed',async()=>{await load();if(dialog?.open&&!saving)await renderExisting();});
    window.setInterval(schedule,60000);
  }
  const emptyMessage=()=>watchFilter==='not-found'&&!isSearch()?'No pending items are marked not found in this view.':failure?'Waiting status is unavailable. Use Retry above.':!known.size&&state.orders.some(isOpenOrderLine)?'Checking order work status…':['photo','cgl-photo'].includes(watchFilter)&&!isSearch()?'No watches identified by photo in this view.':cglMatches?'No pending CGLs match that model or serial number in this view.':view==='waiting'&&!isSearch()?watchFilter==='cancel'?'No order lines are pending to cancel in this view.':watchFilter==='remake'?'No items need a CGL remake in this view.':watchFilter==='boxes'?'No boxes are marked missing in this view.':watchFilter==='missing'?'No watches are marked missing in this view.':watchFilter==='cgl'?'No watches are waiting for CGL in this view.':'No orders are waiting in this view. Choose Ready to work to continue.':'No orders match this view.';
  window.OGPendingWork={reset,load,filter,matchingCglLines,summaryCounts,control,summary,line,start,watchDetailsChanged,assertReady,emptyMessage,itemSearchChanged,missingWatch:id=>Boolean(missingFor(id)),missingBox:id=>Boolean(boxFor(id)),missingCgl:id=>Boolean(cglFor(id)?.active),cglRemake:id=>Boolean(remakeFor(id))};
})();
