(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const id = new URLSearchParams(location.hash.slice(1)).get('scan');
  const login = $('phone-login'), form = $('phone-scan'), retry = $('phone-retry');
  const state = $('phone-status');
  let db, item, sending = false;
  const request = (action, args = {}) => CglPhone.rpc(db, action, {_id:id, ...args});
  function fail(error) {
    const ended = ['42501', '22023', 'P0002'].includes(error.code);
    state.textContent = error.message || 'Could not connect. Please try again.';
    form.hidden = ended || !item;
    retry.hidden = ended || !login.hidden || !form.hidden;
  }
  function sent(result) {
    form.hidden = retry.hidden = true;
    $('phone-sent').hidden = false;
    $('phone-result').textContent = result.value;
    state.textContent = 'Scan complete';
  }
  async function connect() {
    retry.hidden = true;
    try {
      const {data,error} = await db.auth.getSession();
      if (error) throw error;
      if (!data.session) {
        login.hidden = false;
        state.textContent = 'Sign in with your Invsto account to connect.';
        return;
      }
      login.hidden = true;
      item = await request('claim');
      $('phone-order').textContent = (item.platform === 'ebay' ? 'eBay' : 'TikTok') + ' · ' + item.order;
      $('phone-watch').textContent = item.title;
      $('phone-item').hidden = false;
      if (item.value) return sent(item);
      state.textContent = 'Connected. Check the watch before scanning.';
      form.hidden = false;
    } catch (error) { fail(error); }
  }
  async function send(kind, text) {
    if (sending || !item || form.hidden) return;
    const value = text.trim();
    const manual = () => {
      $('phone-kind').value = kind; $('phone-code').value = value;
      form.querySelector('details').open = true;
    };
    if (!value || value.length > (kind === 'qr' ? 2048 : 120) || /[\x00-\x1f\x7f]/.test(value) ||
        (kind === 'qr' && (/^https?:\/\/[^/]+\/(?:.*\/)?cgl-phone\.html/i.test(value) ||
         (/^[a-z][\w+.-]*:/i.test(value) && !/^https?:\/\//i.test(value))))) {
      state.textContent = 'Scan the code printed on the certificate or check your entry.'; return;
    }
    sending = $('phone-fields').disabled = true;
    state.textContent = 'Sending scan…';
    try {
      const result = await request('send', {_kind:kind, _value:value});
      if (result.id !== id || result.line_id !== item.line_id || result.value !== value) throw Error('Scan could not be confirmed. Try again.');
      sent(result);
    } catch (error) { manual(); fail(error); }
    finally { sending = $('phone-fields').disabled = false; }
  }
  function init() {
    db = window.supabaseClient;
    if (!db || !window.CglPhone) {state.textContent = 'Invsto could not load. Refresh to reconnect.';return;}
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id || '')) {
      state.textContent = 'Choose Scan with phone on the computer and scan the QR code.';return;
    }
    retry.onclick = connect;
    login.onsubmit = async e => {
      e.preventDefault();
      const btn = login.querySelector('button'); btn.disabled = true;
      try {
        const {error} = await db.auth.signInWithPassword({email:login.elements.email.value.trim(), password:login.elements.password.value});
        if (error) throw error;
        login.elements.password.value = ''; await connect();
      } catch (error) {fail(error);} finally {btn.disabled = false;}
    };
    form.onsubmit = e => {e.preventDefault();void send($('phone-kind').value, $('phone-code').value);};
    for (const kind of ['qr','report']) {
      $('phone-' + kind).onchange = e => void send(kind, e.target.value);
    }
    void connect();
  }
  window.addEventListener('hashchange', () => location.reload());
  document.addEventListener('DOMContentLoaded', init, {once:true});
})();
