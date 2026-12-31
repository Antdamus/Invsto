/* The service queue is independent of marketplace returns and stock intake. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const panel = $('panel');
  const preview = $('preview');
  const bucket = 'repair-return-labels';
  const proofBucket = 'repair-completion-photos';
  const shippingBucket = 'repair-shipping-labels';
  const kinds = {repair:'Repair', exchange:'Exchange'};
  const results = {repair:'Repaired', exchange:'Exchanged'};
  const payers = {undecided:'Decide later', customer:'Customer pays', store:'Store pays', store_later:'Store pays later'};
  const stages = {awaiting_delivery:'Awaiting delivery', in_store:'In store', needs_label:'Needs label',
    ready_to_ship:'Ready to ship', sent:'Sent to customer', closed:'Finished', cancelled:'Cancelled'};
  const matches = {full:'Full match', carrier_barcode:'Carrier barcode', unique_partial:'Unique partial match',
    different:'Different label', unlisted:'No tracking on file'};
  const actions = {create:'Case opened', edit:'Details updated', receive:'Checked in', close:'Case finished', cancel:'Case cancelled',
    complete:'Work verified',label:'Shipping label saved',send:'Carrier handoff confirmed'};
  const dateFormat = new Intl.DateTimeFormat('en-US', {
    month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', timeZone:'America/New_York', timeZoneName:'short'
  });
  const money = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});
  const day = value => value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : '';
  const phase = c => c.phase || c.status;
  const stage = c => c.ended_at ? 'history' : phase(c);
  const version = c => ({id:c.id, revision:c.revision});
  const buyer = o => o.contact?.name || o.buyer_username || 'Buyer unavailable';
  const selected = (a,b) => a === b ? 'selected' : '';
  const orderLink = o => `ebay-order-history.html?focusOrder=${encodeURIComponent(o.order_number || '')}&amp;focusLineId=${encodeURIComponent(o.line_id)}`;
  let db, user, cases = [], currentStage = 'awaiting_delivery', generation = 0, busy = false, pageSize = 40;

  function message(text = '', error = false) {
    $('message').textContent = text;
    $('message').classList.toggle('error', error);
  }
  async function checked(query) {
    const {data, error} = await query;
    if (error) throw Error(error.message || 'Could not reach Invsto. Please retry.');
    return data;
  }
  const rpc = (name, args) => checked(db.rpc(name, args));
  function duration(start, end) {
    const minutes = Math.max(0, Math.floor(((end ? Date.parse(end) : Date.now()) - Date.parse(start)) / 60000));
    if (!minutes) return 'Under 1 min';
    const days = Math.floor(minutes / 1440), hours = Math.floor(minutes / 60) % 24;
    return [days && days+'d', (days || hours) && hours+'h', minutes%60+'m'].filter(Boolean).join(' ');
  }
  function timer(c) {
    if (!c.received_at) return '';
    return `<span class="timer" ${c.ended_at ? '' : `data-since="${esc(c.received_at)}"`}>${duration(c.received_at,c.ended_at)}</span>`;
  }

  // Retain order evidence in its original private bucket. Resolve visible previews only.
  async function sign(ref) {
    return (await checked(db.storage.from(ref.bucket).createSignedUrl(ref.path, 600))).signedUrl;
  }
  function screenshot(o, index = 0) {
    const ref = o.screenshots?.[index];
    if (!ref) return '<div class="thumb missing">No screenshot</div>';
    return `<button type="button" class="thumb" data-image="${esc(JSON.stringify(ref))}" aria-label="View screenshot ${index+1} for ${esc(o.title)}">Loading…</button>`;
  }
  async function loadThumb(button) {
    try {
      const url = await sign(JSON.parse(button.dataset.image));
      if (!button.isConnected) return;
      const img = new Image();
      img.alt = button.getAttribute('aria-label');
      img.onerror = () => {button.textContent = 'View original';};
      img.src = url;
      button.replaceChildren(img);
    } catch { button.textContent = 'Retry photo'; }
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      observer.unobserve(entry.target);
      void loadThumb(entry.target);
    }
  }, {rootMargin:'160px'});
  function loadPhotos(container) {
    container.querySelectorAll('[data-image]').forEach(el => observer.observe(el));
  }
  let previewRequest = 0;
  async function showPreview(ref, label, localURL) {
    const stamp = ++previewRequest;
    const title = label ? (ref.bucket===shippingBucket ? 'Shipping label to customer' : 'Return label to store') :
      ref.bucket===proofBucket ? 'Completion photo' : 'Order screenshot';
    $('preview-title').textContent = title;
    const body = $('preview-content');
    body.textContent = 'Opening…';
    preview.showModal();
    try {
      const url = localURL || await sign(ref);
      if (!preview.open || stamp !== previewRequest) return;
      if (label) {
        body.innerHTML = `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Open PDF in a new tab ↗</a><iframe title="${title}" src="${esc(url)}"></iframe>`;
      } else {
        const img = new Image();
        img.alt = title;
        img.onerror = () => {if (stamp === previewRequest) body.textContent = 'Photo unavailable. Please retry.';};
        img.src = url;
        body.replaceChildren(img);
      }
    } catch (error) {if (stamp === previewRequest) body.textContent = error.message;}
  }
  preview.querySelector('button').onclick = () => preview.close();
  preview.onclose = () => {++previewRequest; $('preview-content').replaceChildren();};
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-image],[data-label-path]');
    if (button?.dataset.image) void showPreview(JSON.parse(button.dataset.image),false);
    if (button?.dataset.labelPath) void showPreview({bucket:button.hasAttribute('data-outbound')?shippingBucket:bucket,path:button.dataset.labelPath},true);
  });

  function orderCard(o) {
    const count = o.screenshots?.length || 0;
    const customer = [buyer(o), o.contact?.name && o.buyer_username && '@'+o.buyer_username].filter(Boolean).join(' · ');
    return `<div class="order-card">
      <div class="order-photos">${screenshot(o)}${count>1 ? o.screenshots.slice(1).map((_,i)=>screenshot(o,i+1)).join('') : ''}</div>
      <div><a class="order-number" target="_blank" rel="noopener" href="${orderLink(o)}">Order ${esc(o.order_number)} ↗</a>
        <strong>${esc(o.title || 'Order item')}</strong><p>${esc(customer)}</p>
        <p>${esc([o.item_number && 'Item '+o.item_number, o.sku, 'Qty shipped '+o.shipped_quantity,
          o.amount != null && money.format(o.amount)].filter(Boolean).join(' · '))}</p>
      </div>
    </div>`;
  }
  const inPerson = c => c.match_kind==='in_person' || c.label_source==='in_person';
  const statusText = c => inPerson(c) && phase(c)==='awaiting_delivery' ? 'Awaiting drop-off' : stages[phase(c)];
  function badge(c) {
    return `<span class="badge ${esc(phase(c))}">${esc(statusText(c))}</span>`;
  }
  function tracking(c) {
    if (inPerson(c)) return c.received_at?'Received in person':'In-person drop-off';
    return c.received_tracking || c.tracking || 'Waiting for customer tracking';
  }
  function includesQuery(c, query) {
    const o = c.order_snapshot;
    const text = [o.title,o.sku,o.item_number,o.order_number,o.buyer_username,buyer(o),c.instructions,c.tracking,
      c.received_tracking,c.outcome,c.ship_tracking,c.ship_carrier,results[c.resolution],
      inPerson(c)?'in person in-person drop-off':''].join(' ').toLowerCase();
    return text.includes(query) || [o.order_number,c.tracking,c.received_tracking,c.ship_tracking].some(v =>
      v && v.toLowerCase().replace(/[\s-]/g,'').includes(query.replace(/[\s-]/g,'')));
  }
  function nextButton(c) {
    const label = {awaiting_delivery:'Check in',in_store:'Record outcome',needs_label:'Add shipping label',ready_to_ship:'Mark as sent'}[phase(c)];
    return label ? `<button class="primary" data-action="next">${label}</button>` : '';
  }
  function nextStep(c) {
    const handler = {awaiting_delivery:inPerson(c)?confirmDropOff:scanCase,in_store:recordOutcome,needs_label:shippingForm,ready_to_ship:confirmShipment}[phase(c)];
    if (handler) handler(c);
  }
  function row(c) {
    const o = c.order_snapshot;
    return `<article data-case="${esc(c.id)}">
      ${screenshot(o)}
      <div class="piece">
        <div class="line"><span class="kind">${results[c.resolution] || kinds[c.kind]}</span><a href="${orderLink(o)}" target="_blank" rel="noopener">${esc(o.order_number)} ↗</a></div>
        <h3>${esc(o.title || 'Order item')}${c.quantity>1?' × '+c.quantity:''}</h3>
        <p>${esc(buyer(o))}${o.contact?.name && o.buyer_username ? ' · @'+esc(o.buyer_username):''}</p>
        <p class="summary">${esc(c.outcome || c.instructions)}</p>
      </div>
      <div class="shipment">
        <small>${c.ship_tracking ? esc([c.ship_carrier,'To customer'].filter(Boolean).join(' · ')) :
          inPerson(c)?'Return to store':(c.label_source==='store'?'Store':'Customer')+' label · '+esc(payers[c.shipping_payer])}</small>
        <b class="code">${esc(c.ship_tracking || tracking(c))}</b>
        ${c.completed_at?`<small>${c.completion_photos.length} completion photo${c.completion_photos.length>1?'s':''}</small>`:
          c.match_kind==='different'?'<small class="warning">Different label received</small>':''}
      </div>
      <div class="when">${badge(c)}${timer(c)}
        <small>${c.sent_at ? 'Sent ' : c.ended_at ? 'Ended ' : c.received_at ? 'Since ' : 'Opened '}${esc(day(c.ended_at || c.received_at || c.created_at))}</small>
      </div>
      <div class="actions">
        ${nextButton(c)}
        <button data-action="detail">Details</button>
      </div>
    </article>`;
  }
  function render() {
    const q = $('search').value.trim().toLowerCase();
    $('sent-filter').hidden = currentStage!=='history';
    const sentOnly = currentStage==='history' && $('sent-only').checked;
    const filtered = cases.filter(c => (!$('type').value || (c.resolution || c.kind) === $('type').value) &&
      (!sentOnly || !c.ended_at || c.sent_at) && includesQuery(c,q));
    document.querySelectorAll('[data-stage]').forEach(button => {
      button.setAttribute('aria-pressed', String(currentStage === button.dataset.stage));
      button.querySelector('span').textContent = filtered.filter(c=>stage(c)===button.dataset.stage).length;
    });
    const list = filtered.filter(c=>stage(c)===currentStage);
    if (['in_store','needs_label','ready_to_ship'].includes(currentStage)) list.sort((a,b)=>Date.parse(a.received_at)-Date.parse(b.received_at));
    if (currentStage==='history') list.sort((a,b)=>Date.parse(b.ended_at)-Date.parse(a.ended_at));
    observer.disconnect();
    const empty = q || $('type').value ? 'No matching cases in this view' :
      ({awaiting_delivery:'No returns expected',in_store:'No items waiting for work',needs_label:'No items waiting for a label',
        ready_to_ship:'No packages ready to ship',history:sentOnly?'No packages marked as sent':'No finished or cancelled cases'})[currentStage];
    $('cases').innerHTML = list.length ? list.slice(0,pageSize).map(row).join('') +
      (list.length>pageSize ? `<button id="more">Show more (${list.length-pageSize} remaining)</button>` : '') :
      `<div class="empty"><h2>${empty}</h2>${q || $('type').value ? '<button id="reset">Clear filters</button>' :
      currentStage==='awaiting_delivery'?'<p>Open a shipped item in <a href="ebay-order-history.html">Order History</a> and select “Return to store for repair or exchange”.</p>':
      currentStage==='in_store'?'<p>Confirm a package scan to start the time in store.</p>':''}</div>`;
    loadPhotos($('cases'));
    if (panel.open) loadPhotos(panel);
  }
  async function refresh() {
    const stamp = ++generation, rows = [];
    for (let offset=0; ; offset+=300) {
      const data = await checked(db.from('repair_cases').select('*').order('created_at',{ascending:false})
        .order('id').range(offset,offset+299));
      if (stamp !== generation) return;
      rows.push(...data);
      if (data.length<300) break;
    }
    cases = [...new Map(rows.map(c=>[c.id,c])).values()];
    render();
  }
  function reveal(c) {
    ++generation;
    cases = [c,...cases.filter(other=>other.id!==c.id)];
    currentStage = stage(c);
    $('sent-only').checked = false;
    $('search').value = $('type').value = '';
    pageSize = Math.max(40, cases.filter(other=>stage(other)===currentStage).length);
    render();
    const item = document.querySelector(`[data-case="${CSS.escape(c.id)}"]`);
    item?.classList.add('just-saved');
    item?.scrollIntoView({block:'nearest'});
  }
  let cleanupPanel;
  function disposePanel() {
    cleanupPanel?.();
    cleanupPanel = null;
    panel.querySelectorAll('[data-image]').forEach(el=>observer.unobserve(el));
  }
  function show(title, html) {
    disposePanel();
    panel.innerHTML = `<div class="panel-top"><h2 id="panel-title">${esc(title)}</h2>
      <button type="button" class="dismiss" aria-label="Close">×</button></div>
      <div class="panel-body">${html}<p class="error" id="panel-error" role="alert"></p></div>`;
    panel.querySelector('.dismiss').onclick = () => panel.close();
    if (!panel.open) panel.showModal();
    panel.scrollTop = 0;
    loadPhotos(panel);
  }
  panel.addEventListener('cancel',event=>{if (busy) event.preventDefault();});
  function clearLineLink() {
    if (new URLSearchParams(location.search).has('line')) history.replaceState(null,'',location.pathname);
  }
  panel.addEventListener('close',()=>{
    if (panel.open) return;
    disposePanel();
    panel.replaceChildren();
    clearLineLink();
  });
  function footer(label,back='Back') {
    return `<div class="actions footer"><button type="button" id="back">${back}</button>
      <button class="primary" type="submit" id="commit">${label}</button></div>`;
  }
  // A failed save keeps the draft and request ID. Retrying a lost response
  // returns the saved case without creating another event or restarting time.
  function handleForm(action, collect, back, requestId=crypto.randomUUID()) {
    const form = $('case-form');
    $('back').onclick = back;
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      const error = $('panel-error');
      error.textContent = '';
      const submit = $('commit'), text = submit.textContent;
      submit.textContent = 'Saving…';
      const enabled = [...panel.querySelectorAll('button:enabled,input:enabled,textarea:enabled,select:enabled')];
      try {
        const details = collect();
        enabled.forEach(el=>el.disabled=true);
        const saved = await rpc('save_repair_case',{_action:action,_request_id:requestId,_details:await details});
        clearLineLink();
        reveal(saved);
        const checkedIn = action==='receive' || (action==='create' && saved.received_at);
        message(`${actions[action]} · Order ${saved.order_snapshot.order_number} · ${statusText(saved)}${checkedIn?' · Time in store started.':''}`);
        if (action==='complete' && phase(saved)==='needs_label') shippingForm(saved);
        else if (action==='label' && phase(saved)==='ready_to_ship') confirmShipment(saved);
        else panel.close();
      } catch (err) {
        error.textContent = err.message;
        error.scrollIntoView({block:'nearest'});
      } finally {
        enabled.forEach(el=>el.disabled=false);
        submit.textContent = text;
        busy = false;
      }
    };
  }

  function choices(name, values, active, locked=false) {
    return `<div class="choices">${Object.entries(values).map(([value,label])=>
      `<label><input type="radio" name="${name}" value="${value}" ${value===active?'checked':''} ${locked?'disabled':''}><span>${label}</span></label>`
    ).join('')}</div>`;
  }
  function labelPicker(outbound) {
    return `<div class="upload" id="label-upload">
      <label>${outbound?'Shipping label to customer':'Return label'} <small>Shippo or other provider · PDF or photo up to 10 MB</small>
        <input id="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif" ${outbound?'required':''}>
      </label>
      <div class="file-info"><img id="label-preview" alt="Label preview" hidden>
        <p id="file-status" role="status">${outbound?'Upload the new label for this package.':'Upload a label to read its tracking number, or enter the number below.'}</p>
        <button type="button" id="clear-file" hidden>Remove</button>
      </div>
    </div>`;
  }
  async function uploadFile(destination, path, file, mime) {
    const result = await db.storage.from(destination).upload(path,file,{contentType:mime,upsert:false});
    if (result.error && String(result.error.statusCode)!=='409' && result.error.error!=='Duplicate') {
      throw Error(result.error.message || 'Upload failed. Please retry.');
    }
  }
  // Both directions use the same local reader, but never share an upload or number.
  function bindLabel(requestId, outbound, onChange=()=>{}) {
    const form=$('case-form'), file=$('file'), input=$('tracking'), status=$('file-status'), thumbnail=$('label-preview');
    let label=null, uploaded=false, path='', autoCode='', candidates=[], controller, reading=false;
    function rules() {
      if (!form.isConnected) return;
      onChange();
      const skipped = !outbound && form.elements.method?.value==='in_person';
      $('commit').disabled = busy || (!skipped && (reading || (Boolean(file?.files.length || outbound) && !label)));
    }
    async function readLabel() {
      controller?.abort();
      controller=new AbortController();
      const signal=controller.signal, original=file.files[0];
      label=null;
      uploaded=false;
      candidates=[];
      path='';
      if (autoCode && input.value===autoCode && !input.readOnly) input.value='';
      autoCode='';
      reading=Boolean(original);
      thumbnail.hidden=true;
      $('clear-file').hidden=!original;
      status.classList.remove('error');
      status.textContent=original?'Reading label…':outbound?'Choose the shipping label for this package.':'Enter tracking below or choose another label.';
      rules();
      if (!original) return;
      const options={signal,onProgress:text=>{if (!signal.aborted) status.textContent=text;}};
      try {
        const pdf=await window.shippingLabelReader.prepareFile(original,options);
        const result=await window.shippingLabelReader.read(pdf,options);
        if (signal.aborted) return;
        candidates=result.trackingNumbers;
        if (result.pageCount>1 && candidates.length>1) throw Error('Choose the individual label for this package.');
        if (result.previewUrl) {thumbnail.src=result.previewUrl; thumbnail.hidden=false;}
        if (candidates.length===1 && !input.readOnly && !input.value.trim()) autoCode=input.value=candidates[0];
        status.textContent=candidates.length ? 'Check the printed number against '+candidates.join(' or ')+'.' :
          'No number detected. Enter the full tracking number from the label.';
        label=pdf;
        path=`${user.id}/${requestId}/${crypto.randomUUID()}.pdf`;
      } catch (error) {
        if (signal.aborted) return;
        status.textContent=error.message+(outbound?' Choose another label.':' Remove this file to continue without it.');
        status.classList.add('error');
      } finally {
        if (!signal.aborted) {reading=false;rules();}
      }
    }
    if (file) {
      cleanupPanel=()=>controller?.abort();
      $('clear-file').onclick=()=>{file.value=''; void readLabel();};
      file.onchange=readLabel;
    }
    input.addEventListener('keydown',event=>{if (event.key==='Enter') event.preventDefault();});
    form.querySelectorAll('[name="method"],[name="supplier"]').forEach(el=>el.onchange=rules);
    rules();
    return async function saveLabel() {
      if (reading || ((outbound || file?.files.length) && !label)) throw Error('Check the uploaded label before saving.');
      const tracking=window.shippingLabelReader.clean(input.value).replace(/-/g,'');
      if (candidates.length && !candidates.includes(tracking)) throw Error('Tracking does not match the uploaded label. Check the number or replace the file.');
      if (label && !uploaded) {
        await uploadFile(outbound?shippingBucket:bucket,path,label,'application/pdf');
        uploaded=true;
      }
      return {tracking,path};
    };
  }
  function intake(o,c=null) {
    const requestId = crypto.randomUUID();
    const received = Boolean(c?.received_at);
    show(c ? 'Edit case' : 'Return to store', `${orderCard(o)}
      <form id="case-form">
        <div class="pair service">
          <fieldset><legend>Service</legend>${choices('kind',kinds,c?.kind || 'repair',Boolean(c?.completed_at))}</fieldset>
          <label>Quantity<input id="quantity" type="number" min="1" max="${Number(o.shipped_quantity)}" value="${c?.quantity || 1}" required ${received?'readonly':''}></label>
        </div>
        <label>What does the customer need?
          <textarea id="instructions" ${c?.completed_at?'readonly':''} rows="2" required maxlength="2000" placeholder="Describe the repair or requested replacement">${esc(c?.instructions)}</textarea>
        </label>
        <fieldset><legend>${received?'Original return method':'How will the item come back?'}</legend>
          ${choices('method',{shipping:'By mail',in_person:'In person'},c?.label_source==='in_person'?'in_person':'shipping',received||Boolean(c?.tracking))}
        </fieldset>
        ${c?.match_kind==='in_person' && c.label_source!=='in_person'?'<p>The customer brought the item in person. The original shipping details are kept below.</p>':''}
        <div class="drop-off" id="drop-off" hidden>
          ${!c?'<label class="verify"><input type="checkbox" id="in-hand"> I have the item in hand. Check it in now.</label>':''}
          <p id="drop-off-help"></p>
        </div>
        <div id="return-shipping">
        <div class="pair">
          <fieldset><legend>Return label supplied by</legend>${choices('supplier',{store:'Store',customer:'Customer'},c?.label_source==='customer'?'customer':'store',received)}</fieldset>
          <label>Who pays return shipping?
            <select id="payer">${Object.entries(payers).map(([v,l])=>`<option value="${v}" ${selected(c?.shipping_payer,v)}>${l}</option>`).join('')}</select>
          </label>
        </div>
        ${c?.label_path ? labelLink(c) : received ? '' : `<div id="customer-label" hidden>
          <p>You can start now and add the customer’s tracking later.</p>
          <button type="button" id="attach-customer">Attach customer label</button>
        </div>${labelPicker(false)}`}
        <div class="pair tracking">
          <label>Return tracking number<input id="tracking" value="${esc(c?.tracking)}" placeholder="${received?'None supplied':'Full tracking number'}" autocomplete="off" spellcheck="false" maxlength="100" ${received||c?.tracking?'readonly':''}></label>
          <label>Carrier <small>Optional</small><input id="carrier" placeholder="USPS, UPS, FedEx…" maxlength="60" value="${esc(c?.carrier)}"></label>
        </div>
        <p id="tracking-help"></p>
        </div>
        ${footer(c?'Save changes':'Start case',c?'Back':'Cancel')}
      </form>`);
    const form = $('case-form'), file = $('file'), input = $('tracking');
    let showUpload = false;
    function rules() {
      const dropOff = form.elements.method.value==='in_person';
      $('return-shipping').hidden=dropOff;
      $('drop-off').hidden=!dropOff;
      if (!dropOff && $('in-hand')) $('in-hand').checked=false;
      const now = dropOff && $('in-hand')?.checked;
      $('drop-off-help').textContent = received ? 'Received in person on '+day(c.received_at)+'.' :
        now ? 'Saving starts the time in store. No shipping label or scan is needed.' :
        'The case will stay in Awaiting delivery until a staff member confirms the drop-off. No label is needed.';
      $('commit').textContent = now?'Start & check in':c?'Save changes':'Start case';
      const pending = !received && !c?.tracking && form.elements.supplier.value==='customer' && !file?.files.length;
      if (file) {
        $('label-upload').hidden = pending && !showUpload;
        $('customer-label').hidden = !$('label-upload').hidden;
      }
      if (!input.readOnly) input.placeholder = pending ? 'Optional for now' : 'Full tracking number';
      input.required = !dropOff && !pending && !received;
      $('tracking-help').textContent = received ? 'The original return label stays on file after check-in.' :
        c?.tracking ? 'If a different label arrives, scan it at check-in. The original tracking stays on file.' :
        pending ? 'You can add tracking later or scan the customer’s label at check-in.' :
        'Check the tracking number against the return label. The case will appear in Awaiting delivery.';
    }
    if ($('in-hand')) $('in-hand').onchange=rules;
    if (file) $('attach-customer').onclick=()=>{showUpload=true; rules(); file.click();};
    const saveLabel = bindLabel(requestId,false,rules);
    handleForm(c?'edit':'create', async()=>{
      const details = {
        ...(c ? version(c) : {line_id:o.line_id}),kind:form.elements.kind.value,
        quantity:Number($('quantity').value),instructions:$('instructions').value.trim()
      };
      if (!details.instructions) throw Error('Describe the repair or exchange.');
      if (form.elements.method.value==='in_person') {
        return {...details,label_source:'in_person',shipping_payer:'not_applicable',check_in_now:Boolean($('in-hand')?.checked)};
      }
      Object.assign(details,{label_source:form.elements.supplier.value,shipping_payer:$('payer').value,carrier:$('carrier').value.trim()});
      const {tracking,path}=await saveLabel();
      return {...details,tracking,label_path:c?.label_path || path || null};
    },()=>c?detail(c):panel.close(),requestId);
  }
  function labelLink(c) {
    return c.label_path ? `<button type="button" data-label-path="${esc(c.label_path)}">View label to store</button>` : '';
  }
  function facts(pairs) {
    return `<dl>${pairs.filter(([,value])=>value).map(([key,value])=>
      `<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
  }
  function summary(c) {
    return `${orderCard(c.order_snapshot)}<div class="line">${badge(c)}<b>Requested ${kinds[c.kind].toLowerCase()} · Qty ${c.quantity}</b>${timer(c)}</div>
      <p class="note">${esc(c.instructions)}</p>`;
  }
  async function detail(c) {
    const o = c.order_snapshot;
    const purchased = o.purchase_precision==='day' ? o.purchased_at?.slice(0,10) : day(o.purchased_at);
    show(kinds[c.resolution || c.kind]+' details', `${summary(c)}
      <div class="actions">
        ${nextButton(c)}
        ${c.ended_at?'':`<button id="edit">Edit details</button>${c.received_at?'':'<button id="end">Cancel case</button>'}`}
      </div>
      ${outcomeCard(c)}
      ${dispatchCard(c)}
      <h3>Return to store</h3>
      ${facts([['Return method',inPerson(c)?(c.received_at?'Received in person':'In-person drop-off'):'By mail'],
        ['Label supplied by',c.label_source==='in_person'?'':c.label_source==='store'?'Store':'Customer'],['Shipping cost',payers[c.shipping_payer]],
        [inPerson(c)?'Original tracking':'Expected tracking',c.tracking || (inPerson(c)?'':'Customer to provide')],['Carrier',c.carrier],
        ['Received tracking',c.received_tracking],['Scan result',matches[c.match_kind]],['Scanned barcode',c.scanned_code],
        ['Checked in',day(c.received_at)],['Check-in note',c.receipt_note],['Outcome',!c.completed_at && c.outcome]])}
      ${labelLink(c)}
      <h3>Customer &amp; order</h3>
      ${facts([['Customer',buyer(o)],['Username',o.buyer_username],['Phone',o.contact?.phone],['Email',o.contact?.email],
        ['Address on order',o.contact?.address],['Purchased',purchased],['Shipped',day(o.shipped_at)],
        ['Original outbound tracking',o.outbound_tracking]])}
      <h3>Activity</h3><ol id="activity">Loading…</ol>`);
    if (!c.ended_at) {
      $('edit').onclick = () => intake(o,c);
      panel.querySelector('[data-action="next"]').onclick = () => nextStep(c);
      if (!c.received_at) $('end').onclick = () => cancelCase(c);
      if ($('replace-label')) $('replace-label').onclick = () => shippingForm(c);
    }
    const host = $('activity');
    try {
      const events = await checked(db.from('repair_case_events').select('action,actor_name,created_at,revision')
        .eq('case_id',c.id).order('revision',{ascending:false}));
      host.innerHTML = events.map(e=>`<li><b>${esc(actions[e.action])}</b> · ${esc(e.actor_name)} <small>${esc(day(e.created_at))}</small></li>`).join('');
    } catch (error) {host.textContent=error.message;}
  }
  function cancelCase(c) {
    show('Cancel case',`${summary(c)}<form id="case-form">
      <p>The cancelled case will stay in History. No refunds, shipments or stock changes will be made.</p>
      <label>Reason for cancelling<textarea id="note" rows="3" required maxlength="1000"></textarea></label>
      ${footer('Cancel case')}
    </form>`);
    handleForm('cancel',()=>({...version(c),note:$('note').value.trim()}),()=>detail(c));
  }

  function steps(step) {
    const names=['Check work','Shipping label','Handoff'];
    return `<ol class="ship-steps" aria-label="Return to customer">${names.map((name,i)=>`<li
      class="${i<step?'done':''}" ${i===step?'aria-current="step"':''}><span>${i<step?'✓':i+1}</span>${name}</li>`).join('')}</ol>`;
  }
  function outcomeCard(c) {
    if (!c.completed_at) return '';
    return `<section class="work-card"><div class="line"><h3>${results[c.resolution]} &amp; checked · Qty ${c.quantity}</h3>
      <small>${esc(day(c.completed_at))}</small></div>
      ${c.outcome?`<p>${esc(c.outcome)}</p>`:''}
      <div class="proof-strip">${c.completion_photos.map((path,i)=>`<button type="button" class="thumb"
        aria-label="View completion photo ${i+1}" data-image="${esc(JSON.stringify({bucket:proofBucket,path}))}">Loading…</button>`).join('')}</div>
    </section>`;
  }
  function dispatchCard(c) {
    if (!c.ship_label_path) return '';
    return `<section class="work-card"><h3>${c.sent_at?'Sent to customer':'Shipping to customer'}</h3>
      ${facts([['Tracking number',c.ship_tracking],['Carrier',c.ship_carrier],['Label saved',day(c.label_saved_at)],['Sent',day(c.sent_at)]])}
      <div class="actions"><button type="button" data-outbound data-label-path="${esc(c.ship_label_path)}">View shipping label</button>
        ${c.sent_at?'':'<button type="button" id="replace-label">Replace label</button>'}</div>
    </section>`;
  }

  // Preserve common image files as supplied. Convert a phone-only format to a
  // browser-readable JPEG when the device can decode it.
  async function proofFile(original) {
    if (!original.size || original.size>20*1024*1024) throw Error('Choose a photo up to 20 MB.');
    const phone=/^image\/hei[cf]$/.test(original.type) || /\.hei[cf]$/i.test(original.name);
    if (!phone && !['image/jpeg','image/png','image/webp'].includes(original.type)) throw Error('Choose a JPEG, PNG or WebP photo.');
    const img = new Image();
    const url = URL.createObjectURL(original);
    try {
      img.src=url;
      await img.decode();
      if (!phone) return original;
      const canvas = document.createElement('canvas');
      const scale = Math.min(1,3000/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.round(img.naturalWidth*scale);
      canvas.height=Math.round(img.naturalHeight*scale);
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));
      if (!jpeg || jpeg.size>20*1024*1024) throw Error();
      return new File([jpeg],'completion.jpg',{type:'image/jpeg'});
    } catch {
      throw Error('Could not read this photo. Choose a JPEG, PNG or WebP image.');
    } finally {URL.revokeObjectURL(url);}
  }
  function recordOutcome(c) {
    const requestId=crypto.randomUUID();
    show('Record the work',`${steps(0)}${summary(c)}
      <form id="case-form">
        <fieldset><legend>What was done?</legend>${choices('resolution',results,null)}</fieldset>
        <label>Work notes <small>Optional</small><textarea id="work-note" rows="2" maxlength="1000" placeholder="What was fixed, tested or exchanged?"></textarea></label>
        <section class="proof-upload">
          <div class="line"><strong>Completion photos</strong><small id="photo-count"></small></div>
          <p>Show the completed repair or the replacement piece. Add at least one clear photo, up to 20 MB each.</p>
          <div class="actions">
            <button type="button" id="take-proof">Take photo</button>
            <button type="button" id="choose-proof">Choose photos</button>
          </div>
          <input id="proof-camera" type="file" accept="image/*" capture="environment" hidden>
          <input id="proof-files" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple hidden>
          <div id="draft-photos" class="proof-strip"></div>
          <p id="proof-status" role="status"></p>
        </section>
        <label class="verify"><input type="checkbox" id="work-verified" required> I checked the item and verified its condition and function.</label>
        ${footer('Save & add label')}
      </form>`);
    const form=$('case-form'), files=$('proof-files'), camera=$('proof-camera'), host=$('draft-photos'), status=$('proof-status');
    const photos=[];
    let processing=false;
    cleanupPanel=()=>photos.forEach(p=>URL.revokeObjectURL(p.url));
    function checkReady() {
      $('commit').disabled=processing || !photos.length || !form.elements.resolution.value || !$('work-verified').checked;
    }
    form.addEventListener('change',checkReady);
    function update() {
      if (!form.isConnected) return;
      $('photo-count').textContent=`${photos.length} of 10`;
      $('take-proof').disabled=$('choose-proof').disabled=processing || photos.length>=10;
      checkReady();
      host.innerHTML=photos.map((p,i)=>`<div><button type="button" class="thumb" data-enlarge="${i}" aria-label="Preview photo ${i+1}">
        <img alt="Completion photo ${i+1}" src="${esc(p.url)}"></button>
        <button type="button" data-remove="${i}" aria-label="Remove photo ${i+1}" ${processing?'disabled':''}>Remove</button></div>`).join('');
    }
    host.onclick=event=>{
      const button=event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-enlarge')) {
        void showPreview({bucket:proofBucket},false,photos[Number(button.dataset.enlarge)].url);
      } else if (!processing && !busy) {
        const [removed]=photos.splice(Number(button.dataset.remove),1);
        URL.revokeObjectURL(removed.url);
        status.textContent='';
        update();
      }
    };
    async function addPhotos(input) {
      const list=[...input.files];
      input.value='';
      if (!list.length || processing) return;
      if (photos.length+list.length>10) {status.textContent='Choose up to 10 photos for this item.';return;}
      processing=true;
      status.classList.remove('error');
      status.textContent='Preparing photos…';
      update();
      try {
        for (const original of list) {
          const file=await proofFile(original);
          if (!form.isConnected) return;
          const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];
          photos.push({file,url:URL.createObjectURL(file),path:`${user.id}/${requestId}/${crypto.randomUUID()}.${extension}`});
        }
        status.textContent='';
      } catch (error) {
        status.textContent=error.message;
        status.classList.add('error');
      } finally {processing=false;update();}
    }
    $('take-proof').onclick=()=>camera.click();
    $('choose-proof').onclick=()=>files.click();
    camera.onchange=()=>void addPhotos(camera);
    files.onchange=()=>void addPhotos(files);
    update();
    handleForm('complete',async()=>{
      const details={...version(c),resolution:form.elements.resolution.value,verified:$('work-verified').checked,
        note:$('work-note').value.trim(),photos:photos.map(p=>p.path)};
      if (!details.resolution) throw Error('Select Repaired or Exchanged to record the actual outcome.');
      if (processing || !photos.length) throw Error('Add a completion photo and wait for it to load.');
      for (const [i,p] of photos.entries()) {
        if (p.uploaded) continue;
        status.classList.remove('error');
        status.textContent=`Uploading photo ${i+1} of ${photos.length}…`;
        try {
          await uploadFile(proofBucket,p.path,p.file,p.file.type);
          p.uploaded=true;
        } finally {status.textContent='';}
      }
      return details;
    },()=>detail(c),requestId);
  }
  function recipient(c) {
    return `<div class="recipient"><small>Customer · Address on original order</small>
      <strong>${esc(buyer(c.order_snapshot))}</strong>
      <p>${esc(c.order_snapshot.contact?.address || 'Address unavailable. Verify the destination with the customer.')}</p>
    </div>`;
  }
  function shippingForm(c) {
    const requestId=crypto.randomUUID();
    const replacing=Boolean(c.ship_label_path);
    show(replacing?'Replace shipping label':'Ship back to customer',`${steps(1)}
      ${orderCard(c.order_snapshot)}${outcomeCard(c)}${recipient(c)}
      <form id="case-form">
        <p>${replacing?`Current tracking · ${esc(c.ship_tracking)}. `:''}Check the recipient and upload the new label for the trip back to the customer.</p>
        ${labelPicker(true)}
        <div class="pair tracking">
          <label>Shipping tracking number<input id="tracking" required maxlength="100" autocomplete="off" spellcheck="false" placeholder="Full tracking number"></label>
          <label>Carrier <small>Optional</small><input id="carrier" maxlength="60" placeholder="USPS, UPS, FedEx…"></label>
        </div>
        <p>Saving the label moves the package to Ready to ship. Confirm handoff when the carrier has it.</p>
        ${footer(replacing?'Save replacement':'Save shipping label',replacing?'Cancel':'Add later')}
      </form>`);
    const saveLabel=bindLabel(requestId,true);
    handleForm('label',async()=>{
      const ship_carrier=$('carrier').value.trim();
      const {tracking,path}=await saveLabel();
      return {...version(c),ship_label_path:path,ship_tracking:tracking,ship_carrier};
    },()=>replacing?detail(c):panel.close(),requestId);
  }
  function confirmShipment(c) {
    show('Confirm carrier handoff',`${steps(2)}${orderCard(c.order_snapshot)}
      ${outcomeCard(c)}${recipient(c)}${dispatchCard(c)}
      <form id="case-form">
        <label class="verify"><input type="checkbox" id="handed-off" required> I confirm the package with this tracking number was handed to the carrier.</label>
        <p>Confirming records your name and the current time, stops the timer and moves the case to History.</p>
        ${footer('Confirm sent','Ship later')}
      </form>`);
    $('replace-label').onclick=()=>shippingForm(c);
    $('commit').disabled=true;
    $('handed-off').onchange=event=>{$('commit').disabled=!event.target.checked;};
    handleForm('send',()=>({...version(c),ship_tracking:c.ship_tracking,confirmed_handoff:$('handed-off').checked}),()=>panel.close());
  }

  function confirmDropOff(c) {
    show('Confirm in-person drop-off',`${summary(c)}
      <form id="case-form">
        <div class="drop-off"><label class="verify"><input id="confirm-drop-off" type="checkbox" required>
          I checked the buyer and have the correct item and quantity in hand.</label>
          <p>Check-in starts the time in store.${c.tracking?' The original tracking stays on file.':''}</p></div>
        <label>Check-in note <small>Optional</small><textarea id="note" rows="2" maxlength="500"></textarea></label>
        ${footer('Confirm check-in')}
      </form>`);
    handleForm('receive',()=>({...version(c),verified_method:'in_person',confirmed_dropoff:$('confirm-drop-off').checked,
      note:$('note').value.trim()}),()=>inPerson(c)?detail(c):scanCase(c));
  }
  function scanCase(c) {
    show('Check in package',`${summary(c)}
      <p>Expected tracking · <b class="code">${esc(c.tracking || 'Customer to provide')}</b></p>
      ${labelLink(c)}
      <form id="case-scan">
        <label>Tracking on the package<input id="case-code" placeholder="Scan the incoming barcode" required maxlength="256" autocomplete="off" spellcheck="false"></label>
        <p>Scan the actual label, even if it changed. Partial scans need at least 12 characters and must identify one label and buyer.</p>
        <div class="actions">
          <button type="button" data-scan-target="case-code" data-scan-mode="tracking" data-scan-action="verify" data-scan-verification="true">Scan with camera</button>
          <button type="submit" id="verify" class="primary">Check label</button>
        </div>
      </form>
      <button type="button" id="drop-off-instead">Customer returned it in person</button>`);
    $('drop-off-instead').onclick=()=>confirmDropOff(c);
    $('case-scan').onsubmit = event => {event.preventDefault(); void checkLabel(c);};
    $('case-code').focus();
  }
  async function checkLabel(target) {
    const input = $(target?'case-code':'package-code');
    const error = $(target?'panel-error':'scan-error');
    const button = $(target?'verify':'find-label');
    const raw = input.value.trim();
    if (!raw || button.disabled) return;
    error.textContent = '';
    button.disabled = input.disabled = true;
    try {
      const result = await rpc('match_repair_scan',{_scan:raw});
      if (!target) await refresh();
      if (!input.isConnected || (target && !panel.open)) return;
      const known = result.case_ids.length>0;
      if (target && known && !result.case_ids.includes(target.id)) {
        throw Error('This label belongs to another case. Check the buyer and item.');
      }
      const options = target ? [target] : cases.filter(c=>c.status==='awaiting_delivery' && !inPerson(c) && (!known || result.case_ids.includes(c.id)));
      if (!options.length) throw Error(known?'This package was already checked in. Search In store or History.':'No cases are awaiting delivery. Start from Order History.');
      input.value = '';
      if (target || (known && options.length===1)) confirmReceipt(options[0],result);
      else chooseItem(options,result);
    } catch (err) {
      error.textContent = err.message;
    } finally {
      button.disabled = input.disabled = false;
      if (error.textContent) {input.focus(); input.select();}
    }
  }
  function chooseItem(options,scan) {
    const known = scan.case_ids.length>0;
    show('Select the item received',`<p class="code">${esc(scan.tracking)}</p>
      <p class="${known?'':'warning'}">${known?'Several items share this label. Confirm one item at a time.':
        'No saved return label matches. Verify the order and buyer before selecting a case.'}</p>
      <label>Find a case<input type="search" id="choose" placeholder="Buyer, order or item"></label><div id="matches"></div>`);
    const filter = () => {
      const q = $('choose').value.trim().toLowerCase();
      const rows=options.filter(c=>includesQuery(c,q));
      $('matches').innerHTML = rows.map(c=>`<button data-select="${esc(c.id)}"><b>${esc(c.order_snapshot.order_number)} · ${esc(buyer(c.order_snapshot))}</b>
        <span>${kinds[c.kind]} · ${esc(c.order_snapshot.title)}</span><small>${esc(tracking(c))}</small></button>`).join('') || '<p>No matching cases.</p>';
    };
    $('choose').oninput = filter;
    $('matches').onclick = event=>{
      const id=event.target.closest('[data-select]')?.dataset.select;
      if (id) confirmReceipt(options.find(c=>c.id===id),scan);
    };
    filter();
  }
  function confirmReceipt(c,scan) {
    const different = scan.match_kind==='unlisted';
    const match = different && c.tracking ? 'Different label' : matches[scan.match_kind];
    show('Confirm store check-in',`${summary(c)}
      <div class="result ${different?'caution':''}"><b>${esc(match)}</b>
        ${facts([['Expected tracking',c.tracking || 'Customer to provide'],['Tracking to save',scan.tracking],
          ['Barcode scanned',scan.code!==scan.tracking?scan.code:'']])}
      </div>
      <form id="case-form">
        ${different ? `<p class="warning">No saved return label matches this scan. Verify the full number printed on the package and compare the contents with the original order.</p>
          <label class="verify"><input type="checkbox" id="confirm-different" required> I verified the full tracking number, buyer and item.</label>
          <label>Verification note<textarea id="note" rows="2" maxlength="500" required placeholder="How did you verify this package?"></textarea></label>` : ''}
        <p>Confirm that the item is in hand to start its time in store. Inventory and refunds stay unchanged.</p>
        ${footer('Confirm check-in','Scan again')}
      </form>`);
    handleForm('receive',()=>({...version(c),scan:scan.code,verified_tracking:scan.tracking,verified_method:scan.match_kind,
      confirm_different:Boolean($('confirm-different')?.checked),note:$('note')?.value.trim() || ''}),()=>scanCase(c));
  }
  async function openLine(line) {
    const open = cases.find(c=>c.line_id===line && !c.ended_at);
    if (open) {reveal(open); await detail(open); return;}
    const item = await rpc('repair_order_item',{_line_id:line});
    intake(item);
  }
  async function start() {
    try {
      db = window.supabase;
      if (!db?.auth) throw Error('Could not connect to Invsto. Refresh and try again.');
      user = (await checked(db.auth.getSession())).session?.user;
      if (!user) {location.replace('index.html');return;}
      db.auth.onAuthStateChange?.((_event,session)=>{
        if (session?.user?.id!==user.id) location.replace('index.html');
      });
      if (!await rpc('can_access_customer_followups')) throw Error('Active inventory staff access required.');
      await refresh();
      message();
      const line = new URLSearchParams(location.search).get('line');
      if (line) await openLine(line);
    } catch (err) {message(err.message,true);}
  }
  $('quick-scan').onsubmit = event=>{event.preventDefault(); void checkLabel(null);};
  $('package-code').oninput = ()=>$('scan-error').textContent='';
  function filter() {pageSize=40; render();}
  $('sent-only').onchange = $('type').onchange = $('search').oninput = filter;
  $('refresh').onclick = async()=>{
    $('refresh').disabled=true;
    try {await refresh();message('Cases refreshed.');} catch(err) {message(err.message,true);}
    finally {$('refresh').disabled=false;}
  };
  document.querySelectorAll('[data-stage]').forEach(button=>button.onclick=()=>{
    currentStage=button.dataset.stage;
    message();
    filter();
  });
  $('cases').onclick = event=>{
    if (event.target.id==='reset') {$('type').value=$('search').value='';filter();return;}
    if (event.target.id==='more') {pageSize+=40;render();return;}
    const action = event.target.closest('[data-action]');
    if (!action) return;
    const c=cases.find(c=>c.id===action.closest('[data-case]').dataset.case);
    if (action.dataset.action==='next') nextStep(c);
    else void detail(c);
  };
  document.addEventListener('visibilitychange',()=>{
    if (user && !document.hidden && !panel.open && !busy) refresh().catch(error=>message(error.message,true));
  });
  setInterval(()=>document.querySelectorAll('[data-since]').forEach(el=>el.textContent=duration(el.dataset.since)),15000);
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else void start();
})();
