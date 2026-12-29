import { ebayCell } from './shipment-ebay-status.mjs?v=20261214-ebay-status';
import { buildShipmentFundsReport, heldOrderGroups, reportCsv } from './shipment-funds-report.mjs?v=20261228-carrier-forecast';
import { transitForecast } from './shipment-funds-forecast.mjs?v=20261228-carrier-forecast';
import { renderWaitingTimeline } from './shipment-funds-timeline.mjs?v=20261223-timeline';
import { carrierDayPanel } from './shipment-carrier-day.mjs?v=20261229-carrier-scans';
import { money } from './shipment-watch-money.mjs?v=20261206-reconcile';
import { accountGroupLabels, buildAccountFunds, reconcileShipmentPayments } from './shipment-funds-account.mjs?v=20261224-pickup';
import { renderAccountFunds } from './shipment-funds-account-view.mjs?v=20261224-handoff-total';
import { orderWorkspaceLink, shipmentOrders } from './shipment-funds-scan-queue.mjs?v=20261224-shared-labels';
import { pickupNote, updateLabels, updateReason } from './shipment-tracking-status.mjs?v=20261224-pickup';
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = value => value ? new Date(value).toLocaleString('en-US', {timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}) : 'Not verified';
let db, report, page = 0, generation = 0, busy = false, timer;
const holdControls = $('hold-controls');
const carrierDay = carrierDayPanel($('carrier-day'),rpc);
let cancelCheck, baseline, verifiedAt, recalculate, cutoffTimer, lastCheck;
const DELIVERY_CHECK = 60000, FINANCIAL_CHECK = 15 * DELIVERY_CHECK;
function holdMessage(text, warning = false) {
  $('holds-feedback').classList.toggle('report-warning', warning);
  $('holds-feedback').textContent = text;
}
function requestHolds() {
  // Open synchronously on the click. The installed bridge only accepts a top-level helper.
  const id = crypto.randomUUID();
  const url = new URL('ebay-report-refresh.html', location.href);
  url.searchParams.set('job', Date.now());
  url.searchParams.set('holds', id);
  const helper = window.open(url.href, '_blank');
  if (!helper) throw Error('Allow pop-ups for Invsto in Edge and try again.');
  return new Promise((resolve, reject) => {
    function finish(error, at) {
      clearInterval(closed);
      clearTimeout(timeout);
      window.removeEventListener('message', receive);
      cancelCheck = null;
      if (!helper.closed) helper.close();
      if (error) reject(Error(error));
      else resolve(at);
    }
    function receive(event) {
      const data = event.data;
      if (event.origin !== location.origin || event.source !== helper ||
          data?.channel !== 'invstoShipmentHolds' || data.id !== id) return;
      if (data.progress) {
        holdMessage(data.progress);
        $('report-status').textContent = data.progress;
        return;
      }
      if (data.error) return finish(data.error);
      if (!Number.isFinite(Date.parse(data.at))) return finish('Seller Hub did not confirm a check time.');
      finish(null, Date.parse(data.at));
    }
    const closed = setInterval(() => { if (helper.closed) finish('The eBay check tab closed early. Try again.'); }, 1000);
    const timeout = setTimeout(() => finish('Seller Hub timed out. Check your eBay sign-in and retry.'), 580000);
    cancelCheck = () => finish('Check canceled.');
    window.addEventListener('message', receive);
  });
}
function overdueChange(before, after) {
  const cents = Math.round(after.heldAmount * 100) - Math.round(before.heldAmount * 100);
  const count = after.orders - before.orders;
  const amount = cents ? `Overdue holds ${cents < 0 ? 'down' : 'up'} ${money(Math.abs(cents) / 100)}` : 'Overdue total unchanged';
  return count ? `${amount} · ${Math.abs(count)} ${count < 0 ? 'fewer' : 'more'} ${Math.abs(count) === 1 ? 'order' : 'orders'}` : amount;
}
const followupLabels = {authentication:'Awaiting authentication',overdue:'Ready for eBay follow-up',waiting:'Under 2 days since delivery',verify_issues:'Refresh issue checks',verify_delivery:'Verify delivery date',verify_amount:'Verify held amount',verify_payment:'Refresh payment evidence'};
async function rpc(name, args) { const { data, error } = await db.rpc(name, args); if (error) throw Error(error.message); return data; }
function filteredHolds(view) {
  const shipping = $('report-ebay-status').value;
  return (report?.rows || []).filter(r =>
    r.followupGroup === view &&
    (shipping === 'all' || (r.ebay?.status || 'unknown') === shipping));
}
function trackingHeader(group, continued) {
  const count = group.rows.length;
  const label = group.tracking ? 'Tracking ' + escape(group.tracking) : 'No tracking number';
  const subtotal = count === group.unknown ? 'Amount unverified'
    : money(group.cents / 100) + (group.unknown ? ' verified · partial' : ' held');
  const highest = count > 1 && group.rows[0].heldCents != null ? `<strong>Highest hold ${money(group.rows[0].heldCents / 100)}</strong>` : '';
  return `<tr class="tracking-group"><th colspan="7"><div><b>${label}${continued ? ' · continued' : ''}</b>${highest}<span>${count} ${count === 1 ? 'order' : 'orders'} · ${subtotal}</span></div></th></tr>`;
}
const holdExports = {
  overdue: ['Download eBay call list', 'ebay-payment-call-list'],
  waiting: ['Download waiting orders', 'delivered-waiting'],
  verification: ['Download orders to verify', 'delivered-to-verify'],
  authentication: ['Download authentication orders', 'delivered-authentication']
};
function renderTable() {
  const view = $('report-held-view').value, sort = $('report-held-sort').value;
  $('report-held-title').textContent = accountGroupLabels[view];
  const missing = report?.rows.filter(r => r.followupGroup === view && r.ebay?.status === 'no_tracking').length || 0;
  $('report-missing-tracking').hidden = !missing;
  $('report-missing-tracking').textContent = `See ${missing} ${missing === 1 ? 'order' : 'orders'} in this group without eBay tracking`;
  const groups = heldOrderGroups(filteredHolds(view), sort);
  const grouped = sort !== 'amount';
  $('report-sort-note').textContent = {
    tracking:'Grouped by tracking number, highest held amount first within each group.',
    largest:'Tracking numbers are ranked by their largest individual hold. Orders under each number run from highest to lowest.',
    amount:'All orders ranked by held amount, highest first.'
  }[sort];
  // Repeat the group heading on the next page, but never count it as an order.
  const heldRows = groups.flatMap(group => group.rows.map((row, index) => ({row, group, index})));
  page = Math.min(page, Math.max(0, Math.ceil(heldRows.length / 50) - 1));
  const shown = heldRows.slice(page * 50, page * 50 + 50);
  $('report-held-rows').innerHTML = shown.map(({row:r, group, index}, position) => {
    const header = grouped && (!index || !position) ? trackingHeader(group, index > 0) : '';
    const highest = grouped && index === 0 && r.heldCents !== null;
    return `${header}<tr><td>${r.platform === 'ebay' ? `<a href="https://www.ebay.com/mesh/ord/details?orderid=${encodeURIComponent(r.order_number)}" target="_blank" rel="noopener">${escape(r.order_number)}</a>` : escape(r.order_number)}<small>${escape(r.buyer || r.platform)}</small></td><td${highest ? ' class="group-high"' : ''}>${r.heldCents === null ? 'Needs verification' : money(r.heldCents / 100)}</td><td>${escape(date(r.deliveredAt))}<small>${r.elapsedHours === null ? 'Time needs verification' : `${r.elapsedHours} hours since delivery`}</small></td><td>${ebayCell(r.ebay,r.order_number,escape,date)}</td><td>${escape(followupLabels[r.followupStatus])}<small>${r.followupDueAt ? `48 hours · ${escape(date(r.followupDueAt))} ET` : ''}</small></td><td>${escape(r.holdMemo || 'No release explanation saved')}<small>${escape(r.carriers.toUpperCase())} · ${escape(r.tracking)}</small></td><td>${escape(date(r.checked))}<small>${escape(r.source)}${r.stale ? ' · older than 24h or missing' : ''}</small></td></tr>`;
  }).join('') || '<tr><td colspan="7" class="report-empty">No orders qualify for this payment follow-up view.</td></tr>';
  const amounts = heldRows.map(({row}) => row.heldCents).filter(Number.isSafeInteger);
  const subtotal = heldRows.length && !amounts.length ? 'Amount unverified'
    : money(amounts.reduce((sum, cents) => sum + cents, 0) / 100) + (amounts.length < heldRows.length ? ' · partial' : '');
  $('report-held-count').textContent = `${heldRows.length} unique ${heldRows.length === 1 ? 'order' : 'orders'} · ${subtotal}`;
  $('report-page').textContent = heldRows.length ? `${page * 50 + 1}–${Math.min(page * 50 + 50, heldRows.length)} of ${heldRows.length}` : '';
  $('report-call-export').textContent = holdExports[view][0];
  $('report-call-export').disabled = !heldRows.length;
  $('report-prev').hidden = page === 0;
  $('report-next').hidden = (page + 1) * 50 >= heldRows.length;
}
function itemValue(group) {
  if (group.orders && !group.itemValueKnown) return 'Unverified';
  return money(group.itemValue) + (group.itemValueKnown < group.orders ? ' · partial' : '');
}
const movementLabels = {pickup:'Scanned once · no movement for 24h+',later:'Moved, then stalled for 24h+',verify:'Needs tracking check'};
function movementSummary(groups, expanded, now) {
  if (!groups) return '';
  const line = (key,label) => {
    const g = groups[key];
    const count = g.orders + (g.orders === 1 ? ' order' : ' orders');
    return `<span class="movement-line movement-${key}${key === 'pickup' && g.orders ? ' movement-alert' : ''}"><span>${label}${key === 'pickup' ? `<span class="movement-count">${count}</span>` : ' · ' + count}</span><span>${itemValue(g)}</span></span>`;
  };
  const tag = expanded ? 'div' : 'span';
  const later = groups.later;
  const count = later.trackingGroups.length;
  const combined = expanded && count ? `<details class="scan-part stalled-view" data-queue="stalled-groups"${expanded.has('stalled-groups') ? ' open' : ''}>
    <summary><span>${movementLabels.later}<small>${later.orders} ${later.orders === 1 ? 'order' : 'orders'} · ${count} tracking ${count === 1 ? 'group' : 'groups'}</small></span><b>${itemValue(later)}</b></summary>
    <p>Open and closed orders together. Groups rank by the highest net item value of any one order. ${later.itemValueKnown < later.orders ? 'Totals include verified values only.' : ''}</p>
    <div class="scan-orders">${trackingSections(later.trackingGroups,r => scanRow(r,now))}</div>
  </details>` : '';
  return `<${tag} class="movement-summary">${line('pickup',movementLabels.pickup)}
    ${combined || line('later',movementLabels.later)}
    ${groups.total.orders ? line('total','Total stalled for 24h+') : ''}
    ${line('recent','Not stalled · scan within 24h')}
    ${groups.verify.orders ? line('verify',movementLabels.verify) + line('outsideStalled','Total excluding confirmed stalls') : ''}</${tag}>`;
}
// Use the same snapshot as the 24-hour test, even on a weekend or a DST change.
function movementAge(last, now) {
  const minutes = Math.floor((now - Date.parse(last)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 0) return '';
  const days = Math.floor(minutes / 1440), hours = Math.floor(minutes / 60) % 24;
  const elapsed = [days && `${days}\u00a0${days === 1 ? 'day' : 'days'}`, hours && `${hours}\u00a0hr`,
    minutes % 60 && `${minutes % 60}\u00a0min`].filter(Boolean).join(' ');
  return `<time class="movement-age" datetime="PT${minutes}M">${elapsed} since last scan</time>`;
}
function movementNotes(row, now) {
  // One Invsto status per order, even when several tracking numbers have stalled.
  const state = row.queueState === 'open' ? 'Open' : row.queueState === 'closed' ? 'Closed' : 'Unverified';
  const badge = `<span class="invsto-state invsto-${state.toLowerCase()}">Invsto · ${state}</span>`;
  const checks = row.movementChecks || [];
  const firstTimed = checks.find(c => c.status !== 'verify');
  const notes = checks.map(c => {
    const label = row.scanTracking !== c.tracking ? ' · ' + escape(c.tracking || 'Tracking unavailable') : '';
    const detail = c.status === 'verify' ? '' : `
      <span class="movement-status">${movementAge(c.last, now)}${c === firstTimed ? badge : ''}</span>
      <span class="movement-times">Last scan ${escape(date(c.last))} ET<br>Checked ${escape(date(c.checked))} ET</span>`;
    return `<small class="movement-note">${movementLabels[c.status]}${label}${detail}</small>`;
  }).join('');
  return firstTimed ? notes : badge + notes;
}
function trackingSections(groups, renderRow) {
  return groups.map(g => {
    const highest = g.orders > 1 && g.itemValueKnown ? ` · Highest order ${orderValue(g.rows[0])}` : '';
    return `<section class="stalled-group">
      <header><h3>${g.tracking ? 'Tracking ' + escape(g.tracking) : 'Tracking unavailable'}</h3>
        <div><span>${g.orders} ${g.orders === 1 ? 'order' : 'orders'}${highest}</span><b>Net total ${itemValue(g)}</b></div>
      </header>
      <ul>${g.rows.map(renderRow).join('')}</ul>
    </section>`;
  }).join('');
}
function scanPart(key, label, group, expanded, highlight, note, renderRow) {
  const count = group.orders.toLocaleString() + (group.orders === 1 ? ' order' : ' orders');
  const title = `<span>${label}<small>${count}</small></span><b>${itemValue(group)}</b>${movementSummary(group.movement)}`;
  const attr = `data-queue="${key}" class="scan-part${group.orders && highlight ? ' needs-review' : ''}"`;
  if (!group.orders) return `<div ${attr}><div>${title}</div></div>`;
  const groups = group.movement?.later.trackingGroups || [];
  const priority = r => group.movement ? ({pickup:0,verify:1}[r.movement] ?? 2) : 0;
  const sorted = group.rows.filter(r=>!groups.length || r.movement !== 'later')
    .sort((a,b)=>(a.actionDue ?? Infinity)-(b.actionDue ?? Infinity) || priority(a)-priority(b) ||
    (b.sales ?? -1)-(a.sales ?? -1) || a.key.localeCompare(b.key));
  const list = rows => rows.length ? `<ul>${rows.map(renderRow).join('')}</ul>` : '';
  const rest = groups.length ? sorted.filter(r => r.movement !== 'pickup') : [];
  const contents = groups.length
    ? list(sorted.filter(r => r.movement === 'pickup')) + trackingSections(groups,renderRow)
      + (rest.length ? '<h3 class="scan-remaining">Other orders</h3>' + list(rest) : '')
    : list(sorted);
  return `<details ${attr}${expanded.has(key) ? ' open' : ''}>
    <summary>${title}</summary>
    <p>${note}${group.itemValueKnown < group.orders ? ' Only verified values are included.' : ''}</p>
    <div class="scan-orders">${contents}</div>
  </details>`;
}
const orderValue = r => r.sales === null ? 'Unverified' : money(r.sales/100);
const destinations = {ebay:'eBay',tiktok:'TikTok',whatnot:'Whatnot'};
function scanRow(r, now, forecast) {
  const open = r.queueState === 'open';
  const href = open || r.queueState === 'closed' ? orderWorkspaceLink(r,open) : '';
  const id = escape(r.order_number);
  const inHeading = r.movement === 'later' && r.movementChecks.length === 1 && r.movementChecks[0].tracking === r.scanTracking;
  return `<li><div>${href ? `<a href="${escape(href)}" target="_blank" rel="noopener">${id} ↗</a>` : id}
    <b>${forecast && outlook.releases ? money(forecast.cents/100) + ' held' : orderValue(r)}</b></div>
    <small>${escape(destinations[r.platform])}${r.buyer ? ' · '+escape(r.buyer) : ''}${r.sharedLabel ? ' · Shared label' : ''}</small>
    ${inHeading ? '' : `<small>${escape(r.scanTracking || 'Tracking unavailable')}</small>`}
    ${forecast ? estimateNote(forecast) : ''}${movementNotes(r, now)}
    ${open && r.marketplaceDelivery ? '<small>Marketplace reports delivery</small>' : ''}
    ${open && (r.labelOnly || r.sharedLabel) ? '<small>Verify contents · no packing scan for this order on this label</small>' : ''}
    ${open && r.packingNote ? '<small class="report-warning">'+escape(r.packingNote)+'</small>' : ''}</li>`;
}
const outlook = {releases:false,includeChecks:false,fallback:true};
const shortDay = new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',weekday:'short'});
const dayLabel = day => shortDay.format(Date.parse(day));
const orderCount = n => n.toLocaleString('en-US') + (n === 1 ? ' order' : ' orders');
const forecastValue = (cents, unknown, n) => unknown === n ? 'Unverified'
  : money(cents / 100) + (unknown ? ' · partial' : '');

function estimateNote(item) {
  const {row,arrival,source,date} = item;
  const {carrierDay,windowStart,windowEnd} = row.estimates;
  let note = !arrival ? 'No usable delivery estimate' : carrierDay ? 'Carrier ETA · ' + dayLabel(arrival)
    : 'eBay window · ' + (windowStart && windowStart !== windowEnd ? dayLabel(windowStart) + ' – ' : '') + dayLabel(windowEnd)
      + (arrival > windowEnd ? ' · Last package ' + dayLabel(arrival) : '');
  if (outlook.releases) note += '<br>' + (source === 'release' ? 'eBay release estimate · ' + dayLabel(date)
    : date ? 'Projected release · ' + dayLabel(date) : 'Release timing unavailable');
  return `<small class="forecast-note">${note}</small>`;
}

function forecastChart(result, expanded) {
  const transit = result.inTransit, checks = transit.movement.verify.orders;
  const snapshot = Date.parse(result.generatedAt);
  const {releases,includeChecks,fallback} = outlook;
  const {today,groups,counts,dated,cents,unknown,peak,excluded,missing} = transitForecast(transit,result.generatedAt,outlook);
  const count = transit.movement.recent.orders + (includeChecks ? checks : 0);
  const value = releases ? 'Held funds' : 'Net value';
  const summary = dated ? `${orderCount(dated)} · ${forecastValue(cents,unknown,dated)}`
    : !count ? 'No orders with a recent scan' : releases ? 'No upcoming releases to project' : 'No upcoming delivery dates';
  const remaining = groups.reduce((total,g)=>total+(g.upcoming ? 0 : g.items.length),0);
  let runningOrders = 0;
  const bars = groups.map(g => {
    const key = (releases ? 'release-' : 'delivery-') + g.key;
    const label = g.key === 'unknown' ? 'No date' : g.key === 'past' ? 'Date passed'
      : g.key === today ? 'Today' : dayLabel(g.key);
    const count = g.items.length;
    if (g.upcoming) runningOrders += count;
    const split = g.upcoming ? `<span class="forecast-bar" aria-hidden="true">
      <i style="width:${100*g.primary/peak}%"></i><i style="width:${100*(g.size-g.primary)/peak}%"></i></span>` : '<span></span>';
    const cumulative = g.upcoming ? `<p>Through ${dayLabel(g.key)} · ${orderCount(runningOrders)} · ${forecastValue(g.running,g.partial,runningOrders)}</p>` : '';
    return `<details class="forecast-day${g.upcoming ? '' : ' undated'}" data-queue="${key}"${expanded?.has(key) ? ' open' : ''}>
      <summary class="forecast-line"><span>${g.upcoming ? `<time datetime="${g.key}" title="${g.key}">${label}</time>` : label}</span>
        ${split}<span>${count}<span class="forecast-sr"> ${count === 1 ? 'order' : 'orders'}</span></span>
        <b>${forecastValue(g.cents,g.unknown,count)}</b></summary>
      <div class="scan-orders">${cumulative}<ul>${g.items.map(item=>scanRow(item.row,snapshot,item)).join('')}</ul></div>
    </details>`;
  }).join('');
  return `<div class="forecast-switch" role="group" aria-label="Forecast view">
    <button type="button" data-outlook="delivery" aria-pressed="${!releases}">Deliveries</button>
    <button type="button" data-outlook="release" aria-pressed="${releases}">Funds release</button>
  </div>
  <h3>${releases ? 'Projected releases' : 'Expected deliveries'} · ${checks && includeChecks ? 'Includes tracking checks' : 'Not stalled'}</h3>
  <p class="forecast-total" aria-live="polite">${summary}</p>
  ${dated ? `<div class="forecast-key">
    <span>${releases ? 'eBay estimate' : 'Carrier ETA'} · ${releases ? counts.release : counts.carrier}</span>
    <span>${releases ? 'Delivery + 2 days' : 'eBay fallback'} · ${releases ? counts.carrier+counts.ebay : counts.ebay}</span>
  </div>` : ''}
  ${bars ? `<div class="forecast-line forecast-head"><span>${releases ? 'Release' : 'Delivery'}</span><span></span><span>Orders</span><span>${value}</span></div>
    <div class="forecast-bars">${bars}</div>` : ''}
  ${remaining ? `<small>${orderCount(remaining)} outside the upcoming total.</small>` : ''}
  ${excluded ? `<small>${orderCount(excluded)} excluded without a current verified hold amount.</small>` : ''}
  <div class="forecast-options">
    ${checks ? `<label><input type="checkbox" data-option="includeChecks"${includeChecks ? ' checked' : ''}>Include ${orderCount(checks)} needing a tracking check</label>` : ''}
    ${missing || !fallback ? `<label><input type="checkbox" data-option="fallback"${fallback ? ' checked' : ''}>Use eBay windows for missing carrier dates</label>` : ''}
  </div>
  <small>${releases ? 'Bars show held dollars. Without an eBay release estimate, we project two calendar days after delivery. Actual releases can change. Bank deposits follow separately.'
    : 'Bars show orders by the last expected package. The eBay fallback uses the end of its delivery window.'}${bars ? ' Select a row for orders and running totals.' : ''}</small>`;
}

function scanSplit(groups, unavailable, expanded, now) {
  if (unavailable) return '<p class="report-warning">Pending Orders could not be checked. Reload the report to see the split and any delivered labels still open.</p>';
  const label = {open:'Still open in Pending Orders',closed:'Not open in Pending Orders',
    unknown:'Queue status unverified',deliveredOpen:'Delivered label · still open'};
  function part(state) {
    const g = groups[state];
    if (!g.orders && (state === 'deliveredOpen' || state === 'unknown')) return '';
    const open = state === 'open' || state === 'deliveredOpen';
    const note = open ? 'Check the packing photo and any instructions before closing or reshipping. A scan confirms only the parcel.'
      : state === 'unknown' ? 'Reload to check these orders. They are excluded from both amounts.' : 'Open an order to see its history.';
    return scanPart(state,label[state],g,expanded,state !== 'closed',note,r => scanRow(r,now));
  }
  const unclassified = groups.unknown.orders && !groups.open.orders && !groups.closed.orders;
  return `<div class="scan-split">${unclassified ? '' : part('open') + part('closed')}${part('unknown')}
    <small>Each order counts once at its full net item value. One pending item keeps the order open. For split orders, “Scanned once” takes priority.</small>
    ${groups.deliveredOpen.orders ? `<div class="scan-delivered"><small>Outside the in-transit total</small>${part('deliveredOpen')}</div>` : ''}</div>`;
}
const checkNotes = {
  pending_late:'The shipping deadline has passed. Check the handoff receipt before assuming a missed scan.',
  pending_today:'Confirm the handoff today and keep the carrier receipt.',
  pending_later:'If you already handed over the package, allow time for the scan to appear.',
  pending_undated:'Check the ship-by date with the marketplace.',
  unverified:'No carrier check has run yet. Open the package to check monitoring.',
  needs_carrier:'Open the package and confirm the carrier for this tracking number.',
  review:'Compare the saved label with the order before using its tracking history.',
  failed:'Open the package to see why the check failed and retry it.',
  stale:'The last check was over 12 hours ago. Open the package to recheck tracking.',
  exception:'Open the package and review the carrier’s reported problem.',
};
function scanReview(group, expanded, now) {
  const awaiting = group.stage === 'awaiting';
  if (!group.orders) return `<div class="scan-reviews"><small>${awaiting ? 'No orders are waiting for a first scan.' : 'No orders are waiting for a tracking update.'}</small></div>`;
  const pending = group.reviews.some(g => g.key.startsWith('pending_'));
  const text = awaiting ? 'The carrier shows pre-transit. The first pickup scan is still pending.'
    : pending ? pickupNote
    : group.reviews.every(g => g.key === 'unverified') ? 'Tracking number saved. The first carrier check is pending.'
    : 'Pickup is unconfirmed. Open each group to see what needs attention.';
  function row(r) {
    return `<li><div><b>${escape(r.order_number)}</b><b>${orderValue(r)}</b></div>
      <small>${escape(destinations[r.platform])}${r.buyer ? ' · '+escape(r.buyer) : ''}</small>
      ${r.reviewPackages.map(p => {
        const link = 'shipment-watch.html?shipment=' + encodeURIComponent(p.id || r.order_number);
        return `<small><a href="${escape(link)}" target="_blank" rel="noopener">${escape((p.carrier || 'Carrier unknown').toUpperCase())} · ${escape(p.tracking_number || 'View package')} ↗</a></small>
          ${!awaiting && r.reviewPackages.length > 1 ? `<small>${escape(updateLabels[updateReason(p,now)])}</small>` : ''}
          ${Number.isFinite(Date.parse(p.due_at)) ? `<small>Package due ${escape(date(p.due_at))} ET</small>` : ''}
          <small>${p.last_checked_at ? 'Last check '+escape(date(p.last_checked_at))+' ET' : 'No saved tracking check'}</small>`;
      }).join('')}</li>`;
  }
  return `<div class="scan-reviews"><small>${text}</small>
    ${group.reviews.map(g => scanPart(g.key, g.label, g, expanded,
      !['later','pending_later','unverified'].includes(g.key),
      checkNotes[g.key] || 'Open a package to see its tracking history and deadline source.', row)).join('')}
  </div>`;
}
const shipDate = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/Los_Angeles'});
function packingRow(r) {
  const due = !Number.isFinite(Date.parse(r.due_at)) ? 'Ship-by date unavailable'
    : r.platform === 'ebay' ? 'eBay · ship by '+shipDate.format(new Date(r.due_at)) : 'Ship by '+date(r.due_at)+' ET';
  return `<li><div><a href="${escape(orderWorkspaceLink(r,true))}" target="_blank" rel="noopener">${escape(r.order_number)} ↗</a>
    <b>${orderValue(r)}</b></div>
    <small>${escape(destinations[r.platform])}${r.buyer ? ' · '+escape(r.buyer) : ''}</small>
    ${r.tracking ? '<small>Tracking '+escape(r.tracking)+'</small>' : ''}
    ${r.tracking && !r.review ? '<small>'+(r.trackingChecked && ['awaiting','overdue'].includes(r.labelState)
      ? 'Carrier awaiting parcel · checked '+escape(date(r.trackingChecked))+' ET'
      : 'Waiting for a carrier check')+'</small>' : ''}
    <small>${escape(due)}</small>${r.review ? '<small class="report-warning">'+escape(r.review)+'</small>' : ''}</li>`;
}
function packingCard(g, expanded) {
  const labeled = g.stage === 'pending_label';
  const note = labeled ? 'Saved labels are checked automatically. Verify pickup before reshipping.'
    : 'Open Pending Orders to add tracking and prepare the shipment.';
  return `<article id="${labeled ? 'packing-open' : 'no-tracking'}" class="packing-card">
    <h2>${g.label}</h2><strong>${g.orders.toLocaleString()} ${g.orders===1?'order':'orders'}</strong>
    <small>Open in Pending Orders</small>
    <strong class="amount">${itemValue(g)}</strong>
    <small>Net item value${g.orders > g.itemValueKnown ? ' · '+g.itemValueKnown+' of '+g.orders+' verified' : ''}</small>
    <div class="scan-reviews"><small>${note}</small>
    ${g.reviews.map(s=>scanPart(s.key,s.label,s,expanded,!s.key.endsWith('_later'),
      'Select an order to open it in Pending Orders.',packingRow)).join('')}</div>
  </article>`;
}
const issueNames = new Map([['payment_dispute','Payment dispute'],['dispute','Dispute'],
  ['return','Return'],['inquiry','Buyer inquiry'],['case','Buyer case']]);
function reviewRow(r) {
  const order = orderWorkspaceLink(r,r.openPacking || r.queueState==='open');
  const issueLinks = r.issues.map(issue=>{
    const label = escape(issueNames.get(issue.kind) || 'Customer issue');
    const link = issue.case_id && r.platform==='ebay'
      ? `<a href="ebay-returns.html?caseId=${encodeURIComponent(issue.case_id)}" target="_blank" rel="noopener">${label} ↗</a>` : label;
    const due = issue.action_required && Number.isFinite(Date.parse(issue.due_at)) ? ' · Due '+date(issue.due_at)+' ET' : '';
    return `<small>${link} · ${escape(String(issue.status || 'Open').replaceAll('_',' ').toLowerCase())}${escape(due)}</small>`;
  }).join('');
  const reason = r.reviewState==='unverified' ? 'Issue checks missing or over 24 hours old'
    : r.exclusions.filter(s=>!issueLinks || !['Active return, dispute or buyer claim','Issue-related payment hold'].includes(s)).join(' · ');
  const status = updateLabels[r.trackingReason] || accountGroupLabels[r.stage] || 'Carrier accepted';
  return `<li><div><a href="${escape(order)}" target="_blank" rel="noopener">${escape(r.order_number)} ↗</a><b>${orderValue(r)}</b></div>
    <small>${escape(destinations[r.platform])}${r.buyer?' · '+escape(r.buyer):''} · ${escape(status)}</small>
    ${issueLinks}${reason?'<small>'+escape(reason)+'</small>':''}
    ${r.tracking?'<small>Tracking '+escape(r.tracking)+'</small>':''}</li>`;
}
function reviewPanel(groups,expanded) {
  const jump=$('report-jumps').querySelector('a[href="#shipping-issues"]');
  jump.hidden=!groups.length;
  const count=groups.reduce((n,g)=>n+g.orders,0);
  jump.textContent=`Orders set aside (${count}) ↓`;
  return `<section id="shipping-issues" aria-labelledby="shipping-issues-title"${groups.length?'':' hidden'}>
    <h2 id="shipping-issues-title">Orders set aside</h2>
    <p>Excluded from shipping and carrier totals. Check the issue and the handoff receipt before sending anything. Tracking continues.</p>
    <div>${groups.map(g=>scanPart('aside_'+g.key,g.label,g,expanded,true,
      g.key==='unverified'?'Reload to retry the issue checks. These orders stay separate until verified.':
      'Net item value only. Open an order or case to review it.',reviewRow)).join('')}</div>
    <button type="button" id="export-shipping-issues">Download set-aside orders CSV</button>
  </section>`;
}
function render(result, failed, automatic, queueUnavailable, packingAvailable) {
  const expanded = new Map(automatic ? [...$('report-summary').querySelectorAll('details[data-queue][open]')]
    .map(d => [d.dataset.queue,d.querySelector('.scan-orders').scrollTop]) : []);
  const forecastScroll = automatic && $('transit-forecast')?.querySelector('.forecast-bars')?.scrollTop;
  const selection = automatic && $('waiting-holds')?.querySelector('.hold-timeline')?.dataset.selectedAt;
  const stageIds = {accepted:'carrier-scans', awaiting:'first-scan', unknown:'tracking-review'};
  const snapshot = Date.parse(result.generatedAt);
  $('report-jumps').querySelector('a[href="#tracking-review"]').textContent = result.breakdown.find(g => g.stage === 'unknown').label + ' ↓';
  const cards = [
    ...result.breakdown.map(g => [g.label, g]),
    [accountGroupLabels.waiting, result.waitingHeld, 'waiting', 'View waiting orders'],
    [accountGroupLabels.overdue, result.overdueHeld, 'overdue', 'View eBay call list']
  ];
  const [accepted,firstScan,updates,...holds] = cards.map(([title, g, view, action]) => {
    const known = view ? g.heldAmountKnown : g.itemValueKnown;
    const amount = view ? money(g.heldAmount) + (known < g.orders ? ' · partial' : '') : itemValue(g);
    const id = view ? view+'-holds' : stageIds[g.stage];
    return `<article id="${id}" class="${view ? 'hold-card' : 'shipment-card'}">
      ${g.stage === 'accepted' ? '<div class="scan-volume">' : ''}<h2>${escape(title)}</h2><strong>${g.orders.toLocaleString()} ${g.orders === 1 ? 'order' : 'orders'}</strong>
      <small>${g.packages.toLocaleString()} tracked ${g.packages === 1 ? 'package' : 'packages'}</small>
      <strong class="amount">${amount}</strong>
      <small>${view ? 'Confirmed held dollars' : 'Net item value'}${g.orders && (view || known < g.orders || g.stage === 'accepted') ? ` · ${known} of ${g.orders} ${g.orders === 1 ? 'amount' : 'amounts'} verified` : ''}</small>
      ${view ? `<button type="button" data-held-view="${view}">${action}</button>`
        : `<small>${g.heldOrders} ${g.heldOrders === 1 ? 'order has' : 'orders have'} held funds${g.unknownFunds ? ` · ${g.unknownFunds} with unverified payment status` : ''}</small>
           ${g.stage === 'accepted' ? '</div>' + movementSummary(result.inTransit.movement, expanded, snapshot) +
             '<small class="movement-help">“Scanned once” means no movement since carrier acceptance. The 24 hours include weekends. Stalled orders are already in the totals above.</small>' +
             `<section id="transit-forecast" aria-label="Delivery and funds forecast">${forecastChart(result,expanded)}</section>` +
             scanSplit(result.scanQueue, queueUnavailable, expanded, snapshot) : scanReview(g, expanded, snapshot)}`}
    </article>`;
  });
  const [missing,packing,review] = result.packingGroups;
  const {handoff,shippingReview} = result;
  $('report-summary').innerHTML = `<section id="shipping-handoff" aria-labelledby="handoff-title">
    <header class="handoff-header">
      <h2 id="handoff-title">Shipping handoff</h2>
      ${packingAvailable ? `<dl class="handoff-total">
        <div><dt>Total orders</dt><dd>${handoff.orders.toLocaleString('en-US')}</dd></div>
        <div><dt>Total net item value</dt><dd>${itemValue(handoff)}</dd></div>
      </dl>` : '<span class="report-warning">Handoff total unavailable</span>'}
    </header>
    <p>Prepare labels, finish packing and take packages to shipping. If a package has already left, check the handoff receipt before sending anything again.</p>
    ${shippingReview.length?'<a class="review-link" href="#shipping-issues">View orders set aside for review ↓</a>':''}
    <div class="handoff-grid">
      ${packingAvailable ? packingCard(missing,expanded)+packingCard(packing,expanded)
        : '<p class="report-warning">Open orders without a tracked package could not be checked. Reload to retry.</p>'}
      ${firstScan}${updates}
    </div>
    <small>Open eBay orders use eBay’s ship-by day. Tracked packages show the earliest deadline in Eastern time. INVSTO estimates it when eBay has no deadline.</small>
  </section>
  ${review.orders ? `<div class="handoff-review">${scanPart('handoff_review',review.label,review,expanded,true,
    'These orders are separate from the handoff list. Check for a previous shipment, payment issue or cancellation before shipping.',packingRow)}</div>` : ''}
  ${accepted}${reviewPanel(shippingReview,expanded)}${holds.join('')}`;
  for (const d of $('report-summary').querySelectorAll('details[data-queue][open]')) {
    d.querySelector('.scan-orders').scrollTop = expanded.get(d.dataset.queue);
  }
  const bars = $('transit-forecast').querySelector('.forecast-bars');
  if (bars && forecastScroll) bars.scrollTop = forecastScroll;
  renderWaitingTimeline($('waiting-holds'), result, selection);
  $('report-jumps').hidden = false;
  const card = $('overdue-holds');
  card.append(holdControls);
  holdControls.hidden = $('report-account').hidden;
  $('holds-checked').textContent = verifiedAt ? `Seller Hub checked ${date(verifiedAt)} ET` : 'No verified Seller Hub list available';
  const checks = result.rows.map(r => Date.parse(r.checked)).filter(Number.isFinite);
  $('report-breakdown').innerHTML = `<h2>Shipment totals by status</h2>
    <div class="report-table-wrap"><table>
      <thead><tr><th>Shipment status</th><th>Orders</th><th>Packages</th><th>Net item value</th></tr></thead>
      <tbody>${result.breakdown.map(g => `<tr><td>${escape(g.label)}</td><td>${g.orders}</td><td>${g.packages}</td><td>${itemValue(g)}</td></tr>`).join('')}
        <tr class="report-total"><td>Total tracked orders awaiting delivery</td><td>${result.undelivered.orders}</td><td>${result.undelivered.packages}</td><td>${itemValue(result.undelivered)}</td></tr>
      </tbody></table></div>
    ${result.carrierBreakdown.length ? `<p><strong>Pickup pending or unconfirmed by carrier</strong><br>
      ${result.carrierBreakdown.map(g => `${escape(g.carrier.toUpperCase())} · ${g.orders} ${g.orders === 1 ? 'order' : 'orders'} · ${itemValue(g)}`).join('<br>')}</p>` : ''}
    <p>A pickup scan can appear after handoff. Orders set aside for review are excluded. A shared package counts once if it still has an eligible order. Open orders stay in Shipping handoff until a carrier scan, delivery or separate review moves them out.</p>`;
  $('report-coverage').innerHTML = `<p><strong>Snapshot: ${escape(date(result.generatedAt))} ET</strong></p><p>${result.total.orders} tracked orders across ${result.total.packages} packages outside the issue and review lists. Stopped packages are excluded. ${result.splitDeliveryOrders} orders have both delivered and delivery-pending packages; delivery remains unconfirmed for the whole order.</p><p>An order counts once. If any outstanding package has a carrier acceptance scan, the order appears under Carrier accepted, even when stalled. Otherwise, a missing carrier update or tracking issue takes priority over a confirmed pre-transit status. Package counts reflect individual tracking records.</p><p>Net item value excludes tax and shipping and is not a payout or held-funds balance. Reload saved report uses stored records. Refresh eBay holds checks Seller Hub and keeps the saved delivery dates.</p><p>Saved payment checks in this report: ${checks.length ? `${escape(date(Math.min(...checks)))} – ${escape(date(Math.max(...checks)))} ET` : 'Not available'}. ${result.total.stalePayments} orders have checks older than 24 hours or missing.</p><p>${result.allDelivered.orders} of these orders have all tracked packages delivered, ${result.allDelivered.unknownFunds} of those have unconfirmed payment status.</p>${failed ? `<p class="report-warning">Financial loading failed for ${failed} orders. Their amounts and statuses remain unverified; refresh to retry.</p>` : ''}`;
  $('report-followup-notes').textContent = `${result.excludedHeld.orders} delivered orders with returns, disputes, claims, cancellations or refunds are excluded. ${result.authenticationHeld.orders} awaiting authentication are shown separately. ${result.followupNeedsVerification.orders} need verification, including ${result.unverifiedIssues.orders} with missing or stale issue checks. Both payment groups require a verified delivery date and held amount, plus payment and issue checks from the last 24 hours.`;
  if (!automatic) page = 0;
  renderTable();
}
function clearReport() {
  carrierDay.clear();
  $('report-jumps').hidden = true;
  clearTimeout(cutoffTimer);
  recalculate = null;
  $('report-summary').after(holdControls);
  holdControls.hidden = true;
  $('holds-checked').textContent = '';
  baseline = null;
  verifiedAt = null;
  holdMessage('');
  report = null; $('report-summary').replaceChildren(); $('report-breakdown').replaceChildren(); $('report-coverage').replaceChildren(); $('report-held-rows').replaceChildren(); $('report-followup-notes').textContent='';$('report-missing-tracking').hidden=true;$('report-missing-tracking').textContent=''; $('report-call-export').disabled=true;
  $('report-account').replaceChildren();
  $('report-export').disabled = $('report-history').disabled = true;
  $('report-scope').hidden = true;
  $('report-scope').textContent = '';
  $('report-held-count').textContent = ''; $('report-page').textContent = '';
  $('report-prev').hidden = true; $('report-next').hidden = true;
  $('report-status').textContent = 'Loading active shipments and financial follow-up…';
}
async function loadShipmentData(market, run, cached, historyExport = false) {
  // The live reader includes the queue in the same snapshot. Only an explicit
  // historical download uses the unrestricted index and separate queue read.
  const index = historyExport
    ? await rpc('shipment_watch_index',{_filter:'all',_search:'',_platform:market})
    : await rpc('shipment_funds_worklist',{_platform:market});
  if (run !== generation) return;
  if (!index?.settings?.can_finance) {
    clearReport();
    throw Error('Sign in with an active administrator account to view financial reports.');
  }
  const checks = historyExport ? await rpc('shipment_funds_scan_queue',{_platform:market}) : index.queue;
  if (run !== generation) return;
  const {packages, orders, queueUnavailable, packingAvailable} = shipmentOrders(index,market,checks);
  const reuse = !historyExport && cached && Date.now() - cached.loadedAt < FINANCIAL_CHECK;
  const loadedAt = reuse ? cached.loadedAt : Date.now();
  const records = new Map(), revisions = new Map(), needed = [];
  for (const order of orders) {
    const key = order.platform+':'+order.order_id;
    const revision = JSON.stringify(order.revision ?? null);
    revisions.set(key,revision);
    if (reuse && cached.revisions.get(key) === revision && cached.records.has(key)) {
      records.set(key,cached.records.get(key));
    } else needed.push(order);
  }
  let cursor = 0, done = 0, failed = 0;
  await Promise.all(Array.from({length:Math.min(3,Math.ceil(needed.length/50))}, async () => {
    while (cursor < needed.length && run === generation) {
      const batch = needed.slice(cursor, cursor += 50);
      const keys = new Set(batch.map(o=>o.platform+':'+o.order_id));
      try {
        const rows = await rpc('shipment_watch_financials',{_orders:batch.map(({platform,order_id})=>({platform,order_id}))});
        for (const r of rows || []) if (keys.has(r.key)) records.set(r.key,r);
      } catch { failed += batch.length; }
      done += batch.length;
      if (run === generation && !cached) $('report-status').textContent = historyExport
        ? `Preparing full history CSV · ${done} of ${needed.length} orders…`
        : `Checking active shipments and financial follow-up · ${done} of ${needed.length} orders…`;
    }
  }));
  return {packages,orders,records,revisions,failed,loadedAt,queueUnavailable,packingAvailable,historyOrders:index.history_orders || 0};
}
// Roll orders out exactly at 48 hours using the saved evidence. Only a new
// payment check can move them from verification to the overdue call list.
function scheduleCutoff() {
  clearTimeout(cutoffTimer);
  const due = report?.waitingHeld.timeline[0]?.at;
  if (!due || document.hidden || busy) return;
  cutoffTimer = setTimeout(() => {
    if (!document.hidden && !busy) {
      recalculate?.(true);
      scheduleCutoff();
    }
  }, Math.max(0, due - Date.now()));
}
function checkVisibleReport(event) {
  if (document.hidden || busy) return;
  if (report?.waitingHeld.timeline[0]?.at <= Date.now()) recalculate?.(true);
  scheduleCutoff();
  if (!event || Date.now() - lastCheck >= DELIVERY_CHECK) refresh(false, true);
}
async function refresh(checkHolds = false, automatic = false, historyExport = false) {
  if (busy) return;
  busy = true;
  lastCheck = Date.now();
  const run = ++generation;
  const market = $('report-platform').value;
  const oldTotal = report?.overdueHeld;
  const button = $('refresh-holds');
  button.disabled = $('report-refresh').disabled = $('report-platform').disabled = $('report-history').disabled = true;
  if (historyExport) $('report-status').textContent = 'Loading all tracked orders for the history CSV…';
  else if (!checkHolds && !automatic) clearReport();
  $('report-account').hidden = !['ebay','all'].includes(market);
  try {
    let receipt;
    if (checkHolds) {
      button.setAttribute('aria-busy','true');
      $('report-status').textContent = 'Checking eBay holds in Seller Hub…';
      holdMessage('Checking eBay holds in Seller Hub… Keep the check tab open.');
      receipt = await requestHolds();
      if (run !== generation) return;
      holdMessage('Verifying the new amounts and updating the order list…');
    }
    let account = null, accountError = '';
    if (!$('report-account').hidden) {
      try { account = await rpc('shipment_funds_account'); }
      catch { accountError = 'Account-wide funds could not be loaded. The shipment totals below do not represent the whole eBay balance.'; }
    }
    if (run !== generation) return;
    if (checkHolds) {
      const at = Date.parse(account?.verified_at);
      if (!buildAccountFunds(account, [], new Map()).available || !(at >= receipt) ||
          at > Date.now() || Date.now() - at > 15 * 60000 || (verifiedAt && at <= Date.parse(verifiedAt))) {
        throw Error('Could not verify a newer eBay hold list. Try again.');
      }
    }
    // Reuse the original shipment/payment records, never a previously reconciled list.
    const source = await loadShipmentData(market, run, (automatic || checkHolds) && baseline, historyExport);
    if (run !== generation) return;
    const {packages, orders, failed} = source;
    // Never leave a prior clean issue check in the cache if a later batch fails.
    const records = new Map(reconcileShipmentPayments(source.records, account));
    const heldSales = new Set(account?.entries?.filter(r => r.kind === 'sale').map(r => r.oid));
    const incomplete = failed || orders.some(o => o.platform === 'ebay' && heldSales.has(o.order_number) && !records.has('ebay:' + o.order_id));
    if ((checkHolds || historyExport) && incomplete) throw Error('Payment records are incomplete. Reload the saved report and retry.');
    const initial = buildShipmentFundsReport(packages, orders, records);
    const candidates = [...new Map([
      ...initial.rows.filter(r => r.delivery !== 'delivered' || (r.held && r.heldCents !== 0)),
      ...initial.packing, ...initial.deliveredLabels,
      ...(account?.entries||[]).filter(r=>r.kind==='sale'&&r.order_id).map(r=>({platform:'ebay',order_id:r.order_id}))
    ].map(r=>[r.platform+':'+r.order_id,r])).values()];
    const followups=new Map();
    let followupFailed = 0;
    if (!automatic) $('report-status').textContent = 'Checking returns, disputes and payment follow-up eligibility…';
    for (let at=0; at<candidates.length && run===generation; at+=50) {
      const batch=candidates.slice(at,at+50);
      try {
        const keys = new Set(batch.map(r=>r.platform+':'+r.order_id));
        for(const evidence of await rpc('shipment_funds_followup',{_orders:batch.map(({platform,order_id})=>({platform,order_id}))}) || []) {
          if (!keys.has(evidence.key)) continue;
          followups.set(evidence.key,evidence);
          records.set(evidence.key,{...records.get(evidence.key),followup:evidence});
        }
      } catch {followupFailed+=batch.length;}
    }
    if (run !== generation) return;
    const missingChecks = followupFailed || candidates.some(r => !followups.has(r.platform+':'+r.order_id));
    if ((checkHolds || historyExport) && missingChecks) {
      throw Error('The order checks were incomplete. Try again.');
    }
    if (historyExport) {
      if (accountError || source.queueUnavailable) throw Error('Could not verify the full history. Please retry the download.');
      const history = buildShipmentFundsReport(packages,orders,records);
      downloadRows(history.rows,'shipment-funds-history',history.generatedAt);
      $('report-status').textContent = `Full history CSV prepared · ${history.rows.length.toLocaleString()} orders. The report stays on current activity.`;
      return;
    }
    recalculate = preserveView => {
      const now = Date.now();
      report = buildShipmentFundsReport(packages, orders, records, now);
      const ledgerOrders = [...report.packing,...report.deliveredLabels,...report.rows];
      const funds = buildAccountFunds(account, ledgerOrders, followups, now);
      const host = $('report-account');
      if (!host.hidden) {
        const expanded = new Set([...host.querySelectorAll('details[open]')].map(el=>el.dataset.stage));
        renderAccountFunds(host, funds, accountError);
        if (preserveView && expanded.size) {
          for (const el of host.querySelectorAll('details')) el.open = expanded.has(el.dataset.stage);
        }
      }
      verifiedAt = funds.verifiedAt;
      render(report, failed, preserveView, source.queueUnavailable, source.packingAvailable);
      if (missingChecks || failed) {
        const warning = document.createElement('small');
        warning.className = 'report-warning';
        warning.textContent = 'Some checks failed. Orders without verified amounts or issue checks are excluded.';
        $('waiting-holds').querySelector('[data-held-view]').before(warning);
      }
    };
    // Retain successful batches only. Failed or missing records retry on the next check.
    baseline = source;
    $('report-scope').hidden = false;
    $('report-scope').textContent = `${orders.length.toLocaleString()} orders in the current financial check · ${source.historyOrders.toLocaleString()} earlier deliveries in full history only. Current checks include active shipments, holds, open issues and orders needing verification.`;
    recalculate(automatic);
    carrierDay.show(market,source.records);
    $('report-export').disabled = false;
    $('report-status').textContent = source.queueUnavailable || report.scanQueue.unknown.orders
      ? 'Report ready with unverified Pending Orders status. Reload to retry.'
      : failed || missingChecks || accountError ? 'Report ready with unverified amounts or follow-up evidence. See coverage below.' : 'Report ready. Based on the latest saved evidence.';
    if (checkHolds) {
      holdMessage(overdueChange(oldTotal, report.overdueHeld));
      $('report-status').textContent = 'eBay holds refreshed. Delivery dates use saved tracking.';
      button.scrollIntoView({block:'nearest'});
    } else if (!oldTotal && ['#carrier-day','#shipping-handoff','#shipping-issues','#carrier-scans','#first-scan','#tracking-review','#waiting-holds','#held-orders','#overdue-holds'].includes(location.hash)) {
      $(location.hash.slice(1)).scrollIntoView({block:location.hash === '#overdue-holds' ? 'center' : 'start'});
    }
  } catch (error) {
    if (run !== generation) return;
    if (error.message === 'Active admin access required') clearReport();
    const message = (checkHolds || automatic || historyExport) && report ? `${error.message} Showing the previous figures.` : error.message;
    if (checkHolds) holdMessage(message, true);
    $('report-status').textContent = message;
  } finally {
    if (run === generation) {
      busy = false;
      scheduleCutoff();
      button.removeAttribute('aria-busy');
      button.disabled = $('report-refresh').disabled = $('report-platform').disabled = false;
      $('report-history').disabled = !report;
    }
  }
}
async function start() {
  db = window.supabaseClient;
  const {data:{session}} = await db.auth.getSession();
  if (!session) { $('report-status').innerHTML = 'Please <a href="index.html">sign in</a> to view the report.'; return; }
  $('report-controls').addEventListener('submit', event => {event.preventDefault();refresh();});
  $('report-platform').addEventListener('change',()=>refresh());
  $('refresh-holds').addEventListener('click',()=>refresh(true));
  $('report-prev').addEventListener('click', () => {page--;renderTable();});
  $('report-next').addEventListener('click', () => {page++;renderTable();});
  $('report-missing-tracking').addEventListener('click',()=>{
    $('report-ebay-status').value='no_tracking';
    page=0;renderTable();$('report-ebay-status').focus();
  });
  $('report-ebay-status').addEventListener('change',()=>{page=0;renderTable();});
  function selectView(view) {
    $('report-held-view').value = view;
    $('report-ebay-status').value = 'all';
    page = 0;
    renderTable();
  }
  function changeForecast(control) {
    if (!report) return;
    const {outlook:view,option} = control.dataset;
    if (view) outlook.releases = view === 'release';
    else outlook[option] = control.checked;
    const host = $('transit-forecast');
    host.innerHTML = forecastChart(report);
    host.querySelector(view ? `[data-outlook="${view}"]` : `[data-option="${option}"]`)?.focus({preventScroll:true});
  }
  $('report-summary').addEventListener('change',event=>{
    if (event.target.matches('#transit-forecast input[data-option]')) changeForecast(event.target);
  });
  $('report-summary').addEventListener('click',event=>{
    const forecastButton = event.target.closest('[data-outlook]');
    if (forecastButton) return changeForecast(forecastButton);
    if (event.target.closest('#export-shipping-issues') && report) {
      downloadRows(report.shippingReview.flatMap(g=>g.rows),'shipment-orders-set-aside');
      return;
    }
    // Recheck on return from an order, even if the regular minute is not up.
    if (event.target.closest('.scan-part a, .forecast-day a')) lastCheck = 0;
    const button = event.target.closest('[data-held-view]');
    if (!button) return;
    selectView(button.dataset.heldView);
    $('report-held-view').focus({preventScroll:true});
    $('held-orders').scrollIntoView({block:'start'});
  });
  $('report-held-view').addEventListener('change',event=>selectView(event.target.value));
  $('report-held-sort').addEventListener('change',()=>{page=0;renderTable();});
  $('report-call-export').addEventListener('click',()=>{
    const view = $('report-held-view').value;
    const groups = heldOrderGroups(filteredHolds(view), $('report-held-sort').value);
    downloadRows(groups.flatMap(group=>group.rows), holdExports[view][1]);
  });
  $('report-history').addEventListener('click', () => refresh(false,false,true));
  $('report-export').addEventListener('click', () => {
    if (!report) return;
    const orders=new Map([...report.deliveredLabels,...report.packing,...report.rows].map(r=>[r.key,r]));
    downloadRows([...orders.values()].filter(r=>!r.reviewState),'shipment-funds-report');
  });
  db.auth.onAuthStateChange(event => {
    if (event !== 'SIGNED_OUT') return;
    generation++;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', checkVisibleReport);
    cancelCheck?.();
    clearReport();
    $('report-account').hidden = true;
    $('report-status').textContent = 'Signed out. Sign in to continue.';
  });
  timer = setInterval(checkVisibleReport, DELIVERY_CHECK);
  document.addEventListener('visibilitychange', checkVisibleReport);
  await refresh();
}
function downloadRows(rows,name,generatedAt=report?.generatedAt) {
  if(!report)return;
  const url=URL.createObjectURL(new Blob([reportCsv(rows)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=name+'-'+generatedAt.slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
if (window.supabaseClient) start(); else document.addEventListener('supabase-ready', start, {once:true});
