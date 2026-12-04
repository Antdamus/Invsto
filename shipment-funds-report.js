import { buildShipmentFundsReport, reportCsv } from './shipment-funds-report.mjs?v=20261203';
import { money } from './shipment-watch-money.mjs?v=20261128-finance';
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = value => value ? new Date(value).toLocaleString('en-US', {timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}) : 'Not verified';
let db, report, heldRows = [], page = 0, generation = 0, busy = false, timer;
async function rpc(name, args) { const { data, error } = await db.rpc(name, args); if (error) throw Error(error.message); return data; }
function renderTable() {
  const shown = heldRows.slice(page * 50, page * 50 + 50);
  $('report-held-rows').innerHTML = shown.map(r => `<tr><td>${r.platform === 'ebay' ? `<a href="ebay-order-history.html?historySearch=${encodeURIComponent(r.order_number)}&allDates=true" target="_blank" rel="noopener">${escape(r.order_number)}</a>` : escape(r.order_number)}</td><td>${escape(r.platform)}</td><td>${r.heldCents === null ? 'Needs verification' : money(r.heldCents / 100)}</td><td>${r.sales === null ? 'Needs verification' : money(r.sales / 100)}</td><td>${r.fundStatus === 'mixed' ? 'Partly released / mixed' : 'On hold'}</td><td>${escape(date(r.checked))}<small>${escape(r.source)}${r.stale ? ' · older than 24h or missing' : ''}</small></td></tr>`).join('') || '<tr><td colspan="6" class="report-empty">No delivered orders currently have confirmed held funds in this report.</td></tr>';
  $('report-held-count').textContent = `${heldRows.length} unique orders`;
  $('report-page').textContent = heldRows.length ? `${page * 50 + 1}–${Math.min(page * 50 + 50, heldRows.length)} of ${heldRows.length}` : '';
  $('report-prev').hidden = page === 0;
  $('report-next').hidden = (page + 1) * 50 >= heldRows.length;
}
function render(result, failed) {
  const cards = [['In transit', result.inTransit, false], ['All undelivered', result.undelivered, false], ['Delivered · funds on hold', result.deliveredHeld, true]];
  $('report-summary').innerHTML = cards.map(([title, g, hold]) => `<article><h2>${title}</h2><strong>${g.orders.toLocaleString()} orders</strong><small>${g.packages.toLocaleString()} tracked packages</small><strong class="amount">${money(hold ? g.heldAmount : g.itemValue)}${(hold ? g.heldAmountKnown < g.heldOrders : g.itemValueKnown < g.orders) ? ' · partial' : ''}</strong><small>${hold ? 'Confirmed held dollars' : 'Net item value'} · ${hold ? g.heldAmountKnown : g.itemValueKnown} of ${g.orders} amounts verified</small>${hold ? `<small>${g.staleHeld} held orders have payment evidence older than 24 hours or missing</small>` : `<small>${g.heldOrders} orders have held funds · ${g.unknownFunds} payment statuses unconfirmed</small>`}</article>`).join('');
  const checks = result.rows.map(r => Date.parse(r.checked)).filter(Number.isFinite);
  $('report-coverage').innerHTML = `<p><strong>Snapshot: ${escape(date(result.generatedAt))} ET</strong></p><p>${result.total.orders} unique orders across ${result.total.packages} active tracked packages. ${result.stoppedPackages} stopped packages excluded. ${result.splitDeliveryOrders} orders have both delivered and undelivered packages; these remain undelivered.</p><p>In transit means a carrier acceptance scan exists and delivery is not confirmed, including stalled or exception shipments. It is a subset of all undelivered orders.</p><p>Saved payment checks: ${checks.length ? `${escape(date(Math.min(...checks)))} – ${escape(date(Math.max(...checks)))} ET` : 'Not available'}. ${result.total.stalePayments} orders have checks older than 24 hours or missing.</p><p>${result.allDelivered.orders} orders have all tracked packages delivered; ${result.allDelivered.unknownFunds} of those have unconfirmed payment status.</p>${failed ? `<p class="report-warning">Financial loading failed for ${failed} orders. Their amounts and statuses remain unverified; refresh to retry.</p>` : ''}`;
  heldRows = result.rows.filter(r => r.delivery === 'delivered' && r.held).sort((a, b) => (b.heldCents ?? -1) - (a.heldCents ?? -1) || String(a.order_number).localeCompare(String(b.order_number)));
  page = 0; renderTable();
}
async function refresh() {
  if (busy) return;
  busy = true; const run = ++generation;
  report = null; heldRows = []; $('report-summary').replaceChildren(); $('report-coverage').replaceChildren(); $('report-held-rows').replaceChildren();
  $('report-export').disabled = true; $('report-refresh').disabled = true;
  $('report-platform').disabled = true; $('report-held-count').textContent = ''; $('report-page').textContent = '';
  $('report-prev').hidden = true; $('report-next').hidden = true;
  $('report-status').textContent = 'Loading all tracked shipments…';
  try {
    const market = $('report-platform').value;
    const index = await rpc('shipment_watch_index', {_filter:'all',_search:'',_platform:market});
    if (run !== generation) return;
    if (!index.settings?.can_finance) throw Error('Sign in with an active administrator account to view financial reports.');
    const eligibleKeys = new Set(index.orders.filter(o => market === 'all' || o.platform === market).map(o => o.platform + ':' + o.order_id));
    const packages = index.packages.map(p => ({...p, orders:(p.orders || []).filter(key => eligibleKeys.has(key))})).filter(p => p.orders.length);
    const liveKeys = new Set(packages.filter(p => !p.stopped_at && p.state !== 'stopped').flatMap(p => p.orders || []));
    const orders = [...new Map(index.orders.filter(o => liveKeys.has(o.platform + ':' + o.order_id)).map(o => [o.platform + ':' + o.order_id, o])).values()];
    const records = new Map(); let cursor = 0, done = 0, failed = 0;
    await Promise.all(Array.from({length:3}, async () => {
      while (cursor < orders.length && run === generation) {
        const batch = orders.slice(cursor, cursor += 50);
        try { for (const r of await rpc('shipment_watch_financials', {_orders:batch.map(({platform,order_id}) => ({platform,order_id}))}) || []) records.set(r.key, r); }
        catch { failed += batch.length; }
        done += batch.length;
        if (run === generation) $('report-status').textContent = `Checking financial evidence: ${done} of ${orders.length} orders…`;
      }
    }));
    if (run !== generation) return;
    report = buildShipmentFundsReport(packages, orders, records);
    render(report, failed); $('report-export').disabled = false;
    $('report-status').textContent = failed ? 'Report ready with unverified amounts. See coverage below.' : 'Report ready. Based on the latest saved evidence.';
  } catch (error) { if (run === generation) $('report-status').textContent = error.message; }
  finally { if (run === generation) { busy = false; $('report-refresh').disabled = false; $('report-platform').disabled = false; } }
}
async function start() {
  db = window.supabaseClient;
  const {data:{session}} = await db.auth.getSession();
  if (!session) { $('report-status').innerHTML = 'Please <a href="index.html">sign in</a> to view the report.'; return; }
  $('report-controls').addEventListener('submit', event => {event.preventDefault();refresh();});
  $('report-prev').addEventListener('click', () => {page--;renderTable();});
  $('report-next').addEventListener('click', () => {page++;renderTable();});
  $('report-export').addEventListener('click', () => {
    if (!report) return;
    const url = URL.createObjectURL(new Blob([reportCsv(report.rows)], {type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = 'shipment-funds-report-' + report.generatedAt.slice(0,10) + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
  });
  db.auth.onAuthStateChange(event => {if(event === 'SIGNED_OUT'){generation++;clearInterval(timer);report=null;heldRows=[];$('report-summary').replaceChildren();$('report-coverage').replaceChildren();$('report-held-rows').replaceChildren();$('report-export').disabled=true;$('report-status').textContent='Signed out. Sign in to continue.';}});
  await refresh(); timer = setInterval(() => {if (!document.hidden) refresh();}, 900000);
}
if (window.supabaseClient) start(); else document.addEventListener('supabase-ready', start, {once:true});
