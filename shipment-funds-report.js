import { ebayCell } from './shipment-ebay-status.mjs?v=20261214-ebay-status';
import { buildShipmentFundsReport, heldOrderGroups, reportCsv, shipmentLabels } from './shipment-funds-report.mjs?v=20261223-queue';
import { renderWaitingTimeline } from './shipment-funds-timeline.mjs?v=20261223-timeline';
import { money } from './shipment-watch-money.mjs?v=20261206-reconcile';
import { accountGroupLabels, buildAccountFunds, reconcileShipmentPayments } from './shipment-funds-account.mjs?v=20261223-queue';
import { renderAccountFunds } from './shipment-funds-account-view.mjs?v=20261223-queue';
import { orderWorkspaceLink, shipmentOrders } from './shipment-funds-scan-queue.mjs?v=20261223-queue';
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = value => value ? new Date(value).toLocaleString('en-US', {timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}) : 'Not verified';
let db, report, page = 0, generation = 0, busy = false, timer;
const holdControls = $('hold-controls');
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
function scanSplit(groups, unavailable, expanded) {
  if (unavailable) return '<p class="report-warning">Pending Orders could not be checked. Reload the report to see the split and any delivered labels still open.</p>';
  const label = {open:'Still open in Pending Orders',closed:'Not open in Pending Orders',
    unknown:'Queue status unverified',deliveredOpen:'Delivered label · still open'};
  const destinations = {ebay:'eBay',tiktok:'TikTok',whatnot:'Whatnot'};
  function part(state) {
    const g = groups[state];
    if (!g.orders && (state === 'deliveredOpen' || state === 'unknown')) return '';
    const partial = g.itemValueKnown < g.orders;
    const total = !g.itemValueKnown && g.orders ? 'Unverified' : money(g.itemValue) + (partial ? ' · partial' : '');
    const count = g.orders.toLocaleString() + (g.orders === 1 ? ' order' : ' orders');
    const title = `<span>${label[state]}<small>${count}</small></span><b>${total}</b>`;
    const attr = `data-queue="${state}" class="scan-part${g.orders && state !== 'closed' ? ' needs-review' : ''}"`;
    if (!g.orders) return `<div ${attr}><div>${title}</div></div>`;
    const open = state === 'open' || state === 'deliveredOpen';
    const note = open ? 'Open the order to review its remaining items. Verify the packing photo before closing it.'
      : state === 'unknown' ? 'Reload to check these orders. They are excluded from both amounts.' : 'Open an order to see its history.';
    const items = [...g.rows].sort((a,b)=>(b.sales ?? -1)-(a.sales ?? -1) || a.key.localeCompare(b.key));
    return `<details ${attr}${expanded.has(state) ? ' open' : ''}>
      <summary>${title}</summary>
      <p>${note}${partial ? ' Only verified values are included.' : ''}</p>
      <ul>${items.map(r=>{
        const href = state === 'unknown' ? '' : orderWorkspaceLink(r,open);
        const id = escape(r.order_number);
        return `<li><div>${href ? `<a href="${escape(href)}" target="_blank" rel="noopener">${id} ↗</a>` : id}
          <b>${r.sales === null ? 'Unverified' : money(r.sales/100)}</b></div>
          <small>${escape(destinations[r.platform])}${r.buyer ? ' · '+escape(r.buyer) : ''}</small>
          <small>${escape(r.scanTracking || 'Tracking unavailable')}${r.sharedLabel ? ' · Shared label' : ''}</small></li>`;
      }).join('')}</ul>
    </details>`;
  }
  const unclassified = groups.unknown.orders && !groups.open.orders && !groups.closed.orders;
  return `<div class="scan-split">${unclassified ? '' : part('open') + part('closed')}${part('unknown')}
    <small>Each order counts once at its full net item value. One pending item keeps the order open.</small>
    ${groups.deliveredOpen.orders ? `<div class="scan-delivered"><small>Outside the in-transit total</small>${part('deliveredOpen')}</div>` : ''}</div>`;
}
function render(result, failed, automatic, queueUnavailable) {
  const expanded = new Map(automatic ? [...$('report-summary').querySelectorAll('details[data-queue][open]')]
    .map(d => [d.dataset.queue,d.querySelector('ul').scrollTop]) : []);
  const selection = automatic && $('waiting-holds')?.querySelector('.hold-timeline')?.dataset.selectedAt;
  const reviewing = automatic && $('report-breakdown').querySelector('details[open]');
  const cards = [
    ['Carrier accepted · delivery pending', result.inTransit],
    ['Delivery not confirmed · total', result.undelivered],
    [accountGroupLabels.waiting, result.waitingHeld, 'waiting', 'View waiting orders'],
    [accountGroupLabels.overdue, result.overdueHeld, 'overdue', 'View eBay call list']
  ];
  $('report-summary').innerHTML = cards.map(([title, g, view, action]) => {
    const known = view ? g.heldAmountKnown : g.itemValueKnown;
    const amount = money(view ? g.heldAmount : g.itemValue);
    return `<article${view ? ` id="${view}-holds"` : g === result.inTransit ? ' id="carrier-scans"' : ''}>
      <h2>${title}</h2><strong>${g.orders.toLocaleString()} ${g.orders === 1 ? 'order' : 'orders'}</strong>
      <small>${g.packages.toLocaleString()} tracked ${g.packages === 1 ? 'package' : 'packages'}</small>
      <strong class="amount">${amount}${known < g.orders ? ' · partial' : ''}</strong>
      <small>${view ? 'Confirmed held dollars' : 'Net item value'} · ${known} of ${g.orders} amounts verified</small>
      ${view ? `<button type="button" data-held-view="${view}">${action}</button>`
        : `<small>${g.heldOrders} ${g.heldOrders === 1 ? 'order has' : 'orders have'} held funds · ${g.unknownFunds} payment ${g.unknownFunds === 1 ? 'status' : 'statuses'} unconfirmed</small>`}
      ${g === result.inTransit ? scanSplit(result.scanQueue, queueUnavailable, expanded) : ''}
    </article>`;
  }).join('');
  for (const d of $('report-summary').querySelectorAll('details[data-queue][open]')) {
    d.querySelector('ul').scrollTop = expanded.get(d.dataset.queue);
  }
  renderWaitingTimeline($('waiting-holds'), result, selection);
  $('report-jumps').hidden = false;
  const card = $('overdue-holds');
  card.append(holdControls);
  holdControls.hidden = $('report-account').hidden;
  $('holds-checked').textContent = verifiedAt ? `Seller Hub checked ${date(verifiedAt)} ET` : 'No verified Seller Hub list available';
  const checks = result.rows.map(r => Date.parse(r.checked)).filter(Number.isFinite);
  const gap = result.acceptanceUnconfirmed;
  $('report-breakdown').innerHTML = `<h2>Why the shipment totals differ</h2><p><strong>${gap.orders} orders · ${money(gap.itemValue)}${gap.itemValueKnown < gap.orders ? ' verified so far' : ''}</strong> have no confirmed carrier acceptance in the saved evidence. ${gap.itemValueKnown} of ${gap.orders} item values verified. Missing tracking does not prove a package was never shipped or delivered.</p><div class="report-table-wrap"><table><thead><tr><th>Saved shipment evidence</th><th>Orders</th><th>Packages</th><th>Net item value</th></tr></thead><tbody>${result.breakdown.map(g => `<tr><td>${escape(g.label)}</td><td>${g.orders}</td><td>${g.packages}</td><td>${money(g.itemValue)}${g.itemValueKnown < g.orders ? ' · partial' : ''}</td></tr>`).join('')}<tr class="report-total"><td>Delivery not confirmed · total</td><td>${result.undelivered.orders}</td><td>${result.undelivered.packages}</td><td>${money(result.undelivered.itemValue)}${result.undelivered.itemValueKnown < result.undelivered.orders ? ' · partial' : ''}</td></tr></tbody></table></div><p>Awaiting first scan means the latest usable carrier response is pre-transit. Unconfirmed status means tracking is missing, unavailable, outdated, or requires review.</p>${result.carrierBreakdown.length ? `<p><strong>Orders without confirmed acceptance, by carrier:</strong> ${result.carrierBreakdown.map(g => `${escape(g.carrier.toUpperCase())}: ${g.orders} orders, ${money(g.itemValue)}${g.itemValueKnown < g.orders ? ' verified so far' : ''}`).join(' · ')}.</p>` : ''}<details><summary>Review the ${gap.orders} orders without confirmed acceptance</summary><div class="report-table-wrap"><table><thead><tr><th>Order</th><th>Shipment evidence</th><th>Carrier / tracking</th><th>Net item value</th><th>Last tracking check</th></tr></thead><tbody>${result.rows.filter(r => r.delivery === 'not_confirmed' && !r.inTransit).sort((a,b) => (b.sales ?? -1) - (a.sales ?? -1)).map(r => `<tr><td><a href="shipment-watch.html?shipment=${encodeURIComponent(r.packageIds[0] || r.order_number)}" target="_blank" rel="noopener">${escape(r.order_number)}</a><small>${escape(r.platform)}</small></td><td>${escape(shipmentLabels[r.stage])}</td><td>${escape(r.carriers.toUpperCase())}<small>${escape(r.tracking || 'Needs verification')}</small></td><td>${r.sales === null ? 'Needs verification' : money(r.sales/100)}</td><td>${escape(date(r.trackingChecked))}</td></tr>`).join('')}</tbody></table></div></details>`;
  $('report-coverage').innerHTML = `<p><strong>Snapshot: ${escape(date(result.generatedAt))} ET</strong></p><p>${result.total.orders} unique orders across ${result.total.packages} active tracked packages. ${result.stoppedPackages} stopped packages excluded. ${result.splitDeliveryOrders} orders have both delivered and delivery-pending packages; delivery remains unconfirmed for the whole order.</p><p>Carrier accepted means at least one package awaiting delivery has an acceptance scan, including stalled or exception shipments. This is a subset of delivery not confirmed, which also includes missing or unavailable tracking. Orders are counted once: carrier accepted first, then unconfirmed status, then awaiting first scan. Packages are grouped by their own evidence.</p><p>Net item value excludes tax and shipping and is not a payout or held-funds balance. Reload saved report uses stored records. Refresh eBay holds checks Seller Hub and keeps the saved delivery dates.</p><p>Saved payment checks: ${checks.length ? `${escape(date(Math.min(...checks)))} – ${escape(date(Math.max(...checks)))} ET` : 'Not available'}. ${result.total.stalePayments} orders have checks older than 24 hours or missing.</p><p>${result.allDelivered.orders} orders have all tracked packages delivered; ${result.allDelivered.unknownFunds} of those have unconfirmed payment status.</p>${failed ? `<p class="report-warning">Financial loading failed for ${failed} orders. Their amounts and statuses remain unverified; refresh to retry.</p>` : ''}`;
  $('report-followup-notes').textContent = `${result.excludedHeld.orders} delivered orders with returns, disputes, claims, cancellations or refunds are excluded. ${result.authenticationHeld.orders} awaiting authentication are shown separately. ${result.followupNeedsVerification.orders} need verification, including ${result.unverifiedIssues.orders} with missing or stale issue checks. Both payment groups require a verified delivery date and held amount, plus payment and issue checks from the last 24 hours.`;
  if (reviewing) $('report-breakdown').querySelector('details')?.setAttribute('open', '');
  if (!automatic) page = 0;
  renderTable();
}
function clearReport() {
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
  $('report-export').disabled = true;
  $('report-held-count').textContent = ''; $('report-page').textContent = '';
  $('report-prev').hidden = true; $('report-next').hidden = true;
  $('report-status').textContent = 'Loading all tracked shipments…';
}
async function loadShipmentData(market, run, cached) {
    const index = await rpc('shipment_watch_index', {_filter:'all',_search:'',_platform:market});
    if (run !== generation) return;
    if (!index.settings?.can_finance) {
      clearReport();
      throw Error('Sign in with an active administrator account to view financial reports.');
    }
    // Refresh the queue on every report check, independently of the payment cache.
    const checks = await rpc('shipment_funds_scan_queue', {_platform:market}).catch(() => null);
    if (run !== generation) return;
    const {packages, orders, queueUnavailable} = shipmentOrders(index, market, checks);
    const liveKeys = new Set(orders.map(o => o.platform + ':' + o.order_id));
    // Shipment Watch checks deliveries once a minute. Keep the much larger
    // financial history on its 15-minute cadence, loading new orders immediately.
    const reuse = cached && Date.now() - cached.loadedAt < FINANCIAL_CHECK;
    const loadedAt = reuse ? cached.loadedAt : Date.now();
    const records = reuse ? new Map([...cached.records].filter(([key])=>liveKeys.has(key))) : new Map();
    const needed = orders.filter(o => !records.has(o.platform + ':' + o.order_id));
    let cursor = 0, done = 0, failed = 0;
    await Promise.all(Array.from({length:3}, async () => {
      while (cursor < needed.length && run === generation) {
        const batch = needed.slice(cursor, cursor += 50);
        try { for (const r of await rpc('shipment_watch_financials', {_orders:batch.map(({platform,order_id}) => ({platform,order_id}))}) || []) records.set(r.key, r); }
        catch { failed += batch.length; }
        done += batch.length;
        if (run === generation && !cached) $('report-status').textContent = `Checking financial evidence: ${done} of ${needed.length} orders…`;
      }
    }));
    return {packages, orders, records, failed, loadedAt, queueUnavailable};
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
async function refresh(checkHolds = false, automatic = false) {
  if (busy) return;
  busy = true;
  lastCheck = Date.now();
  const run = ++generation;
  const market = $('report-platform').value;
  const oldTotal = report?.overdueHeld;
  const button = $('refresh-holds');
  button.disabled = $('report-refresh').disabled = $('report-platform').disabled = true;
  if (!checkHolds && !automatic) clearReport();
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
    const source = checkHolds && baseline ? baseline : await loadShipmentData(market, run, automatic && baseline);
    if (run !== generation) return;
    const {packages, orders, failed} = source;
    // Never leave a prior clean issue check in the cache if a later batch fails.
    const records = new Map(reconcileShipmentPayments(source.records, account));
    const heldSales = new Set(account?.entries?.filter(r => r.kind === 'sale').map(r => r.oid));
    const incomplete = failed || orders.some(o => o.platform === 'ebay' && heldSales.has(o.order_number) && !records.has('ebay:' + o.order_id));
    if (checkHolds && incomplete) throw Error('Payment records are incomplete. Reload the saved report and retry.');
    const initial = buildShipmentFundsReport(packages, orders, records);
    const candidates = [...new Map([
      ...initial.rows.filter(r => r.delivery === 'delivered' && r.held && r.heldCents !== 0),
      ...(account?.entries||[]).filter(r=>r.kind==='sale'&&r.order_id).map(r=>({platform:'ebay',order_id:r.order_id}))
    ].map(r=>[r.platform+':'+r.order_id,r])).values()];
    const followups=new Map();
    let followupFailed = 0;
    if (!automatic) $('report-status').textContent = 'Checking returns, disputes and payment follow-up eligibility…';
    for (let at=0; at<candidates.length && run===generation; at+=50) {
      const batch=candidates.slice(at,at+50);
      try {
        for(const evidence of await rpc('shipment_funds_followup',{_orders:batch.map(({platform,order_id})=>({platform,order_id}))}) || []) {
          followups.set(evidence.key,evidence);
          const record=records.get(evidence.key);if(record)records.set(evidence.key,{...record,followup:evidence});
        }
      } catch {followupFailed+=batch.length;}
    }
    if (run !== generation) return;
    const missingChecks = followupFailed || candidates.some(r => r.platform === 'ebay' && !followups.has('ebay:' + r.order_id));
    if (checkHolds && missingChecks) {
      throw Error('The order checks were incomplete. Try again.');
    }
    recalculate = preserveView => {
      const now = Date.now();
      report = buildShipmentFundsReport(packages, orders, records, now);
      const funds = buildAccountFunds(account, report.rows, followups, now);
      const host = $('report-account');
      if (!host.hidden) {
        const expanded = new Set([...host.querySelectorAll('details[open]')].map(el=>el.dataset.stage));
        renderAccountFunds(host, funds, accountError);
        if (preserveView && expanded.size) {
          for (const el of host.querySelectorAll('details')) el.open = expanded.has(el.dataset.stage);
        }
      }
      verifiedAt = funds.verifiedAt;
      render(report, failed, preserveView, source.queueUnavailable);
      if (missingChecks || failed) {
        const warning = document.createElement('small');
        warning.className = 'report-warning';
        warning.textContent = 'Some checks failed. Orders without verified amounts or issue checks are excluded.';
        $('waiting-holds').querySelector('[data-held-view]').before(warning);
      }
    };
    baseline = incomplete ? null : source;
    recalculate(automatic);
    $('report-export').disabled = false;
    $('report-status').textContent = source.queueUnavailable || report.scanQueue.unknown.orders
      ? 'Report ready with unverified Pending Orders status. Reload to retry.'
      : failed || missingChecks || accountError ? 'Report ready with unverified amounts or follow-up evidence. See coverage below.' : 'Report ready. Based on the latest saved evidence.';
    if (checkHolds) {
      holdMessage(overdueChange(oldTotal, report.overdueHeld));
      $('report-status').textContent = 'eBay holds refreshed. Delivery dates use saved tracking.';
      button.scrollIntoView({block:'nearest'});
    } else if (!oldTotal && ['#carrier-scans','#waiting-holds','#held-orders','#overdue-holds'].includes(location.hash)) {
      $(location.hash.slice(1)).scrollIntoView({block:location.hash === '#overdue-holds' ? 'center' : 'start'});
    }
  } catch (error) {
    if (run !== generation) return;
    const message = (checkHolds || automatic) && report ? `${error.message} Showing the previous figures.` : error.message;
    if (checkHolds) holdMessage(message, true);
    $('report-status').textContent = message;
  } finally {
    if (run === generation) {
      busy = false;
      scheduleCutoff();
      button.removeAttribute('aria-busy');
      button.disabled = $('report-refresh').disabled = $('report-platform').disabled = false;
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
  $('report-summary').addEventListener('click',event=>{
    // Recheck on return from an order, even if the regular minute is not up.
    if (event.target.closest('.scan-part a')) lastCheck = 0;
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
  $('report-export').addEventListener('click', () => {
    if (!report) return;
    downloadRows(report.rows,'shipment-funds-report');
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
function downloadRows(rows,name) {
  if(!report)return;
  const url=URL.createObjectURL(new Blob([reportCsv(rows)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=name+'-'+report.generatedAt.slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
if (window.supabaseClient) start(); else document.addEventListener('supabase-ready', start, {once:true});
