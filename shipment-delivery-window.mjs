// This is the seller's follow-up time. Seller Hub supplies its own release estimates.
const HOUR = 3600000;
const localDate = new Intl.DateTimeFormat('en-CA', {
  timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit'
});

// A bare date or a timestamp without a zone cannot establish an exact 48-hour cutoff.
export function verifiedTime(value, now) {
  if (typeof value !== 'string' || !/[T ]\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return false;
  const at = Date.parse(value);
  return Number.isFinite(at) && at <= now;
}

export function deliveryWindow(deliveredAt, now = Date.now()) {
  if (!verifiedTime(deliveredAt, now)) return null;
  const start = Date.parse(deliveredAt);
  const due = start + 48 * HOUR;
  return {
    deliveryDay: localDate.format(start),
    elapsedHours: Math.floor((now - start) / HOUR),
    dueAt: new Date(due).toISOString(),
    overdue: now >= due
  };
}
