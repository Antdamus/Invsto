const states = new Set(['PRE_TRANSIT','TRANSIT','DELIVERED','RETURNED','FAILURE','UNKNOWN']);
const acceptance = new Set(['package_accepted','package_arrived','package_departed','package_processed','out_for_delivery','package_delivered','package_forwarded']);
const movement = new Set([...acceptance,'package_processing','delivery_attempted','notice_left','delivered']);
// Holds and pickup notices show carrier handling but do not restart the movement clock.
const handling = new Set([...movement,'package_held','pickup_available','package_damaged','location_inaccessible']);
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const tracking = value => String(value || '').replace(/[\s-]/g,'').toUpperCase();

// Shippo can supply a delivery day at midnight UTC. Keep that calendar day
// intact and use the report's Eastern time for an actual timed estimate.
const eastern = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
function deliveryDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d))?$/.test(value)) return null;
  const day = value.slice(0,10);
  if (!date(value) || date(day)?.slice(0,10) !== day) return null;
  return value.length === 10 || /T00:00(?::00(?:\.0+)?)?(?:Z|\+00:?00)$/.test(value) ? day : eastern.format(Date.parse(value));
}

// Do not interpret manifest creation, label purchase, or a worker's barcode scan as carrier possession.
export function trackingEvent(data, expected, {source = 'webhook'} = {}) {
  if (!data || data.test === true || tracking(data.tracking_number) !== expected.tracking_number || data.carrier !== expected.carrier) throw new Error('Tracking identity mismatch');
  const current = data.tracking_status || {};
  const status = states.has(current.status) && (date(current.status_date) || ['PRE_TRANSIT','UNKNOWN'].includes(current.status)) ? current.status : 'UNKNOWN';
  const events = [...(Array.isArray(data.tracking_history) ? data.tracking_history : []),current];
  const valid = events.filter(e => date(e?.status_date));
  // Keep only physical scans. Label creation, scheduling and delay notices are
  // not handoffs, even if a carrier calls a delay TRANSIT. The current event
  // often repeats the last history row.
  const byScan = new Map();
  for (const e of valid) {
    const code = e.substatus?.code;
    const kind = e.status === 'DELIVERED' ? 'delivered' : e.status === 'RETURNED' ? 'returned'
      : handling.has(code) ? code : !code && e.status === 'TRANSIT' ? 'transit' : null;
    if (!kind) continue;
    const at = date(e.status_date);
    const key = at + '/' + kind;
    const details = String(e.status_details || e.substatus?.text || '').trim().slice(0,240);
    if (!byScan.has(key) || details) byScan.set(key,{at,kind,details});
  }
  const scans = [...byScan.values()].sort((a,b) => a.at.localeCompare(b.at));
  const accepted = scans[0]?.at || null;
  const delivered = valid.filter(e => e.status === 'DELIVERED').map(e => date(e.status_date)).sort()[0] || null;
  const lastMovement = scans.filter(s => s.kind === 'transit' || movement.has(s.kind)).at(-1)?.at || null;
  // A replayed webhook (or a response without history) cannot prove that no newer scan exists.
  // Webhooks still advance movement/delivery immediately; only a fresh API lookup certifies absence.
  const historyChecked = source === 'poll' && Array.isArray(data.tracking_history) && data.tracking_history.length > 0
    && data.tracking_history.every(e => date(e?.status_date)) && !!date(current.status_date)
    && valid.every(e => date(e.status_date) <= date(current.status_date));
  // Missing dates cannot prove delivery or acceptance.
  return {tracking_number:expected.tracking_number,carrier:expected.carrier,status,
    status_at:date(current.status_date),details:String(current.status_details || current.substatus?.text ||
      (status === 'UNKNOWN' ? (Array.isArray(data.messages) ? data.messages.map(m => m.text || m.message || m.code || '').filter(Boolean).join('; ') : '') || 'The carrier returned no usable tracking status. Delivery and acceptance remain unconfirmed.' : '')).slice(0,500),
    accepted_at:accepted,delivered_at:delivered,last_movement_at:lastMovement,scans,
    // original_eta can survive a withdrawal and is not the current ETA.
    estimated_delivery_date:status === 'TRANSIT' || status === 'PRE_TRANSIT' ? deliveryDay(data.eta) : null,
    movement_checked:historyChecked,movement_check_source:source === 'poll' ? 'carrier_poll' : 'webhook'};
}

export function providerError(status) {
  if ([401,403].includes(status)) return 'Shippo authorization failed. An administrator needs to check the connection.';
  if (status === 429) return 'Shippo rate limit reached. A later check is scheduled.';
  if (status === 404) return 'The carrier has not returned tracking information for this number.';
  if (status >= 500) return 'Shippo is temporarily unavailable. A later check is scheduled.';
  return 'The tracking request could not be completed. Review the carrier and full tracking number.';
}
