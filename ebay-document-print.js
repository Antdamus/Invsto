/* Print-only PDFs come from the eBay preview or a staff-selected download. */
(function () {
  'use strict';
  const panel = document.getElementById('ebay-documents');
  const params = new URLSearchParams(location.search);
  if (params.has('onlinePrint') || (params.has('onlinePrintTransfer') && params.get('ebayDocuments') !== '1')) {
    panel.hidden = true;
    return;
  }
  const transfer = params.get('onlinePrintTransfer');
  const picker = panel.querySelector('[data-choose]'), preview = panel.querySelector('[data-preview]');
  const status = panel.querySelector('[data-status]'), file = panel.querySelector('input');
  let bytes, title, busy = false, previewUrl;
  function reset() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = bytes = null;
    preview.hidden = picker.disabled = true;
    preview.removeAttribute('href');
  }
  function errorText(error) {
    return error?.cancelled ? 'Printing cancelled. Choose a printer to try again.' :
      error?.message || 'Could not prepare the documents. Check Print stations before retrying.';
  }
  async function choose() {
    if (!bytes || busy) return;
    busy = picker.disabled = file.disabled = true;
    try {
      const result = await window.shippingLabelPrint.printEbayDocuments({bytes, title});
      reset();
      status.textContent = result.message;
      if (transfer) window.postMessage({type:'OG_ONLINE_PRINT_COMPLETE', result:result.message}, location.origin);
      document.getElementById('print-refresh')?.click();
    } catch (error) {
      status.textContent = errorText(error);
    } finally {
      busy = file.disabled = false;
      picker.disabled = !bytes;
    }
  }
  async function prepare(value, name) {
    if (!value.length || value.length > window.shippingPdf.MAX_BYTES) throw new Error('Choose a complete PDF under 10 MB.');
    await window.shippingLabelPrint.assertComplete(value);
    const prepared = await window.shippingPdf.prepareEbayDocuments(value);
    const {count, fitted} = prepared;
    title = name;
    bytes = prepared.bytes;
    previewUrl = URL.createObjectURL(new Blob([bytes], {type:'application/pdf'}));
    preview.href = previewUrl;
    preview.hidden = picker.disabled = false;
    status.textContent = title + ' · ' + count + (count === 1 ? ' page' : ' pages') + ' ready.' +
      (fitted ? ' Adjusted the eBay layout to 4 × 6 without cropping.' : '');
  }
  picker.addEventListener('click', choose);
  if (!transfer) {
    if (params.get('ebayDocuments') === '1') panel.querySelector('details').open = true;
    file.addEventListener('change', async () => {
      const selected = file.files[0];
      if (busy || !selected) return;
      reset();
      file.disabled = true;
      status.textContent = 'Checking PDF…';
      try {
        if (selected.size > window.shippingPdf.MAX_BYTES) throw new Error('Choose a PDF under 10 MB.');
        await prepare(new Uint8Array(await selected.arrayBuffer()), 'eBay · ' + selected.name.slice(0, 150));
      } catch (error) { status.textContent = errorText(error); }
      finally { file.value = ''; file.disabled = false; }
    });
    return;
  }
  panel.querySelector('details').open = true;
  panel.querySelector('[data-file-label]').hidden = true;
  status.textContent = 'Receiving the selected documents from eBay…';
  const request = () => window.postMessage({type:'OG_ONLINE_PRINT_READY'}, location.origin);
  const timeout = setTimeout(() => {
    status.textContent = 'No PDF received. Reload the OG extension and reopen Print documents in eBay.';
  }, 15000);
  async function receive(event) {
    if (event.source !== window || event.origin !== location.origin) return;
    if (event.data?.type === 'OG_EBAY_PRINT_BRIDGE_READY') { request(); return; }
    if (event.data?.type !== 'OG_ONLINE_PRINT_DATA') return;
    const payload = event.data.payload;
    if (!payload?.error && (payload?.transferId !== transfer || payload?.marketplace !== 'ebay')) return;
    window.removeEventListener('message', receive);
    clearTimeout(timeout);
    if (payload.error) { status.textContent = payload.error; return; }
    if (payload.completed) { status.textContent = payload.result; return; }
    try {
      if (typeof payload.base64 !== 'string' || payload.base64.length > 13981016) throw new Error('Choose a PDF under 10 MB.');
      await prepare(Uint8Array.from(atob(payload.base64), c => c.charCodeAt(0)), payload.title);
      await choose();
    } catch (error) { status.textContent = errorText(error); }
  }
  window.addEventListener('message', receive);
  request();
})();
