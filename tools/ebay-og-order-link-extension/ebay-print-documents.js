/* Read the selected eBay preview in its own frame. Never click Print, buy
   postage, or use the order attachment / tracking-number workflow here. */
(function () {
  'use strict';
  if (location.origin !== 'https://www.ebay.com' || !/^\/sh\/ord\/prt(?:\/widget)?\/?$/.test(location.pathname)) return;
  const MAX = 10 * 1024 * 1024;
  const controls = 'input[type="checkbox"][id*="documentSelections."]';
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'og-ebay-print-documents';
  button.style.cssText = 'font:600 14px/1.25 system-ui,sans-serif;padding:8px 16px;min-height:40px;max-width:100%;border-radius:24px;border:1px solid #145043;background:#145043;color:white;cursor:pointer;';
  let busy = false, previousUrl = '', previousSelection = '', staleUrl = '';
  function selection() {
    const size = document.querySelector('.page-size-group__button[aria-pressed="true"]')?.textContent.trim() || '';
    const documents = [...document.querySelectorAll(controls)].filter(input => input.checked).map(input => input.id.split('documentSelections.').pop());
    const url = document.querySelector('iframe#pdfFrame')?.src.split('#')[0] || '';
    return {size, documents, url, key: JSON.stringify([size, documents])};
  }
  function reason({size, documents, url}) {
    if (size && !/^4["″]?\s*[x×]\s*6["″]?$/i.test(size)) return 'Choose 4 × 6 in eBay for the Invsto shipping printer. Use eBay Print for letter paper.';
    if (!documents.length) return 'Select at least one document in eBay.';
    if (!url.startsWith('blob:' + location.origin + '/') || staleUrl === url ||
        document.querySelector('.action-buttons .btn--primary:disabled, .print-preview[aria-busy="true"]')) {
      return 'Wait for eBay to finish updating the preview. If it stays blank, reopen Print documents.';
    }
    return '';
  }
  function refresh() {
    const actions = document.querySelector('.print-documents-footer .action-buttons');
    if (!actions || !document.querySelector(controls)) return;
    if (button.nextElementSibling !== actions) actions.before(button);
    const current = selection();
    // A checkbox can change before eBay replaces the previous PDF, including
    // when eBay removes and recreates the whole preview element.
    if (previousSelection && current.key !== previousSelection) staleUrl = previousUrl;
    previousSelection = current.key;
    if (current.url) previousUrl = current.url;
    const problem = reason(current);
    const label = busy ? 'Opening Invsto…' : problem && current.size.startsWith('8.5') ? 'Invsto · 4 × 6 only' : 'Print through Invsto';
    if (button.textContent !== label) button.textContent = label;
    button.title = problem || 'Choose an Invsto computer, pages and copies for the current preview.';
    button.disabled = busy;
    button.style.opacity = busy || problem ? '0.75' : '1';
  }
  button.addEventListener('click', async event => {
    event.preventDefault();
    event.stopPropagation();
    if (!event.isTrusted || busy) return;
    refresh();
    const start = selection(), problem = reason(start);
    if (problem) { window.alert(problem); return; }
    busy = true;
    refresh();
    try {
      const response = await fetch(start.url, {signal: AbortSignal.timeout(15000)});
      if (response.status !== 200 || Number(response.headers.get('content-length')) > MAX) throw new Error('Could not open a complete eBay PDF under 10 MB.');
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.length || bytes.length > MAX) throw new Error('Choose an eBay PDF under 10 MB.');
      let binary = '';
      for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      const end = selection();
      if (!button.isConnected || end.url !== start.url || end.key !== start.key || reason(end)) throw new Error('The preview changed. Check the new pages and try again.');
      const result = await chrome.runtime.sendMessage({type: 'OG_EBAY_PRINT_DOCUMENTS',
        payload: {transferId: crypto.randomUUID(), base64: btoa(binary), documents: start.documents}});
      if (!result?.ok) throw new Error(result?.error || 'Invsto did not receive the documents.');
    } catch (error) {
      window.alert((error.message || 'The preview could not be opened.') + ' You can also use Download, then open Print stations → Print an eBay PDF in Invsto.');
    } finally {
      busy = false;
      refresh();
    }
  });
  document.addEventListener('change', refresh, true);
  new MutationObserver(refresh).observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['src','aria-pressed','aria-busy','checked']});
  refresh();
})();
