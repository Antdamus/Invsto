/* Shared by order certificates, the phone scanner and the serial stack picker. */
(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  const $ = id => document.getElementById(id);
  let library;
  async function drawQR(element, url) {
    if (!window.ZXingBrowser?.BrowserQRCodeSvgWriter) {
      library ||= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = new URL('vendor/zxing-browser-0.1.5.min.js', base);
        script.onload = resolve;
        script.onerror = () => { library = null; reject(Error('QR unavailable. Copy the phone link instead.')); };
        document.head.append(script);
      });
      await library;
    }
    element.replaceChildren(new window.ZXingBrowser.BrowserQRCodeSvgWriter().write(url.href, 224, 224));
  }
  async function rpc(db, action, args) {
    const {data, error} = await db.rpc('cgl_phone_scan', {_action:action, ...args});
    if (error) throw error;
    return data;
  }
  function mount(dialog, platform, getLine, db) {
    const box = document.createElement('div');
    box.className = 'certificate-pair';
    box.innerHTML = `<button id="certificate-phone" type="button" aria-controls="certificate-pair-panel" aria-expanded="false">
      <svg width="16" height="20" viewBox="0 0 16 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="1" width="12" height="18" rx="2.5"/><path d="M6 16h4"/></svg>Scan with phone</button>
      <section id="certificate-pair-panel" hidden aria-label="Connect a phone">
        <div id="certificate-pair-qr"></div><div><strong>Scan this code with your phone camera</strong>
        <p>Sign in to Invsto, then scan the code on the certificate. Review the result here before saving.</p>
        <a id="certificate-pair-link" target="_blank" rel="noopener noreferrer" hidden>Open phone scanner ↗</a>
        <button type="button" id="certificate-pair-copy" hidden>Copy phone link</button>
        <p id="certificate-pair-state" role="status"></p>
        <button type="button" id="certificate-pair-use" hidden>Use phone scan</button>
        <button type="button" id="certificate-pair-stop">Cancel scan</button></div>
      </section>`;
    dialog.querySelector('.certificate-scan-row').after(box);
    const panel = $('certificate-pair-panel'), toggle = $('certificate-phone');
    const qr = $('certificate-pair-qr'), link = $('certificate-pair-link'), copy = $('certificate-pair-copy');
    const use = $('certificate-pair-use'), state = $('certificate-pair-state');
    let current;
    const valid = task => current === task && dialog.open && getLine() === task.line;
    const close = id => rpc(db(), 'close', {_id:id}).catch(() => {}); // Server expiry also handles tab closure.
    function stop() {
      const task = current;
      current = null;
      if (task) {
        clearTimeout(task.timer);
        if (task.id) void close(task.id);
      }
      panel.hidden = true;
      qr.replaceChildren();
      link.hidden = copy.hidden = use.hidden = true;
      link.removeAttribute('href');
      copy.textContent = 'Copy phone link';
      use.onclick = null;
      state.textContent = '';
      toggle.setAttribute('aria-expanded', 'false');
    }
    function message(text, error = false) {
      $('certificate-status').textContent = text;
      $('certificate-status').classList.toggle('is-error', error);
    }
    function accept(task, result) {
      const report = result.kind === 'report';
      const input = $(report ? 'certificate-report' : 'certificate-qr');
      const fill = () => {
        if (!valid(task) || input.matches(':disabled')) return;
        stop();
        if (report) input.closest('details').open = true;
        input.value = result.value;
        input.dispatchEvent(new Event('input', {bubbles:true}));
        message(report ? 'Report number received. Add a certificate link or copy before saving.' :
          'Phone scan received. Check the certificate belongs to this watch, then save it.');
        input.scrollIntoView({block:'nearest'});
      };
      if (input.value.trim() && input.value.trim() !== result.value) {
        qr.replaceChildren();
        use.hidden = false;
        link.hidden = copy.hidden = true;
        state.textContent = 'A ' + (report ? 'report number' : 'certificate link') + ' is already entered. Replace it with ' + result.value + '?';
        use.onclick = fill;
      } else fill();
    }
    async function poll(task) {
      if (!valid(task) || task.reading || task.received) return;
      clearTimeout(task.timer);
      task.reading = true;
      try {
        if (document.hidden || $('certificate-fields').disabled) return;
        const data = await rpc(db(), 'read', {_id:task.id});
        if (!valid(task)) return;
        if (data.id !== task.id || data.line_id !== task.line || data.platform !== platform) {
          stop(); message('The item changed. Start a new phone scan.', true); return;
        }
        if (data.value && !$('certificate-fields').disabled) {
          task.received = true; accept(task, data); return;
        }
        state.textContent = data.connected ? 'Phone connected. Waiting for the certificate…' : 'Waiting for your phone · Code valid for 15 minutes';
      } catch (error) {
        if (!valid(task)) return;
        if (['P0002','42501','22023'].includes(error.code)) { stop(); message(error.message, true); return; }
        state.textContent = 'Connection interrupted. Retrying…';
      } finally {
        task.reading = false;
        if (valid(task) && !task.received && !document.hidden) task.timer = setTimeout(() => poll(task), 1800);
      }
    }
    toggle.onclick = async () => {
      if (current) { stop(); return; }
      const task = current = {line:getLine()};
      toggle.setAttribute('aria-expanded', 'true');
      message(''); panel.hidden = false; state.textContent = 'Creating a code for this watch…';
      try {
        const data = await rpc(db(), 'start', {_platform:platform, _line_id:task.line});
        if (!valid(task)) { void close(data.id); return; }
        task.id = data.id;
        if (data.line_id !== task.line || data.platform !== platform) throw Error('Reopen this watch to scan.');
        const url = new URL('cgl-phone.html', base);
        url.hash = 'scan=' + task.id;
        link.href = url.href;
        link.hidden = copy.hidden = false;
        void poll(task);
        const target = document.createElement('div'); qr.replaceChildren(target);
        try { await drawQR(target, url); }
        catch { if (valid(task)) target.textContent = 'QR unavailable. Copy the link instead.'; }
      } catch (error) {
        if (valid(task)) { stop(); message(error.message || 'Could not start a phone scan. Try again.', true); }
      }
    };
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(link.href); copy.textContent = 'Link copied'; }
      catch { state.textContent = 'Press and hold Open phone scanner to copy the link.'; }
    };
    $('certificate-pair-stop').onclick = stop;
    $('certificate-form').addEventListener('reset', stop);
    dialog.addEventListener('close', stop);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && current?.id) void poll(current);
    });
  }
  window.CglPhone = {drawQR, mount, rpc};
})();
