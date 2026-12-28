// Carrier estimates are saved as calendar dates. eBay supplies UTC timestamps.
// No forecast counts as an actual delivery or starts the 48-hour follow-up clock.
const eastern = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d))?$/.test(value)) return '';
  const at = Date.parse(value), date = value.slice(0,10);
  if (!Number.isFinite(at) || new Date(date).toISOString().slice(0,10) !== date) return '';
  return value.length === 10 ? value : eastern.format(at);
}

const last = dates => dates.length && dates.every(Boolean) ? dates.sort().at(-1) : '';
export function orderEstimates(open, order, now) {
  // All outstanding parcels must be covered to call a date a carrier ETA.
  const carrier = open.map(p => {
    const checked = Date.parse(p.eta_checked_at);
    return !p.check_failed && !p.last_error && checked <= now && now-checked <= 86400000
      ? day(p.estimated_delivery_date) : '';
  });
  const carrierDay = last(carrier);
  const windows = order?.platform === 'ebay' && Array.isArray(order.delivery_windows) ? order.delivery_windows : [];
  const windowEnd = last(windows.map(pair => {
    if (!Array.isArray(pair)) return '';
    const start = day(pair[0]), end = day(pair[1]);
    return !start || start <= end ? end : '';
  }));
  const windowStart = last(windows.map(pair => day(pair?.[0])));
  // When only some labels have an ETA, an order-wide fallback cannot be
  // earlier than the latest known package. Never count the order twice.
  const fallbackDay = !carrierDay && windowEnd ? [windowEnd,...carrier].sort().at(-1) : '';
  const releases = order?.platform === 'ebay' && Array.isArray(order.release_estimates) ? order.release_estimates : [];
  return {carrierDay,fallbackDay,windowStart,windowEnd,releaseDay:last(releases.map(day))};
}

function project(row, today, releases, fallback) {
  const {carrierDay,fallbackDay,releaseDay} = row.estimates;
  const arrival = carrierDay || (fallback ? fallbackDay : '');
  let date = arrival, source = carrierDay ? 'carrier' : arrival ? 'ebay' : '';
  if (releases) {
    if (releaseDay) {
      date = releaseDay;
      source = 'release';
    } else if (!arrival || arrival < today || row.platform !== 'ebay' || row.ebay?.authentication) {
      date = '';
      source = '';
    } else {
      // Planning scenario using whole calendar days, including across DST.
      date = new Date(Date.parse(arrival) + 2 * 86400000).toISOString().slice(0,10);
    }
  }
  return {row,arrival,date,source,cents:releases ? row.heldCents : row.sales};
}

export function transitForecast(transit, generatedAt, {releases=false, includeChecks=false, fallback=true}={}) {
  const today = eastern.format(Date.parse(generatedAt));
  const buckets = new Map(), counts = {carrier:0,ebay:0,release:0};
  let excluded = 0, missing = 0, dated = 0, cents = 0, unknown = 0;
  for (const row of transit.rows) {
    if (row.movement && !(includeChecks && row.movement === 'verify')) continue;
    if (releases && (!row.held || row.stale || !(row.heldCents > 0))) {
      excluded++;
      continue;
    }
    if (!row.estimates.carrierDay && row.estimates.fallbackDay) missing++;
    const item = project(row,today,releases,fallback);
    const key = !item.date ? 'unknown' : item.date < today ? 'past' : item.date;
    const upcoming = key === item.date;
    if (!buckets.has(key)) buckets.set(key,{key,upcoming,items:[],cents:0,unknown:0,primary:0});
    const bucket = buckets.get(key);
    bucket.items.push(item);
    if (item.cents == null) bucket.unknown++;
    else bucket.cents += item.cents;
    if (upcoming) {
      counts[item.source]++;
      dated++;
      if (item.cents == null) unknown++;
      else cents += item.cents;
      if (item.source === (releases ? 'release' : 'carrier')) bucket.primary += releases ? item.cents : 1;
    }
  }
  const groups = [...buckets.values()].sort((a,b)=>a.key.localeCompare(b.key));
  let peak = 0, running = 0, partial = 0;
  for (const g of groups) {
    g.items.sort((a,b)=>(b.cents ?? -1)-(a.cents ?? -1) || a.row.key.localeCompare(b.row.key));
    if (!g.upcoming) continue;
    running += g.cents;
    partial += g.unknown;
    g.running = running;
    g.partial = partial;
    g.size = releases ? g.cents : g.items.length;
    peak = Math.max(peak,g.size);
  }
  return {today,groups,counts,dated,cents,unknown,peak,excluded,missing};
}
