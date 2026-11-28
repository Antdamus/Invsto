/* Physical shipping-label verification shared by all packing screens. */
(function () {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let active = null, qrLibrary;
  async function rpc(db, name, args) {
    const {data, error} = await db.rpc(name, args);
    if (error) throw error;
    return data;
  }
  function loadQR() {
    return qrLibrary ||= new Promise((resolve, reject) => {
      if (window.ZXingBrowser?.BrowserQRCodeSvgWriter) return resolve();
      const script = document.createElement('script');
      script.src = new URL('vendor/zxing-browser-0.1.5.min.js', base);
      script.onload = resolve;
      script.onerror = () => {qrLibrary = null; reject(Error('Use the phone link below; the QR code could not load.'));};
      document.head.append(script);
    });
  }
  function makePanel(phone) {
    const panel = document.createElement(phone ? 'section' : 'dialog');
    panel.className = 'label-scan-panel';
    panel.innerHTML = `<header><div><span class="label-scan-eyebrow">REQUIRED PACKAGE CHECK</span><h2 id="label-scan-title">Scan the shipping label</h2></div>${phone ? '' : '<button type="button" data-label-close aria-label="Cancel label check">×</button>'}</header>
      <p class="label-scan-intro">Scan the label attached to the package you are sending. It must match the saved label for these items.</p>
      <div class="label-scan-customer" data-label-customer></div>
      <p class="label-scan-progress" data-label-progress>Loading the saved shipment…</p>
      <ul class="label-scan-items" data-label-items></ul>
      <form data-label-form><label for="shipping-label-scan-input">Package tracking barcode</label>
        <div class="label-scan-input-row"><input id="shipping-label-scan-input" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Scan with your barcode reader" maxlength="256" aria-describedby="label-scan-help"><button type="submit">Check label</button></div>
        <button type="button" class="label-scan-camera" data-scan-target="shipping-label-scan-input" data-scan-mode="tracking" data-scan-verification="true" data-scan-hint="Check this physical label against the selected shipment.">Scan with camera</button>
        <p id="label-scan-help" class="label-scan-help">Extra barcode numbers are handled automatically. A partial scan needs at least 12 characters and must identify just one saved label.</p>
      </form>
      <p class="label-scan-status" data-label-status role="status" aria-live="polite"></p>
      ${phone ? '<p class="label-scan-help">Leave this page open while packing. The result appears on your computer automatically.</p>' : `<details class="label-scan-pair"><summary>Use my phone to scan</summary><p>Open your phone camera and scan this QR code. Sign in to Invsto on the phone, then scan the package label.</p><div data-label-qr></div><a data-label-link target="_blank" rel="noopener">Open phone scanner</a><button type="button" data-label-copy>Copy phone link</button><p data-label-connection>Waiting for your phone</p></details><footer><button type="button" data-label-cancel>Go back</button><button type="button" data-label-continue disabled>Match label to continue</button></footer>`}`;
    if (!phone) panel.setAttribute('aria-labelledby','label-scan-title');
    return panel;
  }
  function controller(db, sid, panel, phone, resolve, reject) {
    const find = name => panel.querySelector(`[data-label-${name}]`);
    let stopped = false, checking = false, refreshing = false, latest = null, timer, generation = 0;
    const input = panel.querySelector('#shipping-label-scan-input');
    function status(message, error = false) {find('status').textContent = message; find('status').classList.toggle('is-error',error);}
    function render(state) {
      latest = state;
      const items = state.items || [], matched = items.filter(i => i.matched).length;
      find('customer').textContent = [...new Set(items.map(i => i.customer))].join(' · ');
      find('progress').textContent = state.completed ? 'Shipment closed · label check saved' : `${matched} of ${items.length} items matched · ${String(state.platform || '').replace('ebay','eBay').replace('tiktok','TikTok').replace('whatnot','Whatnot')}`;
      find('items').innerHTML = items.map(i => `<li class="${i.matched ? 'is-matched' : ''}"><span class="label-scan-mark" aria-hidden="true">${i.matched ? '✓' : '○'}</span><div><strong>${esc(i.title)}</strong><small>Order ${esc(i.order_number)} · Qty ${esc(i.quantity)}</small>${i.matched ? `<small class="label-scan-match">${i.match_kind === 'unique_partial' ? 'Unique partial match' : 'Label matched'} · …${esc(i.tracking?.slice(-8))}</small>` : ''}</div></li>`).join('');
      panel.classList.toggle('is-ready',Boolean(state.ready && state.valid));
      find('continue')?.toggleAttribute('disabled',!state.ready || !state.valid || state.completed);
      if (find('continue')) find('continue').textContent = state.ready ? 'Label verified · continue closing' : 'Match every item to continue';
      if (find('connection')) find('connection').textContent = state.phone_connected ? 'Phone connected · scans appear here' : 'Waiting for your phone';
      if (!state.valid) status('The items or saved label changed. Go back and start a new check.',true);
      if (state.completed) {status('Done. The shipment was closed and the label check is saved.');find('form').hidden = true;}
      else if (state.ready && state.valid && !checking) status(phone ? 'Label matched. Return to the computer to finish closing.' : 'Label matched. Keep this label with these items, then continue.');
    }
    async function refresh() {
      if (stopped || refreshing || checking || document.hidden) return;
      refreshing = true;
      const revision = generation;
      try {const data = await rpc(db,'read_shipping_label_scan',{_session_id:sid,_claim_phone:phone}); if (!stopped && revision === generation) render(data);}
      catch (error) {if (!stopped && revision === generation) {latest = null;find('continue')?.setAttribute('disabled','');status(error.message,true);}}
      finally {refreshing = false;}
    }
    async function scan(source) {
      if (checking || stopped) return;
      checking = true;
      generation++;
      find('continue')?.setAttribute('disabled','');
      find('form').querySelectorAll('button').forEach(b => b.disabled = true);
      status('Checking the saved label…');
      try {
        const state = await rpc(db,'verify_shipping_label_scan',{_session_id:sid,_scan:input.value,_source:source});
        if (stopped) return;
        render(state);status(state.message,!state.ok);
        if (state.ok) input.value = '';else input.select();
      } catch (error) {if (!stopped) {latest = null;status(error.message,true);}}
      finally {checking = false;if (!stopped) {find('form').querySelectorAll('button').forEach(b => b.disabled = false);input.focus({preventScroll:true});}}
    }
    function stop() {stopped = true;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);}
    async function cancel() {
      if (stopped) return;
      stop();if (!phone) {panel.close();panel.remove();active = null;}
      try {await rpc(db,'cancel_shipping_label_scan',{_session_id:sid});} catch (_) { /* Server expiry still prevents reuse. */ }
      reject?.(Error('Label check cancelled. The selected items have not been closed.'));
    }
    find('form').onsubmit = event => {event.preventDefault();void scan('scanner');};
    // The camera reader emits change only after the worker selects Use code.
    input.addEventListener('change',event => {if (!event.isTrusted && input.value) void scan('camera');});
    find('close')?.addEventListener('click',cancel);find('cancel')?.addEventListener('click',cancel);
    panel.addEventListener('cancel',event => {event.preventDefault();void cancel();});
    panel.addEventListener('keydown',event => event.stopPropagation());
    panel.addEventListener('click',event => {if (!event.target.closest('[data-scan-target]')) event.stopPropagation();});
    find('continue')?.addEventListener('click',async () => {
      if (checking || !latest?.ready || !latest?.valid) return;
      find('continue').disabled = true;
      try {
        const current = await rpc(db,'read_shipping_label_scan',{_session_id:sid});
        if (stopped) return;
        render(current);
        if (!current.ready || !current.valid || current.completed) return;
        stop();panel.close();panel.remove();active = null;resolve(sid);
      } catch (error) {status(error.message,true);}
    });
    if (!phone) {
      const url = new URL('shipping-label-scan.html',base);url.hash = `check=${sid}`;
      find('link').href = url.href;
      find('copy').onclick = async () => {try {await navigator.clipboard.writeText(url.href);find('copy').textContent = 'Link copied';} catch (_) {status('Open the phone scanner link, then copy its address.',true);}};
      panel.querySelector('details').addEventListener('toggle',async event => {
        if (!event.target.open || find('qr').childElementCount) return;
        try {await loadQR();if (!stopped) find('qr').append(new window.ZXingBrowser.BrowserQRCodeSvgWriter().write(url.href,224,224));}
        catch (error) {status(error.message,true);}
      });
    }
    void refresh();timer = setInterval(refresh,2000);document.addEventListener('visibilitychange',refresh);
    return {stop,cancel};
  }
  async function ensure({db,platform,lineIds}) {
    if (active) throw Error('Finish the open label check first.');
    // Reserve before the first await so double taps cannot create two checks.
    active = {starting:true};
    let sid;
    try {sid = await rpc(db,'begin_shipping_label_scan',{_platform:platform,_line_ids:[...new Set(lineIds.map(String))]});}
    catch (error) {active = null;throw error;}
    return new Promise((resolve,reject) => {
      const panel = makePanel(false);document.body.append(panel);panel.showModal();
      active = controller(db,sid,panel,false,resolve,reject);
      panel.querySelector('input').focus();
    });
  }
  async function initPhone() {
    const root = document.getElementById('label-scan-phone');if (!root) return;
    const sid = new URLSearchParams(location.hash.slice(1)).get('check');
    const state = document.getElementById('label-phone-status'), login = document.getElementById('label-phone-login');
    if (!/^[a-f0-9-]{36}$/i.test(sid || '')) {state.textContent = 'Open the QR code or phone link from your packing screen.';return;}
    const db = window.supabaseClient;
    async function connect() {
      const {data,error} = await db.auth.getSession();if (error) throw error;
      if (!data.session) {login.hidden = false;state.textContent = 'Sign in with your Invsto worker account to connect to the packing screen.';return;}
      await rpc(db,'read_shipping_label_scan',{_session_id:sid,_claim_phone:true});
      login.hidden = true;state.textContent = 'Connected to the packing screen';
      const panel = makePanel(true);root.replaceChildren(panel);active = controller(db,sid,panel,true);
    }
    login.onsubmit = async event => {
      event.preventDefault();const button = login.querySelector('button');button.disabled = true;
      try {
        const {error} = await db.auth.signInWithPassword({email:login.elements.email.value.trim(),password:login.elements.password.value});
        if (error) throw error;login.elements.password.value = '';await connect();
      } catch (error) {state.textContent = error.message;} finally {button.disabled = false;}
    };
    try {await connect();} catch (error) {state.textContent = error.message;}
  }
  window.ShippingLabelScan = {ensure};
  if (document.getElementById('label-scan-phone')) {
    if (window.supabaseClient) void initPhone();else document.addEventListener('supabase-ready',initPhone,{once:true});
  }
  window.addEventListener('pagehide',() => active?.stop?.());
})();
