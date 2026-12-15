import { ebayCell } from './shipment-ebay-status.mjs?v=20261214-ebay-status';
import { buildShipmentFundsReport, reportCsv, shipmentLabels } from './shipment-funds-report.mjs?v=20261214-ebay-status';
import { money } from './shipment-watch-money.mjs?v=20261206-reconcile';
import { buildAccountFunds, reconcileShipmentPayments } from './shipment-funds-account.mjs?v=20261214-ebay-status';
import { renderAccountFunds } from './shipment-funds-account-view.mjs?v=20261214-ebay-status';
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = value => value ? new Date(value).toLocaleString('en-US', {timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}) : 'Not verified';
let db, report, heldRows = [], page = 0, generation = 0, busy = false, timer;
const followupLabels = {authentication:'Awaiting authentication',overdue:'Ready for eBay follow-up',waiting:'Within two business days',verify_issues:'Refresh issue checks',verify_delivery:'Verify delivery date',verify_amount:'Verify held amount',verify_payment:'Refresh payment evidence'};
async function rpc(name, args) { const { data, error } = await db.rpc(name, args); if (error) throw Error(error.message); return data; }
function renderTable() {
  const view = $('report-held-view').value, shipping = $('report-ebay-status').value;
  const base = (report?.rows || []).filter(r => view === 'all' ? r.routineHold : r.followupStatus === view);
  heldRows = base.filter(r => shipping === 'all' || (r.ebay?.status || 'unknown') === shipping)
    .sort((a,b) => (b.heldCents ?? -1) - (a.heldCents ?? -1) || String(a.order_number).localeCompare(String(b.order_number)));
  const shown = heldRows.slice(page * 50, page * 50 + 50);
  $('report-held-rows').innerHTML = shown.map(r => `<tr><td>${r.platform === 'ebay' ? `<a href="https://www.ebay.com/mesh/ord/details?orderid=${encodeURIComponent(r.order_number)}" target="_blank" rel="noopener">${escape(r.order_number)}</a>` : escape(r.order_number)}<small>${escape(r.buyer || r.platform)}</small></td><td>${r.heldCents === null ? 'Needs verification' : money(r.heldCents / 100)}</td><td>${escape(date(r.deliveredAt))}<small>${r.businessDays === null ? 'Date needs verification' : `${r.businessDays} complete business days`}</small></td><td>${ebayCell(r.ebay,r.order_number,escape,date)}</td><td>${escape(followupLabels[r.followupStatus])}<small>${r.followupDueDay ? `Two business days end ${escape(r.followupDueDay)} ET` : ''}</small></td><td>${escape(r.holdMemo || 'No release explanation saved')}<small>${escape(r.carriers.toUpperCase())} · ${escape(r.tracking)}</small></td><td>${escape(date(r.checked))}<small>${escape(r.source)}${r.stale ? ' · older than 24h or missing' : ''}</small></td></tr>`).join('') || '<tr><td colspan="7" class="report-empty">No orders qualify for this payment follow-up view.</td></tr>';
  $('report-held-count').textContent = `${heldRows.length} unique orders · ${money(heldRows.reduce((s,r)=>s+(r.heldCents ?? 0),0)/100)}${heldRows.some(r=>r.heldCents===null)?' · partial':''}`;
  $('report-page').textContent = heldRows.length ? `${page * 50 + 1}–${Math.min(page * 50 + 50, heldRows.length)} of ${heldRows.length}` : '';
  $('report-call-export').disabled = !report?.rows.some(r=>r.followupStatus==='overdue' && (shipping==='all'||r.ebay?.status===shipping));
  $('report-prev').hidden = page === 0;
  $('report-next').hidden = (page + 1) * 50 >= heldRows.length;
}
function render(result, failed) {
  const cards = [['Carrier accepted · delivery pending', result.inTransit, false], ['Delivery not confirmed · total', result.undelivered, false], ['Delivered · routine held funds', result.deliveredHeld, true], ['Over 2 business days · still held', result.overdueHeld, true]];
  $('report-summary').innerHTML = cards.map(([title, g, hold]) => `<article><h2>${title}</h2><strong>${g.orders.toLocaleString()} orders</strong><small>${g.packages.toLocaleString()} tracked packages</small><strong class="amount">${money(hold ? g.heldAmount : g.itemValue)}${(hold ? g.heldAmountKnown < g.heldOrders : g.itemValueKnown < g.orders) ? ' · partial' : ''}</strong><small>${hold ? 'Confirmed held dollars' : 'Net item value'} · ${hold ? g.heldAmountKnown : g.itemValueKnown} of ${g.orders} amounts verified</small>${hold ? `<small>${g.staleHeld} held orders have payment evidence older than 24 hours or missing</small>` : `<small>${g.heldOrders} orders have held funds · ${g.unknownFunds} payment statuses unconfirmed</small>`}</article>`).join('');
  const checks = result.rows.map(r => Date.parse(r.checked)).filter(Number.isFinite);
  const gap = result.acceptanceUnconfirmed;
  $('report-breakdown').innerHTML = `<h2>Why the shipment totals differ</h2><p><strong>${gap.orders} orders · ${money(gap.itemValue)}${gap.itemValueKnown < gap.orders ? ' verified so far' : ''}</strong> have no confirmed carrier acceptance in the saved evidence. ${gap.itemValueKnown} of ${gap.orders} item values verified. Missing tracking does not prove a package was never shipped or delivered.</p><div class="report-table-wrap"><table><thead><tr><th>Saved shipment evidence</th><th>Orders</th><th>Packages</th><th>Net item value</th></tr></thead><tbody>${result.breakdown.map(g => `<tr><td>${escape(g.label)}</td><td>${g.orders}</td><td>${g.packages}</td><td>${money(g.itemValue)}${g.itemValueKnown < g.orders ? ' · partial' : ''}</td></tr>`).join('')}<tr class="report-total"><td>Delivery not confirmed · total</td><td>${result.undelivered.orders}</td><td>${result.undelivered.packages}</td><td>${money(result.undelivered.itemValue)}${result.undelivered.itemValueKnown < result.undelivered.orders ? ' · partial' : ''}</td></tr></tbody></table></div><p>Awaiting first scan means the latest usable carrier response is pre-transit. Unconfirmed status means tracking is missing, unavailable, outdated, or requires review.</p>${result.carrierBreakdown.length ? `<p><strong>Orders without confirmed acceptance, by carrier:</strong> ${result.carrierBreakdown.map(g => `${escape(g.carrier.toUpperCase())}: ${g.orders} orders, ${money(g.itemValue)}${g.itemValueKnown < g.orders ? ' verified so far' : ''}`).join(' · ')}.</p>` : ''}<details><summary>Review the ${gap.orders} orders without confirmed acceptance</summary><div class="report-table-wrap"><table><thead><tr><th>Order</th><th>Shipment evidence</th><th>Carrier / tracking</th><th>Net item value</th><th>Last tracking check</th></tr></thead><tbody>${result.rows.filter(r => r.delivery === 'not_confirmed' && !r.inTransit).sort((a,b) => (b.sales ?? -1) - (a.sales ?? -1)).map(r => `<tr><td><a href="shipment-watch.html?shipment=${encodeURIComponent(r.packageIds[0] || r.order_number)}" target="_blank" rel="noopener">${escape(r.order_number)}</a><small>${escape(r.platform)}</small></td><td>${escape(shipmentLabels[r.stage])}</td><td>${escape(r.carriers.toUpperCase())}<small>${escape(r.tracking || 'Needs verification')}</small></td><td>${r.sales === null ? 'Needs verification' : money(r.sales/100)}</td><td>${escape(date(r.trackingChecked))}</td></tr>`).join('')}</tbody></table></div></details>`;
  $('report-coverage').innerHTML = `<p><strong>Snapshot: ${escape(date(result.generatedAt))} ET</strong></p><p>${result.total.orders} unique orders across ${result.total.packages} active tracked packages. ${result.stoppedPackages} stopped packages excluded. ${result.splitDeliveryOrders} orders have both delivered and delivery-pending packages; delivery remains unconfirmed for the whole order.</p><p>Carrier accepted means at least one package awaiting delivery has an acceptance scan, including stalled or exception shipments. This is a subset of delivery not confirmed, which also includes missing or unavailable tracking. Orders are counted once: carrier accepted first, then unconfirmed status, then awaiting first scan. Packages are grouped by their own evidence.</p><p>Net item value excludes tax and shipping and is not a payout or held-funds balance. Refresh reloads saved evidence; it does not itself contact every carrier.</p><p>Saved payment checks: ${checks.length ? `${escape(date(Math.min(...checks)))} – ${escape(date(Math.max(...checks)))} ET` : 'Not available'}. ${result.total.stalePayments} orders have checks older than 24 hours or missing.</p><p>${result.allDelivered.orders} orders have all tracked packages delivered; ${result.allDelivered.unknownFunds} of those have unconfirmed payment status.</p>${failed ? `<p class="report-warning">Financial loading failed for ${failed} orders. Their amounts and statuses remain unverified; refresh to retry.</p>` : ''}`;
  $('report-followup-notes').textContent = `${result.excludedHeld.orders} delivered orders with returns, disputes, claims, cancellations or refunds are excluded from payment follow-up totals. ${result.authenticationHeld.orders} awaiting authentication are shown separately. ${result.unverifiedIssues.orders} held orders are also withheld because issue checks are missing or older than 24 hours. ${result.followupNeedsVerification.orders} held orders need date, amount, payment or issue verification before they can enter the call list.`;
  const needsTracking = result.rows.filter(r => r.routineHold && r.ebay?.status === 'no_tracking');
  $('report-missing-tracking').hidden = !needsTracking.length;
  $('report-missing-tracking').textContent = needsTracking.length === 1 ? 'See 1 delivered order without eBay tracking' : 'See ' + needsTracking.length + ' delivered orders without eBay tracking';
  page = 0; renderTable();
}
async function refresh() {
  if (busy) return;
  busy = true; const run = ++generation;
  report = null; heldRows = []; $('report-summary').replaceChildren(); $('report-breakdown').replaceChildren(); $('report-coverage').replaceChildren(); $('report-held-rows').replaceChildren(); $('report-followup-notes').textContent='';$('report-missing-tracking').hidden=true;$('report-missing-tracking').textContent=''; $('report-call-export').disabled=true;
  $('report-account').replaceChildren();
  $('report-export').disabled = true; $('report-refresh').disabled = true;
  $('report-platform').disabled = true; $('report-held-count').textContent = ''; $('report-page').textContent = '';
  $('report-prev').hidden = true; $('report-next').hidden = true;
  $('report-status').textContent = 'Loading all tracked shipments…';
  try {
    const market = $('report-platform').value;
    $('report-account').hidden=!['ebay','all'].includes(market);
    let account=null,accountError='';
    if(!$('report-account').hidden){try{account=await rpc('shipment_funds_account');}catch{accountError='Account-wide funds could not be loaded. The shipment totals below do not represent the whole eBay balance.';}}
    const index = await rpc('shipment_watch_index', {_filter:'all',_search:'',_platform:market});
    if (run !== generation) return;
    if (!index.settings?.can_finance) throw Error('Sign in with an active administrator account to view financial reports.');
    const eligibleKeys = new Set(index.orders.filter(o => market === 'all' || o.platform === market).map(o => o.platform + ':' + o.order_id));
    const packages = index.packages.map(p => ({...p, orders:(p.orders || []).filter(key => eligibleKeys.has(key))})).filter(p => p.orders.length);
    const liveKeys = new Set(packages.filter(p => !p.stopped_at && p.state !== 'stopped').flatMap(p => p.orders || []));
    const orders = [...new Map(index.orders.filter(o => liveKeys.has(o.platform + ':' + o.order_id)).map(o => [o.platform + ':' + o.order_id, o])).values()];
    let records = new Map(); let cursor = 0, done = 0, failed = 0;
    await Promise.all(Array.from({length:3}, async () => {
      while (cursor < orders.length && run === generation) {
        const batch = orders.slice(cursor, cursor += 50);
        try { for (const r of await rpc('shipment_watch_financials', {_orders:batch.map(({platform,order_id}) => ({platform,order_id}))}) || []) records.set(r.key, r); }
        catch { failed += batch.length; }
        done += batch.length;
        if (run === generation) $('report-status').textContent = `Checking financial evidence: ${done} of ${orders.length} orders…`;
      }
    }));
    records=reconcileShipmentPayments(records,account);
    const initial = buildShipmentFundsReport(packages, orders, records);
    const candidates = [...new Map([
      ...initial.rows.filter(r => r.delivery === 'delivered' && r.held && r.heldCents !== 0),
      ...(account?.entries||[]).filter(r=>r.kind==='sale'&&r.order_id).map(r=>({platform:'ebay',order_id:r.order_id}))
    ].map(r=>[r.platform+':'+r.order_id,r])).values()];
    const followups=new Map();
    let followupFailed = 0;
    $('report-status').textContent = 'Checking returns, disputes and payment follow-up eligibility…';
    for (let at=0; at<candidates.length && run===generation; at+=50) {
      const batch=candidates.slice(at,at+50);
      try {
        for(const evidence of await rpc('shipment_funds_followup',{_orders:batch.map(({platform,order_id})=>({platform,order_id}))}) || []) {
          followups.set(evidence.key,evidence);
          const record=records.get(evidence.key);if(record)record.followup=evidence;
        }
      } catch {followupFailed+=batch.length;}
    }
    if (run !== generation) return;
    report = buildShipmentFundsReport(packages, orders, records);
    if(!$('report-account').hidden)renderAccountFunds($('report-account'),buildAccountFunds(account,report.rows,followups),accountError);
    render(report, failed); $('report-export').disabled = false;
    $('report-status').textContent = failed || followupFailed || accountError ? 'Report ready with unverified amounts or follow-up evidence. See coverage below.' : 'Report ready. Based on the latest saved evidence.';
  } catch (error) { if (run === generation) $('report-status').textContent = error.message; }
  finally { if (run === generation) { busy = false; $('report-refresh').disabled = false; $('report-platform').disabled = false; } }
}
async function start() {
  db = window.supabaseClient;
  const {data:{session}} = await db.auth.getSession();
  if (!session) { $('report-status').innerHTML = 'Please <a href="index.html">sign in</a> to view the report.'; return; }
  $('report-controls').addEventListener('submit', event => {event.preventDefault();refresh();});
  $('report-platform').addEventListener('change',()=>refresh());
  $('report-prev').addEventListener('click', () => {page--;renderTable();});
  $('report-next').addEventListener('click', () => {page++;renderTable();});
  $('report-missing-tracking').addEventListener('click',()=>{
    $('report-held-view').value='all';$('report-ebay-status').value='no_tracking';
    page=0;renderTable();$('report-ebay-status').focus();
  });
  $('report-ebay-status').addEventListener('change',()=>{page=0;renderTable();});
  $('report-held-view').addEventListener('change',()=>{page=0;renderTable();});
  $('report-call-export').addEventListener('click',()=>downloadRows(report?.rows.filter(r=>r.followupStatus==='overdue' && ($('report-ebay-status').value==='all'||r.ebay?.status===$('report-ebay-status').value)) || [],'ebay-payment-call-list'));
  $('report-export').addEventListener('click', () => {
    if (!report) return;
    downloadRows(report.rows,'shipment-funds-report');
  });
  db.auth.onAuthStateChange(event => {if(event === 'SIGNED_OUT'){generation++;clearInterval(timer);report=null;heldRows=[];$('report-account').replaceChildren();$('report-account').hidden=true;$('report-summary').replaceChildren();$('report-breakdown').replaceChildren();$('report-coverage').replaceChildren();$('report-held-rows').replaceChildren();$('report-followup-notes').textContent='';$('report-missing-tracking').hidden=true;$('report-missing-tracking').textContent='';$('report-export').disabled=true;$('report-call-export').disabled=true;$('report-status').textContent='Signed out. Sign in to continue.';}});
  await refresh(); timer = setInterval(() => {if (!document.hidden) refresh();}, 900000);
}
function downloadRows(rows,name) {
  if(!report)return;
  const url=URL.createObjectURL(new Blob([reportCsv(rows)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=name+'-'+report.generatedAt.slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
if (window.supabaseClient) start(); else document.addEventListener('supabase-ready', start, {once:true});
