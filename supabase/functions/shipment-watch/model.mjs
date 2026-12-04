const states = new Set(['PRE_TRANSIT','TRANSIT','DELIVERED','RETURNED','FAILURE','UNKNOWN']);
const acceptance = new Set(['package_accepted','package_arrived','package_departed','package_processed','out_for_delivery','package_delivered','package_forwarded']);
const movement = new Set([...acceptance,'package_processing','delivery_attempted','notice_left','delivered']);
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const tracking = value => String(value || '').replace(/[\s-]/g,'').toUpperCase();

// Do not interpret manifest creation, label purchase, or a worker's barcode scan as carrier possession.
export function trackingEvent(data, expected, {source = 'webhook'} = {}) {
  if (!data || data.test === true || tracking(data.tracking_number) !== expected.tracking_number || data.carrier !== expected.carrier) throw new Error('Tracking identity mismatch');
  const current = data.tracking_status || {};
  const status = states.has(current.status) && (date(current.status_date) || ['PRE_TRANSIT','UNKNOWN'].includes(current.status)) ? current.status : 'UNKNOWN';
  const events = [...(Array.isArray(data.tracking_history) ? data.tracking_history : []),current];
  const valid = events.filter(e => date(e?.status_date));
  const possession = valid.filter(e => ['TRANSIT','DELIVERED','RETURNED'].includes(e.status) || acceptance.has(e.substatus?.code));
  const accepted = possession.map(e => date(e.status_date)).sort()[0] || null;
  const delivered = valid.filter(e => e.status === 'DELIVERED').map(e => date(e.status_date)).sort()[0] || null;
  // Carrier event times, never object_updated/check time. Delay/scheduling notices do not restart the clock.
  // Shippo also documents TRANSIT events without a substatus as carrier scans.
  const lastMovement = valid.filter(e => movement.has(e.substatus?.code) || (!e.substatus?.code && ['TRANSIT','DELIVERED'].includes(e.status)))
    .map(e => date(e.status_date)).sort().at(-1) || null;
  // A replayed webhook (or a response without history) cannot prove that no newer scan exists.
  // Webhooks still advance movement/delivery immediately; only a fresh API lookup certifies absence.
  const historyChecked = source === 'poll' && Array.isArray(data.tracking_history) && data.tracking_history.length > 0
    && data.tracking_history.every(e => date(e?.status_date)) && !!date(current.status_date)
    && valid.every(e => date(e.status_date) <= date(current.status_date));
  // Missing dates cannot prove delivery or acceptance.
  return {tracking_number:expected.tracking_number,carrier:expected.carrier,status,
    status_at:date(current.status_date),details:String(current.status_details || current.substatus?.text ||
      (status === 'UNKNOWN' ? (Array.isArray(data.messages) ? data.messages.map(m => m.text || m.message || m.code || '').filter(Boolean).join('; ') : '') || 'The carrier returned no usable tracking status. Delivery and acceptance remain unconfirmed.' : '')).slice(0,500),
    accepted_at:accepted,delivered_at:delivered,last_movement_at:lastMovement,
    movement_checked:historyChecked,movement_check_source:source === 'poll' ? 'carrier_poll' : 'webhook'};
}

export function providerError(status) {
  if ([401,403].includes(status)) return 'Shippo authorization failed. An administrator needs to check the connection.';
  if (status === 429) return 'Shippo rate limit reached. A later check is scheduled.';
  if (status === 404) return 'The carrier has not returned tracking information for this number.';
  if (status >= 500) return 'Shippo is temporarily unavailable. A later check is scheduled.';
  return 'The tracking request could not be completed. Review the carrier and full tracking number.';
}
