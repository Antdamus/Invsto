// Shipment Watch and the funds report share the same pickup evidence. A fresh
// UNKNOWN response is different from PRE_TRANSIT, an error or an expired check.
export const updateLabels = {
  needs_carrier: 'Confirm carrier',
  review: 'Check shipping label',
  exception: 'Carrier reported a problem',
  failed: 'Tracking check failed',
  stale: 'Tracking check out of date',
  unavailable: 'Check tracking details',
  unverified: 'First tracking check pending',
  pending: 'Awaiting carrier update',
};

export function updateReason(p, now = Date.now()) {
  if (['needs_carrier','review','exception'].includes(p.state)) return p.state;
  if (p.check_failed || p.last_error) return 'failed';
  if (p.state === 'unverified') return 'unverified';
  if (p.state !== 'unavailable') return 'unavailable';
  const checked = Date.parse(p.last_checked_at);
  if (!p.carrier || !String(p.tracking_number || '').trim() || !Number.isFinite(checked) || checked > now) return 'unavailable';
  if (now - checked > 12 * 3600000) return 'stale';
  return 'pending';
}

export const waitingForUpdate = key => key === 'pending' || key === 'unverified';
export function updateHeading(reasons) {
  if (reasons.every(waitingForUpdate)) return updateLabels.pending;
  return reasons.some(waitingForUpdate) ? 'Carrier updates & issues' : 'Tracking needs attention';
}

export const pickupNote = 'Tracking number saved. We haven’t received a pickup scan yet. Scans can take time to appear after handoff.';
