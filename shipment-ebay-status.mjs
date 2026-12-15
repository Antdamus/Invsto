// The carrier, the packing team, and eBay can each have different shipment evidence.
const statusNames = new Map([
  ['delivered', 'Delivered'], ['label_created', 'Label created'],
  ['no_tracking', 'No tracking added'], ['authenticator', 'On the way to authenticator'],
  ['in_transit', 'In transit'], ['out_for_delivery', 'Out for delivery'], ['shipped', 'Shipped'],
  ['no_delivery', 'No delivery shown'], ['unknown', 'Not verified'],
]);

export function ebayShipping(followup, now = Date.now()) {
  const snapshot = followup?.ebay_shipping || {};
  const delivery = followup?.delivery;
  const valid = value => Number.isFinite(Date.parse(value)) && Date.parse(value) <= now;
  const observed = valid(snapshot.checked) && statusNames.has(snapshot.status);
  const confirmed = valid(delivery?.at) || /^Delivered on [A-Za-z]+ \d{1,2}(?:, \d{4})?$/.test(delivery?.description || '');
  const evidenceTime = valid(delivery?.checked) ? delivery.checked : null;
  const authHold = (followup?.hold_memos || []).some(s => /within 24 hours of (?:order )?authentication/i.test(s));
  let status = 'unknown', checked = null;
  if (confirmed && (!observed || !evidenceTime || Date.parse(evidenceTime) >= Date.parse(snapshot.checked))) {
    status = 'delivered';
    checked = evidenceTime;
  } else if (observed) {
    status = snapshot.status;
    checked = snapshot.checked;
  } else if (valid(snapshot.browser_checked) && !delivery) {
    // The background reader recognizes delivery headings only. It cannot prove label creation.
    status = 'no_delivery';
    checked = snapshot.browser_checked;
  }
  const authentication = authHold || status === 'authenticator';
  return {
    status, label:statusNames.get(status), checked, authentication,
    tracking:observed ? snapshot.tracking || '' : '',
    stale:!!checked && now - Date.parse(checked) > 86400000,
  };
}

export function ebayOrderLink(number) {
  return 'https://www.ebay.com/mesh/ord/details?orderid=' + encodeURIComponent(number);
}

export function ebayCell(shipping, order, escape, date) {
  if (!order) return '—';
  const state = shipping || ebayShipping();
  const when = state.checked ? '<small>' + escape(date(state.checked)) + ' ET' + (state.stale ? ' · Recheck' : '') + '</small>' : '';
  return '<a target="_blank" rel="noopener" class="ebay-status ebay-' + state.status +
    '" href="' + ebayOrderLink(order) + '" title="Open order in Seller Hub">' + escape(state.label) + ' ↗</a>' + when;
}
