/* An extra package belongs to completed eBay items. No sale, scan, stock or marketplace writes. */
(function () {
  'use strict';
  const bucket = 'ebay-extra-shipments';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const time = value => new Date(value).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
  const customer = item => [item.buyer_name, item.buyer_username].filter(Boolean).join(' · ') || 'Customer name unavailable';
  const numbers = items => [...new Set(items.map(i=>i.order_number))].join(', ');
  const status = row => row.status==='sent' ? 'Sent' : row.status==='cancelled' ? 'Cancelled' : row.tracking ? 'Ready to send' : 'Pending';
  const key = () => crypto.randomUUID();
  let db, user, dialog, queue, latest, dirty=false, saving=false, scene=0, release=()=>{};
  let history=false, offset=0, queueSeq=0, historySeq=0, checkoutSeq=0;

  async function checked(promise) {
    const {data,error}=await promise;
    if(error) throw error;
    return data;
  }
  const rpc = (fn,params) => checked(db.rpc(fn,params));
  const lookup = (ids,query='',buyer='') => rpc('find_extra_shipment_items',{_line_ids:ids,_query:query,_buyer:buyer});
  function links(items) {
    return items.map(i=>`<div class="xs-linked"><a target="_blank" rel="noopener"
      href="ebay-order-history.html?focusOrder=${encodeURIComponent(i.order_number)}&amp;focusLineId=${encodeURIComponent(i.line_id)}">${esc(i.order_number)} ↗</a>
      <span>${esc(i.title)}${i.item_number?' · '+esc(i.item_number):''}</span></div>`).join('');
  }
  function showError(error) {
    const area=$('xs-error');
    if(!area) return;
    area.textContent=error?.message||'Unable to load the shipment. Please try again.';
    area.scrollIntoView({block:'nearest'});
  }
  function leave() {
    if (saving || (dirty && !window.confirm('Discard unsaved changes to this shipment?'))) return;
    ++scene;
    release();
    release=()=>{};
    dialog.close();
    dialog.replaceChildren();
    dirty=false;
  }
  function show(title,content,actions='') {
    release();
    release=()=>{};
    dirty=false;
    const token=++scene;
    dialog.innerHTML=`<header><div><span class="xs-kicker">Extra shipments</span><h2 id="xs-title">${esc(title)}</h2></div>
       <button type="button" data-xs-close aria-label="Close shipment">×</button></header>
       <section class="xs-body">${content}<p id="xs-error" role="alert"></p></section>
       <footer><button type="button" data-xs-close>Close</button>${actions}</footer>`;
    if(!dialog.open) dialog.showModal();
    dialog.querySelector('.xs-body').scrollTop=0;
    dialog.querySelector('[data-xs-close]').focus({preventScroll:true});
    return token;
  }
  function busy(flag) {
    saving=flag;
    for (const node of dialog.querySelectorAll('button,input,textarea,fieldset')) {
      if(flag && !node.disabled){node.disabled=true;node.dataset.xsBusy='1';}
      else if(!flag && node.dataset.xsBusy){node.disabled=false;delete node.dataset.xsBusy;}
    }
  }

  // This panel stays independent of the checkout list: closing or filtering sales cannot discard a reminder.
  async function refresh() {
    if (!queue) return;
    const token=++queueSeq;
    const term=$('xs-filter').value.trim();
    try {
      const data=await rpc('list_extra_shipments',{_history:history,_query:term,_offset:offset});
      if(token!==queueSeq) return;
      if(offset && offset>=data.total) {offset=0;return refresh();}
      $('xs-count').textContent=`${data.pending} pending`;
      queue.classList.toggle('xs-has-work',data.pending>0);
      if(!queue.dataset.seen) {
        queue.dataset.seen='1';
        if(data.pending>0) expand(true);
      }
      $('xs-rows').innerHTML=data.rows.map(r=>`<button type="button" class="xs-row" data-xs-view="${esc(r.id)}">
        <span class="xs-row-top"><b>${esc(customer(r.items[0]))}</b><em>${status(r)}</em></span>
        <span class="xs-description">${esc(r.description)}</span>
        <small>${esc(numbers(r.items))}${r.tracking?' · '+esc(r.tracking):''}</small>
        <small>${r.sent_at?'Sent '+time(r.sent_at):'Added '+time(r.created_at)+' by '+esc(r.created_by_name)}</small>
      </button>`).join('')||`<p>${term?'No matching shipments.':history?'No sent or cancelled shipments.':'No extra items waiting to ship.'}</p>`;
      $('xs-page').hidden=data.total<=8;
      $('xs-range').textContent=`${offset+1}–${offset+data.rows.length} of ${data.total}`;
      $('xs-prev').disabled=!offset;
      $('xs-next').disabled=offset+8>=data.total;
    } catch(error) {
      if(token!==queueSeq) return;
      $('xs-count').textContent='Refresh needed';
      $('xs-rows').innerHTML=`<p role="alert">${esc(error.message)}</p>`;
      $('xs-page').hidden=true;
    }
  }
  function expand(open) {
    $('xs-expand').setAttribute('aria-expanded',String(open));
    $('xs-panel').hidden=!open;
  }
  function mode(past) {
    history=past;
    $('xs-pending').setAttribute('aria-pressed',String(!past));
    $('xs-history').setAttribute('aria-pressed',String(past));
    offset=0;
    void refresh();
  }
  function initQueue() {
    queue.innerHTML=`<div class="xs-toolbar">
      <button id="xs-expand" type="button" aria-expanded="false" aria-controls="xs-panel">
        <span>Extra shipments</span> <strong id="xs-count">Loading…</strong></button>
      <button type="button" id="xs-new">+ Add more items</button>
    </div>
    <div id="xs-recent" hidden></div>
    <div id="xs-panel" hidden>
      <div class="xs-controls"><button type="button" id="xs-pending" aria-pressed="true">Pending</button>
        <button type="button" id="xs-history" aria-pressed="false">History</button>
        <button type="button" id="xs-refresh">Refresh</button></div>
      <input type="search" id="xs-filter" maxlength="160" aria-label="Search extra shipments" placeholder="Order, buyer, description or tracking">
      <div id="xs-rows"></div>
      <div id="xs-page" class="xs-controls" hidden><button type="button" id="xs-prev">Previous</button>
        <small id="xs-range"></small><button type="button" id="xs-next">Next</button></div>
    </div>`;
    $('xs-expand').onclick=()=>{expand($('xs-panel').hidden);if(!$('xs-panel').hidden)void refresh();};
    $('xs-new').onclick=()=>editor(null,[]);
    $('xs-pending').onclick=()=>mode(false);
    $('xs-history').onclick=()=>mode(true);
    $('xs-prev').onclick=()=>{offset=Math.max(0,offset-8);void refresh();};
    $('xs-next').onclick=()=>{offset+=8;void refresh();};
    $('xs-refresh').onclick=refresh;
    let timer;
    $('xs-filter').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>mode(history),250);};
    $('refresh-orders')?.addEventListener('click',refresh);
    window.setInterval(()=>{if(!document.hidden && !dialog.open && !queue.contains(document.activeElement))void refresh();},60000);
    void refresh();
  }

  // Only offer the actual committed subset. A partial quantity stays in ordinary checkout.
  async function completed(ids) {
    if(!queue) return;
    const token=++checkoutSeq;
    const spot=$('xs-recent');
    spot.hidden=true;
    try {
      const rows=await lookup(ids);
      if(token!==checkoutSeq||!rows.length) return;
      latest=rows;
      spot.innerHTML=`<small>Just completed · ${esc(numbers(rows))}</small>
        <button type="button" id="xs-last">Add more items to this checkout</button>
        <button type="button" id="xs-hide" aria-label="Dismiss completed order shortcut">×</button>`;
      spot.hidden=false;
      $('xs-last').onclick=()=>editor(null,latest.length===1?latest:[],latest);
      $('xs-hide').onclick=()=>{spot.hidden=true;};
    } catch(error) {console.warn('Extra shipment shortcut unavailable',error);}
  }
  async function openLine(id) {
    const token=show('Add more items','<p>Loading completed order…</p>');
    try {
      const found=await lookup([id]);
      if(token!==scene)return;
      if(!found.length) throw Error('Choose a completed item in Order History.');
      editor(null,found);
    } catch(error){if(token===scene)showError(error);}
  }
  // Coalesce repeated filter changes and fetch links for all visible lines together.
  let historyTimer;
  function scheduleHistoryLinks() {
    ++historySeq;
    clearTimeout(historyTimer);
    historyTimer=setTimeout(historyLinks,180);
  }
  async function historyLinks() {
    const slots=[...document.querySelectorAll('#history-list [data-xs-for]')];
    const token=++historySeq;
    if(!slots.length||!db)return;
    const ids=[...new Set(slots.map(slot=>slot.dataset.xsFor))];
    const byLine=new Map();
    try {
      const matches=await rpc('extra_shipment_links',{_line_ids:ids});
      if(token!==historySeq)return;
      for(const row of matches)for(const id of row.line_ids){
        if(!byLine.has(id))byLine.set(id,[]);
        byLine.get(id).push(row);
      }
      for(const slot of slots){
        const rows=byLine.get(slot.dataset.xsFor)||[];
        slot.innerHTML=rows.map(r=>`<button type="button" class="secondary-btn" data-xs-view="${esc(r.id)}">
          Extra shipment · ${status(r)} · ${esc(r.tracking||r.description.slice(0,70))}</button>`).join('');
      }
    }catch(error){console.warn('Extra shipment history unavailable',error);}
  }

  function labelButtons(path) {
    return `<div class="xs-controls"><button type="button" data-xs-open="${esc(path)}">Open label</button>
      <button type="button" data-xs-print="${esc(path)}">Print label</button></div>`;
  }
  const signed=async path=>(await checked(db.storage.from(bucket).createSignedUrl(path,600))).signedUrl;
  async function fileAction(button) {
    const path=button.dataset.xsOpen||button.dataset.xsPrint;
    const token=scene;
    button.disabled=true;
    const tab=button.dataset.xsOpen?window.open('about:blank','_blank'):null;
    if(tab) tab.opener=null;
    try{
      if(button.dataset.xsOpen) {
        if(!tab)throw Error('Allow pop-ups to open the attachment.');
        tab.location.replace(await signed(path));
      } else {
        const pdf=await checked(db.storage.from(bucket).download(path));
        if(token!==scene)return;
        const result=await window.shippingLabelPrint.printEbayDocuments({
          bytes:new Uint8Array(await pdf.arrayBuffer()),title:'Extra shipment label'
        });
        if(result?.message)window.alert(result.message);
      }
    }catch(error){tab?.close();if(token===scene&&!error.cancelled)showError(error);}
    finally{button.disabled=false;}
  }
  function proof(paths) {
    if(!paths?.length)return '';
    return `<div class="xs-photos">${paths.map((path,index)=>`<button type="button" data-xs-open="${esc(path)}"
      aria-label="Open photo ${index+1}"><img alt="Photo ${index+1}" data-xs-img="${esc(path)}"></button>`).join('')}</div>`;
  }
  function loadProof() {
    for(const image of dialog.querySelectorAll('[data-xs-img]')) {
      signed(image.dataset.xsImg).then(url=>{if(image.isConnected)image.src=url;}).catch(()=>{image.alt='Open photo';});
    }
  }
  const actions={create:'Created',save:'Updated',send:'Marked as sent',correct:'Updated after sending',cancel:'Cancelled'};
  async function view(id,message='') {
    const token=show('Shipment details','<p>Loading shipment…</p>');
    try{
      const row=await checked(db.from('ebay_extra_shipments').select('*').eq('id',id).single());
      const events=await checked(db.from('ebay_extra_shipment_events')
        .select('action,created_at,actor_name,tracking,carrier,description,label_path,added_photos,note,revision')
        .eq('shipment_id',id).order('revision',{ascending:false}));
      if(token!==scene)return;
      const pending=row.status==='pending';
      show(status(row),`${message?`<div class="xs-notice" role="status">${esc(message)}</div>`:''}
        <div><b>${esc(customer(row.items[0]))}</b>${links(row.items)}</div>
        <section class="xs-box"><span class="xs-kicker">Items to send</span>
          <p class="xs-text">${esc(row.description)}</p>
          <b class="xs-code">${esc([row.carrier,row.tracking].filter(Boolean).join(' · ')||'No tracking added')}</b>
          ${row.label_path?labelButtons(row.label_path):''}
          ${proof(row.photos)}
        </section>
        <div><span class="xs-kicker">Activity</span>
        ${events.map(e=>`<div class="xs-event"><b>${actions[e.action]||'Updated'} · ${esc(e.actor_name)}</b>
          <small>${time(e.created_at)}</small>
          ${e.note?`<p class="xs-text">${esc(e.note)}</p>`:''}
          ${e.revision!==row.revision&&e.description!==row.description?`<small>${esc(e.description)}</small>`:''}
          ${e.tracking?`<small>${esc([e.carrier,e.tracking].filter(Boolean).join(' · '))}</small>`:''}
          ${e.added_photos?.length?`<small>${e.added_photos.length} photo(s) added</small>`:''}
          ${e.label_path&&e.label_path!==row.label_path?`<button type="button" data-xs-open="${esc(e.label_path)}">Open previous label</button>`:''}
        </div>`).join('')}</div>`,
        `${pending?'<button class="xs-danger" id="xs-cancel">Cancel shipment</button>':''}
         ${row.status!=='cancelled'?`<button class="xs-main" id="xs-edit">${pending?'Update or send':'Update tracking / photos'}</button>`:''}`);
      loadProof();
      if($('xs-edit'))$('xs-edit').onclick=()=>editor(row,row.items);
      if($('xs-cancel'))$('xs-cancel').onclick=()=>cancel(row);
    } catch(error){if(token===scene)showError(error);}
  }
  async function commit(request,action,details) {
    const saved=await rpc('save_extra_shipment',{_request_id:request,_action:action,_details:details});
    dirty=false;
    if(queue) {
      $('xs-filter').value='';
      expand(true);
      mode(saved.status!=='pending' && action==='correct');
    }
    void historyLinks();
    busy(false);
    await view(saved.id,({cancel:'Cancelled. The record remains in History.',send:'Shipment recorded as sent. View it in History.',
      save:'Saved to Pending Orders → Extra shipments.',correct:'Updated. The original sent time is unchanged.'})[action]);
  }
  function cancel(row) {
    const request=key();
    show('Cancel shipment',`<div><b>${esc(customer(row.items[0]))}</b>${links(row.items)}</div>
      <p class="xs-text">${esc(row.description)}</p><label>Why is this no longer needed?
        <textarea id="xs-reason" maxlength="700" rows="3" required></textarea></label>
      <p>This removes the reminder from Pending Orders. The history and files stay available. Postage is unaffected.</p>`,
      '<button id="xs-confirm-cancel" type="button" class="xs-danger">Confirm cancellation</button>');
    $('xs-confirm-cancel').onclick=async()=>{
      const note=$('xs-reason').value.trim();
      if(!note)return showError(Error('Enter a reason for cancelling.'));
      busy(true);
      try{await commit(request,'cancel',{id:row.id,revision:row.revision,note});}
      catch(error){busy(false);showError(error);}
    };
  }

  // Explicit selection prevents an unrelated line from a buyer's completed batch being auto-linked.
  function picker(items,recent) {
    const chosen=new Map(items.map(i=>[i.line_id,i]));
    let matches=recent,lookupSeq=0;
    const first=()=>chosen.values().next().value;
    const sameBuyer=i=>!first() || first().order_number===i.order_number ||
      (i.buyer_username&&first().buyer_username?.toLowerCase()===i.buyer_username.toLowerCase());
    function draw(){
      $('xs-chosen').innerHTML=chosen.size?`<b>${esc(customer(first()))}</b>
        ${[...chosen.values()].map(i=>`<div class="xs-pick">${links([i])}
          <button type="button" data-xs-drop="${esc(i.line_id)}">Remove</button></div>`).join('')}`:'';
      $('xs-find').placeholder=first()?'Find another order for this buyer':'Order number, buyer or item';
      $('xs-matches').innerHTML=matches.filter(i=>sameBuyer(i)&&!chosen.has(i.line_id)).map(i=>
        `<button type="button" class="xs-result" data-xs-link="${esc(i.line_id)}"><b>${esc(i.order_number)} · ${esc(customer(i))}</b>
        <small>${esc(i.title)} · ${esc(i.item_number)}${i.completed_at?' · '+time(i.completed_at):''}</small></button>`).join('');
      $('xs-pick-summary').textContent=chosen.size?'Link another completed item':'Choose a completed item';
    }
    async function search(){
      const query=$('xs-find').value.trim(),seq=++lookupSeq,token=scene;
      const buyer=first()?.buyer_username||'';
      const help=$('xs-lookup-status');
      if(query.length<2&&!buyer){help.textContent='Enter at least two characters.';return;}
      help.textContent='Searching completed items…';
      try{
        const result=await lookup(null,query,buyer);
        if(token!==scene||seq!==lookupSeq)return;
        matches=result;
        draw();
        help.textContent=!$('xs-matches').children.length?'No other completed items match.':matches.length===50?
          'Showing the 50 most recent matches. Search by order number to narrow the list.':'Choose the items that need this shipment.';
      }catch(error){if(token===scene&&seq===lookupSeq)help.textContent=error.message;}
    }
    $('xs-chosen').onclick=e=>{
      const button=e.target.closest('[data-xs-drop]');
      if(!button)return;
      chosen.delete(button.dataset.xsDrop);++lookupSeq;
      dirty=true;draw();
      if(!chosen.size)$('xs-picker').open=true;
    };
    $('xs-matches').onclick=e=>{
      const button=e.target.closest('[data-xs-link]');
      if(!button)return;
      const item=matches.find(i=>i.line_id===button.dataset.xsLink);
      if(!item||!sameBuyer(item))return;
      chosen.set(item.line_id,item);++lookupSeq;
      matches=recent;
      $('xs-find').value='';
      $('xs-lookup-status').textContent='';
      dirty=true;draw();
      $('xs-picker').open=false;
    };
    $('xs-lookup').onclick=search;
    $('xs-find').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void search();}};
    $('xs-picker').ontoggle=e=>{
      if(e.target.isConnected && e.target.open && first()?.buyer_username && !$('xs-matches').children.length)void search();
    };
    draw();
    return ()=>[...chosen.keys()];
  }

  function editor(row,items,recent=[]) {
    const sent=row?.status==='sent', request=key();
    const token=show(!row?'Add more items':sent?'Update shipped package':'Update extra shipment',`
      ${row?`<div><b>${esc(customer(items[0]))}</b>${links(items)}</div>`:`
      <section class="xs-box">
        <div id="xs-chosen"></div>
        <details id="xs-picker" ${items.length?'':'open'}><summary id="xs-pick-summary">Choose a completed item</summary>
          <div class="xs-search"><input type="search" id="xs-find" aria-label="Find a completed order" maxlength="160">
            <button type="button" id="xs-lookup">Search</button></div>
          <small id="xs-lookup-status" role="status">${recent.length?'Choose the original item from this checkout.':''}</small>
          <div id="xs-matches"></div>
        </details>
      </section>`}
      <label>What needs to be sent? (required)
        <textarea id="xs-description" rows="3" maxlength="1500" required placeholder="For example, send the CGL certificate and two spare watch links.">${esc(row?.description)}</textarea>
      </label>
      <section class="xs-box">
        <b>Shipping label and tracking</b>
        <small>${sent?'Corrections keep the original sent date.':'Save a reminder now or add the shipping details below.'} Tracking stays in Invsto. Your original eBay shipment stays unchanged.</small>
        <div id="xs-existing">${row?.label_path?labelButtons(row.label_path):''}</div>
        <div class="xs-controls">
          <button type="button" id="xs-attach">${row?.label_path?'Replace label':'Upload label PDF / photo'}</button>
          <button type="button" id="xs-remove-label" ${row?.label_path?'':'hidden'}>Remove label</button>
        </div>
        <input hidden type="file" id="xs-label" accept="application/pdf,image/*">
        <div class="xs-label-read"><img id="xs-preview" alt="Label preview" hidden><small id="xs-read" role="status"></small></div>
        <div class="xs-pair">
          <label>Tracking number<input id="xs-track" data-camera-scan data-camera-mode="tracking" type="text" maxlength="90" autocomplete="off" spellcheck="false" placeholder="Scan or type tracking" value="${esc(row?.tracking)}"></label>
          <label>Carrier<input id="xs-carrier" type="text" maxlength="60" list="xs-carriers" placeholder="Optional" value="${esc(row?.carrier)}"></label>
          <datalist id="xs-carriers"><option>USPS</option><option>FedEx</option><option>UPS</option><option>DHL</option></datalist>
        </div>
      </section>
      <section class="xs-box">
        <b>Package photos</b><small>Optional · Up to 10 new photos per update</small>
        ${proof(row?.photos)}
        <div class="xs-photos" id="xs-new-photos"></div>
        <input id="xs-files" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>
        <input id="xs-camera" type="file" accept="image/*" capture="environment" hidden>
        <div class="xs-controls"><button type="button" id="xs-choose">Add photos</button>
          <button type="button" id="xs-take">Take photo</button></div>
      </section>`,`
        <button type="button" class="xs-main" id="xs-save">${sent?'Save update':row?'Save changes':'Save to Pending Orders'}</button>
        ${sent?'':'<button type="button" id="xs-send">Mark as sent</button>'}`);
    const chosen=row?null:picker(items,recent);
    const input=$('xs-track'),carrier=$('xs-carrier'),label=$('xs-label'),help=$('xs-read');
    let files=[],reader,reading=false,attachment,possible=[],detached=false,fromLabel='';
    const newFile=(file,suffix)=>({file,path:`${user.id}/${request}/${key()}.${suffix}`});
    release=()=>{reader?.abort();files.forEach(f=>URL.revokeObjectURL(f.preview));};
    if(row)loadProof();
    function photos(){
      $('xs-new-photos').innerHTML=files.map((f,i)=>`<button type="button" data-remove-photo="${i}" aria-label="Remove new photo ${i+1}">
        <img src="${f.preview}" alt=""><span>Remove</span></button>`).join('');
    }
    function select(event) {
      const picked=[...event.target.files];
      event.target.value='';
      if(files.length+picked.length>10)return showError(Error('Choose up to 10 photos per update.'));
      const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
      if(picked.some(f=>!types[f.type]||!f.size||f.size>20971520))return showError(Error('Choose JPG, PNG or WebP photos of up to 20 MB each.'));
      for(const f of picked) files.push({...newFile(f,types[f.type]),preview:URL.createObjectURL(f)});
      $('xs-error').textContent='';
      dirty=true;photos();
    }
    $('xs-choose').onclick=()=>$('xs-files').click();
    $('xs-take').onclick=()=>$('xs-camera').click();
    $('xs-files').onchange=$('xs-camera').onchange=select;
    $('xs-new-photos').onclick=e=>{
      const button=e.target.closest('[data-remove-photo]');
      if(button) {URL.revokeObjectURL(files.splice(Number(button.dataset.removePhoto),1)[0].preview);photos();}
    };
    $('xs-attach').onclick=()=>label.click();
    function clearLabel(){
      reader?.abort();
      if(fromLabel && input.value===fromLabel)input.value='';
      fromLabel='';
      attachment=null;reading=false;possible=[];
      $('xs-preview').hidden=true;
      $('xs-preview').removeAttribute('src');
      $('xs-existing').hidden=true;
      $('xs-remove-label').hidden=false;
      dirty=true;
    }
    $('xs-remove-label').onclick=()=>{
      if(row?.label_path && !detached && !label.files.length) {
        if(!window.confirm('Remove the saved label from this extra shipment? It will stay in the activity history.'))return;
        detached=true;
      }
      clearLabel();
      label.value='';
      const keep=row?.label_path&&!detached;
      $('xs-existing').hidden=!keep;
      $('xs-remove-label').hidden=!keep;
      if(row?.label_path)input.value=keep?row.tracking:'';
      help.textContent=keep?'Keeping the previously saved label.':detached?'The previous label will stay in the activity history.':'';
    };
    label.onchange=async()=>{
      const original=label.files[0];
      if(!original)return;
      clearLabel();
      reader=new AbortController();
      const signal=reader.signal;
      reading=true;
      help.textContent='Reading label…';
      const options={signal,onProgress:t=>{if(!signal.aborted)help.textContent=t;}};
      try {
        const pdf=await window.shippingLabelReader.prepareFile(original,options);
        const result=await window.shippingLabelReader.read(pdf,options);
        if(signal.aborted)return;
        if(result.pageCount!==1)throw Error('Choose the single label for this package.');
        possible=result.trackingNumbers;
        if(result.previewUrl){$('xs-preview').src=result.previewUrl;$('xs-preview').hidden=false;}
        if(row?.label_path&&input.value===row.tracking)input.value='';
        if(possible.length===1&&!input.value.trim())fromLabel=input.value=possible[0];
        if(result.pages?.[0]?.carrier)carrier.value=result.pages[0].carrier;
        help.textContent=possible.length?'Check the printed tracking number against '+possible.join(' or ')+'.':'Enter the tracking number printed on the label.';
        attachment=newFile(pdf,'pdf');
      } catch(error){
        if(!signal.aborted)help.textContent=error.message+' Choose a different file or remove this label.';
      } finally {if(!signal.aborted)reading=false;}
    };
    async function upload(f) {
      if(f.uploaded)return;
      // A failed response may follow a successful upload. Retrying uses a fresh path, never an overwrite.
      if(f.attempted)f.path=newFile(f.file,f.path.split('.').pop()).path;
      f.attempted=true;
      await checked(db.storage.from(bucket).upload(f.path,f.file,{contentType:f===attachment?'application/pdf':f.file.type,upsert:false}));
      f.uploaded=true;
    }
    async function save(action) {
      if(saving||token!==scene)return;
      $('xs-error').textContent='';
      const description=$('xs-description').value.trim();
      const lineIds=chosen?.();
      const tracking=window.shippingLabelReader.clean(input.value).replace(/-/g,'');
      const path=attachment?.path||(detached?null:row?.label_path);
      if(!row&&!lineIds.length)return showError(Error('Choose the completed order item first.'));
      if(!description){$('xs-description').focus();return showError(Error('Describe what needs to be sent.'));}
      if(reading||(!attachment&&label.files.length))return showError(Error('Check the uploaded label before saving.'));
      if((path||action!=='save')&&!tracking)return showError(Error('Enter tracking for this package.'));
      if(tracking&&(!/^[A-Z0-9]{8,50}$/.test(tracking)||!/[0-9]/.test(tracking)))return showError(Error('Enter a full tracking number with 8 to 50 letters or digits.'));
      if(possible.length&&!possible.includes(tracking))return showError(Error('Tracking does not match this label. Check the number or replace the file.'));
      if(path&&path===row?.label_path&&tracking!==row.tracking)return showError(Error('Replace or remove the previous label before changing tracking.'));
      if(action==='send'&&!window.confirm(`Confirm this extra package was sent with tracking ${tracking}? It will move to History.`))return;
      const button=$(action==='send'?'xs-send':'xs-save');
      const original=button.textContent;
      button.textContent='Saving…';
      busy(true);
      try {
        for(const f of [...files,attachment].filter(Boolean))await upload(f);
        const details={
          ...(row?{id:row.id,revision:row.revision}:{line_ids:lineIds}),
          description,tracking,carrier:carrier.value.trim(),label_path:attachment?.path||path||null,
          photos:files.map(f=>f.path),confirmed:action==='send'
        };
        await commit(request,action,details);
      } catch(error){busy(false);button.textContent=original;showError(error);}
    }
    $('xs-save').onclick=()=>save(sent?'correct':'save');
    if(!sent)$('xs-send').onclick=()=>save('send');
  }

  function init(client,staff) {
    if(dialog||!staff?.id)return;
    db=client;user=staff;
    dialog=document.createElement('dialog');
    dialog.className='xs-dialog';
    dialog.setAttribute('aria-labelledby','xs-title');
    document.body.append(dialog);
    dialog.addEventListener('cancel',event=>{event.preventDefault();leave();});
    dialog.addEventListener('keydown',event=>event.stopPropagation());
    dialog.addEventListener('input',event=>{if(event.target.id!=='xs-find')dirty=true;});
    dialog.addEventListener('click',event=>{
      if(event.target.closest('[data-scan-target]'))return;
      event.stopPropagation();
      const button=event.target.closest('[data-xs-print],[data-xs-open]');
      if(button)void fileAction(button);
      if(event.target.closest('[data-xs-close]'))leave();
    });
    document.addEventListener('click',event=>{
      const button=event.target.closest?.('[data-xs-add],[data-xs-view]');
      if(!button||dialog.open)return;
      event.preventDefault();
      event.stopPropagation();
      if(button.dataset.xsAdd)void openLine(button.dataset.xsAdd);
      else void view(button.dataset.xsView);
    },true);
    queue=$('extra-shipments');
    if(queue)initQueue();
    window.addEventListener('focus',()=>{if(!dialog.open){void refresh();void historyLinks();}});
  }
  window.OGExtraShipments={init,completed,historyLinks:scheduleHistoryLinks};
})();
