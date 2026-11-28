const states = new Set(['PRE_TRANSIT','TRANSIT','DELIVERED','RETURNED','FAILURE','UNKNOWN']);
const acceptance = new Set(['package_accepted','package_arrived','package_departed','package_processed','out_for_delivery','package_delivered','package_forwarded']);
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const tracking = value => String(value || '').replace(/[\s-]/g,'').toUpperCase();

// Do not interpret manifest creation, label purchase, or a worker's barcode scan as carrier possession.
export function trackingEvent(data, expected) {
  if (!data || data.test === true || tracking(data.tracking_number) !== expected.tracking_number || data.carrier !== expected.carrier) throw new Error('Tracking identity mismatch');
  const current = data.tracking_status || {};
  const status = states.has(current.status) && (date(current.status_date) || ['PRE_TRANSIT','UNKNOWN'].includes(current.status)) ? current.status : 'UNKNOWN';
  const events = [...(Array.isArray(data.tracking_history) ? data.tracking_history : []),current];
  const valid = events.filter(e => date(e.status_date));
  const possession = valid.filter(e => ['TRANSIT','DELIVERED','RETURNED'].includes(e.status) || acceptance.has(e.substatus?.code));
  const accepted = possession.map(e => date(e.status_date)).sort()[0] || null;
  const delivered = valid.filter(e => e.status === 'DELIVERED').map(e => date(e.status_date)).sort()[0] || null;
  // Missing dates cannot prove delivery or acceptance.
  return {tracking_number:expected.tracking_number,carrier:expected.carrier,status,
    status_at:date(current.status_date),details:String(current.status_details || current.substatus?.text || '').slice(0,500),
    accepted_at:accepted,delivered_at:delivered};
}

export function providerError(status) {
  if ([401,403].includes(status)) return 'Shippo authorization failed. An administrator needs to check the connection.';
  if (status === 429) return 'Shippo rate limit reached. A later check is scheduled.';
  if (status === 404) return 'The carrier has not returned tracking information for this number.';
  if (status >= 500) return 'Shippo is temporarily unavailable. A later check is scheduled.';
  return 'The tracking request could not be completed. Review the carrier and full tracking number.';
}
