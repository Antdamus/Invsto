import {known, money, orderKey} from './shipment-watch-money.mjs?v=20261206-reconcile';
import {orderWorkspaceLink} from './shipment-funds-scan-queue.mjs?v=20261224-shared-labels';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ny = {timeZone:'America/New_York'};
const clock = new Intl.DateTimeFormat('en-US',{...ny,hour:'numeric',minute:'2-digit',second:'2-digit'});
const timestamp = new Intl.DateTimeFormat('en-US',{...ny,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const count = (n,unit) => `${n.toLocaleString()} ${unit}${n === 1 ? '' : 's'}`;
const groupNames = {first:'First carrier scans',all:'All carrier scans',delivered:'Delivery scans'};
const labels = {first:'First carrier scan',package_accepted:'Accepted by carrier',package_arrived:'Arrived at facility',
  package_departed:'Departed facility',package_processed:'Processed',package_processing:'Processing',
  package_forwarded:'Forwarded',package_held:'Held by carrier',pickup_available:'Ready for pickup',
  package_damaged:'Damage reported',location_inaccessible:'Location inaccessible',notice_left:'Notice left',
  delivered:'Delivered',package_delivered:'Delivered',returned:'Return to sender',
  transit:'In transit',out_for_delivery:'Out for delivery',delivery_attempted:'Delivery attempted'};
const shipmentLink = p => `<a href="shipment-watch.html?shipment=${encodeURIComponent(p.id)}">${escape(p.tracking_number || 'Review tracking')}</a>`;

function totals(keys,records) {
  const unique = new Set(keys);
  let cents = 0, salesKnown = 0;
  for (const key of unique) {
    const row = records.get(key);
    if (!row?.sales_complete || row.currency !== 'USD' || !known(row.net_sales)) continue;
    cents += Math.round(Number(row.net_sales)*100);
    salesKnown++;
  }
  return {orders:unique.size,sales:cents/100,salesKnown};
}

// Sum order values once within each view. Split labels can have different
// first-scan dates, and a single package may carry several distinct orders.
export function carrierGroups(packages, records) {
  const events = packages.flatMap(pkg => pkg.scans.map(scan => ({pkg,scan,time:Date.parse(scan.at),
    first:Date.parse(scan.at) === Date.parse(pkg.first_scan),
    delivered:scan.kind === 'delivered' || scan.kind === 'package_delivered'})))
    .sort((a,b) => b.time - a.time || a.pkg.id.localeCompare(b.pkg.id));
  return Object.fromEntries(Object.keys(groupNames).map(key => {
    const rows = key === 'all' ? events : events.filter(event => event[key]);
    const unique = new Map(rows.map(row => [row.pkg.id,row.pkg]));
    const keys = [...unique.values()].flatMap(p => p.orders.filter(o=>o.order_id).map(orderKey));
    const missing = [...unique.values()].filter(p => !p.orders.length || p.orders.some(o=>!o.order_id)).length;
    return [key,{rows,packages:unique.size,missing,...totals(keys,records)}];
  }));
}

function valueText(group) {
  const partial = group.missing || group.salesKnown < group.orders;
  if (partial && !group.salesKnown) return 'Unverified';
  return money(group.sales) + (partial ? ' · partial' : '');
}

function detailsRow({pkg,scan,time,first},records) {
  const orderInfo = pkg.orders.map(o=>{
    const url = o.order_number && orderWorkspaceLink(o,false);
    const id = escape(o.order_number || 'Order unavailable');
    const amount = o.order_id ? valueText(totals([orderKey(o)],records)) : 'Unverified';
    return `<span>${url ? `<a href="${escape(url)}">${id}</a>` : id} · ${amount}</span>`;
  }).join('');
  return `<li>
    <time datetime="${escape(scan.at)}">${clock.format(time)}</time>
    <div><b>${escape(labels[scan.kind] || 'Carrier scan')}</b>${first && scan.kind !== 'first' ? '<em>First scan</em>' : ''}
      ${scan.details ? `<small>${escape(scan.details)}</small>` : ''}</div>
    <div>${escape(pkg.carrier?.toUpperCase() || 'Carrier')} · ${shipmentLink(pkg)}
      <div class="carrier-order-links">${orderInfo || 'No linked order · unverified'}</div></div>
  </li>`;
}

const markup = `<div class="carrier-day-head">
  <h2 id="carrier-day-title">Carrier scans today</h2>
  <div><label>New York date <input type="date" aria-label="Carrier scan date in New York"></label><button type="button" data-today>Today</button></div>
</div>
<div data-scan-status role="status"></div>
<div data-scan-body hidden>
  <div class="carrier-values">${Object.entries(groupNames).map(([key,title])=>`<button type="button" data-group="${key}" aria-controls="carrier-log" aria-expanded="false">
    <span>${title}</span><strong></strong><small></small></button>`).join('')}</div>
  <p>First scans show the earliest carrier event for each package. All scans include first scans and deliveries. Each total counts net item value once per order. Staff scans and label creation are excluded.</p>
  <details id="carrier-log"><summary></summary>
    <div class="carrier-tools"><label>Show <select>${Object.entries(groupNames).map(([key,title])=>`<option value="${key}">${title}</option>`).join('')}</select></label>
    <input type="search" aria-label="Search carrier scans" placeholder="Tracking, order or carrier"></div>
    <div class="carrier-log-count"></div>
    <ol aria-label="Carrier events in New York time" tabindex="0"></ol>
  </details>
  <footer><div data-coverage></div><details data-issues hidden><summary></summary><ul></ul></details></footer>
</div>`;

// Refresh the small tracking snapshot independently of the full payments report.
// Reuse its verified values and load only missing (often already paid) orders.
export function carrierDayPanel(host,rpc) {
  const find = selector => host.querySelector(selector);
  let platform, reportRecords, groups, records, timer, requestedDay, lastSnapshot;
  let version = 0;
  const extras = new Map();

  function drawRows(reset=false) {
    if (!groups) return;
    const key = find('select').value;
    const log = find('#carrier-log');
    const {rows} = groups[key];
    find('#carrier-log summary').textContent = `${groupNames[key]} · ${count(rows.length,'event')} · View orders and tracking`;
    host.querySelectorAll('[data-group]').forEach(button=>{
      button.setAttribute('aria-expanded',String(button.dataset.group === key && log.open));
    });
    if (!log.open) return;
    const term = find('[type=search]').value.trim().toLowerCase();
    const matches = !term ? rows : rows.filter(({pkg,scan}) => [
      pkg.carrier,pkg.tracking_number,labels[scan.kind],scan.details,...pkg.orders.map(o=>o.order_number)
    ].join(' ').toLowerCase().includes(term));
    find('.carrier-log-count').textContent = matches.length
      ? `${count(matches.length,'event')} · Newest first · ET · Order values repeat on each scan.`
      : term ? 'No scans match your search.' : 'No carrier scans in this view.';
    const list = find('ol');
    const top = list.scrollTop;
    const html = matches.map(row=>detailsRow(row,records)).join('');
    if (html !== lastSnapshot) {
      list.innerHTML = html;
      lastSnapshot = html;
    }
    list.scrollTop = reset ? 0 : top;
  }

  function display(data) {
    const today = data.day === data.today;
    const input = find('input[type=date]');
    input.max = data.today;
    if (input.value !== data.day) input.value = data.day;
    find('#carrier-day-title').textContent = today ? 'Carrier scans today' :
      'Carrier scans · ' + new Date(data.day+'T12:00:00Z').toLocaleDateString('en-US',{...ny,dateStyle:'medium'});
    groups = carrierGroups(data.packages,records);
    for (const button of host.querySelectorAll('[data-group]')) {
      const group = groups[button.dataset.group];
      button.querySelector('strong').textContent = valueText(group);
      const stats = [count(group.orders,'order'),count(group.packages,'package')];
      if (group.orders !== group.salesKnown) stats.push(`${group.orders-group.salesKnown} unverified`);
      if (group.missing) stats.push(`${group.missing} with missing links`);
      button.querySelector('small').textContent = stats.join(' · ');
    }
    const health = !data.enabled ? 'Automatic carrier checks are off.' : data.worker_error
      ? 'The last carrier check did not finish.' : !data.webhook ? 'Live notifications unavailable. Scheduled checks are active.' : '';
    const latest = groups.all.rows[0];
    const lastScan = latest ? `Latest scan ${clock.format(latest.time)} ET · ` : '';
    const stamp = data.latest_check ? ` · Latest tracking check ${timestamp.format(Date.parse(data.latest_check))} ET` : '';
    find('[data-coverage]').innerHTML = `${health ? `<b class="report-warning">${health} </b>` : ''}
      ${lastScan}Report read ${clock.format(Date.parse(data.as_of))} ET${stamp} · ${count(data.active,'active package')}.
      The page checks for new Shippo data every 20 seconds. Carrier updates may arrive later.
      Earlier shipments may show only the first, latest and delivery scans.`;
    const issues = find('[data-issues]');
    issues.hidden = !data.issues.length;
    issues.querySelector('summary').textContent = `Tracking needs attention · ${count(data.issues.length,'active package')}`;
    issues.querySelector('ul').innerHTML = data.issues.map(p=>`<li>${shipmentLink(p)} · ${escape(p.issue)}${p.last_checked_at ? ' · Last checked '+timestamp.format(Date.parse(p.last_checked_at))+' ET' : ''}</li>`).join('');
    find('[data-scan-body]').hidden = false;
    find('[data-scan-status]').textContent = '';
    drawRows();
  }

  async function load() {
    clearTimeout(timer);
    if (!platform) return;
    const run = ++version;
    const status = find('[data-scan-status]');
    if (!groups) status.textContent = 'Checking carrier scans…';
    try {
      const data = await rpc('shipment_carrier_day',{_platform:platform,_day:requestedDay});
      if (run !== version) return;
      if (!data?.day || !Array.isArray(data.packages) || !Array.isArray(data.issues)) throw Error('Missing snapshot');
      const values = new Map(reportRecords);
      const missing = new Map();
      for (const pkg of data.packages) {
        for (const o of pkg.orders) {
          const key = orderKey(o);
          if (!o.order_id || values.has(key)) continue;
          const cached = extras.get(key);
          if (cached && Date.now() - cached.time < 15*60000) values.set(key,cached.row);
          else missing.set(key,{platform:o.platform,order_id:o.order_id});
        }
      }
      const needed = [...missing.values()];
      for (let i=0; i<needed.length; i+=50) {
        const batch = needed.slice(i,i+50);
        let amounts;
        try { amounts = await rpc('shipment_watch_financials',{_orders:batch}); }
        catch (error) {
          if (error.message === 'Active admin access required') throw error;
          // Show the actual scans and label their dollar coverage as partial.
        }
        if (run !== version) return;
        const keys = new Set(batch.map(orderKey));
        for (const row of amounts || []) if (keys.has(row.key)) {
          values.set(row.key,row);
          extras.set(row.key,{row,time:Date.now()});
        }
      }
      records = values;
      display(data);
    } catch(error) {
      if (run !== version) return;
      if (error.message === 'Active admin access required') { clear(); return; }
      status.textContent = groups ? 'Carrier refresh failed. Previous results shown.' : 'Carrier data unavailable. Retrying shortly.';
    } finally {
      if (run === version && !document.hidden) timer = setTimeout(load,20000);
    }
  }

  function selectDay(day) {
    const input = find('[type=date]');
    requestedDay = day === input.max ? null : day;
    groups = null;
    find('[data-scan-body]').hidden = true;
    find('#carrier-day-title').textContent = requestedDay ? 'Carrier scans' : 'Carrier scans today';
    find('[type=search]').value = '';
    find('ol').scrollTop = 0;
    load();
  }
  function visibility() {
    if (document.hidden) clearTimeout(timer);
    else load();
  }
  function clear() {
    version++;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange',visibility);
    platform = reportRecords = groups = records = lastSnapshot = requestedDay = null;
    extras.clear();
    host.hidden = true;
    host.replaceChildren();
  }
  function show(market,available) {
    if (market !== platform) {
      clear();
      platform = market;
      host.innerHTML = markup;
      host.hidden = false;
      const log = find('#carrier-log');
      const select = find('select');
      select.value = 'all';
      log.ontoggle = () => drawRows();
      select.onchange = () => drawRows(true);
      find('[type=search]').oninput = () => drawRows(true);
      find('[type=date]').onchange = event => {
        if (event.target.value && event.target.validity.valid) selectDay(event.target.value);
      };
      find('[data-today]').onclick = () => selectDay(null);
      for (const button of host.querySelectorAll('[data-group]')) {
        button.onclick = () => {
          log.open = select.value !== button.dataset.group || !log.open;
          select.value = button.dataset.group;
          drawRows(true);
        };
      }
      document.addEventListener('visibilitychange',visibility);
    }
    reportRecords = available;
    return load();
  }
  return {show,clear};
}
