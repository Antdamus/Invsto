// Reconcile two read-only snapshots. The carrier index supplies scan evidence.
// Queue membership is independent of both the marketplace and payment status.
const keyOf = o => o.platform + ':' + o.order_id;
export const delivered = p => Boolean(p.delivered_at || p.marketplace_delivered || p.state === 'delivered');
export const accepted = (p, now) => Boolean(p.accepted_at && Date.parse(p.accepted_at) <= now);

export function shipmentOrders(index, market, checks, now = Date.now()) {
  const selected = o => market === 'all' || o.platform === market;
  const identities = new Map(index.orders.filter(selected).map(o => [keyOf(o), {...o}]));
  const packages = index.packages.map(p => ({...p, orders:(p.orders || []).filter(key => identities.has(key))}))
    .filter(p => p.orders.length);
  const live = packages.filter(p => !p.stopped_at && p.state !== 'stopped');
  const scanned = new Map(live.filter(p => accepted(p, now)).map(p => [p.id,p]));
  const verified = new Map();
  const available = Array.isArray(checks);
  for (const row of available ? checks : []) {
    const pkg = scanned.get(row.package_id);
    if (!pkg || !selected(row) || !row.order_id || !row.order_number || typeof row.is_open !== 'boolean') continue;
    const key = keyOf(row);
    let order = identities.get(key);
    if (order && order.order_number !== row.order_number) continue;
    if (!pkg.orders.includes(key)) {
      if (!row.shared_label || !row.is_open) continue;
      // A shared label can flag missing closeouts. It cannot establish delivery
      // for the unclosed order or make it eligible for the 48-hour release list.
      if (!order) {
        order = {platform:row.platform, order_id:row.order_id, order_number:row.order_number};
        identities.set(key,order);
      }
      if (!delivered(pkg)) pkg.orders.push(key);
    }
    order.buyer = row.buyer || '';
    order.sharedLabel ||= row.shared_label === true;
    if (!verified.has(key)) verified.set(key,new Map());
    const results = verified.get(key);
    results.set(pkg.id, row.is_open || results.get(pkg.id) === true);
  }
  const linked = new Map();
  for (const p of live) for (const key of p.orders) {
    if (!linked.has(key)) linked.set(key,new Set());
    if (scanned.has(p.id) && !delivered(p)) linked.get(key).add(p.id);
  }
  const orders = [];
  for (const [key,order] of identities) {
    const transit = linked.get(key), status = verified.get(key);
    if (!transit && !status) continue;
    if (transit?.size || status) {
      const open = status && [...status.values()].some(Boolean);
      // Require affirmative evidence before calling an order closed.
      const closed = transit?.size && [...transit].every(id => status?.get(id) === false);
      order.queueState = open ? 'open' : closed ? 'closed' : 'unknown';
      if (open && !transit?.size) {
        const labels = [...status.keys()].map(id => scanned.get(id)).filter(delivered);
        if (labels.length) order.deliveredLabels = labels.map(p => p.tracking_number).filter(Boolean).join(' / ') || 'Tracking unavailable';
      }
    }
    orders.push(order);
  }
  // Open orders have no tracker yet. Keep them out of package counts and the
  // release clock, and never repeat an order found via an accepted shared label.
  const present = new Set(orders.map(keyOf));
  for (const o of available && Array.isArray(index.packing) ? index.packing : []) {
    const key = keyOf(o);
    if (!selected(o) || !o.order_id || !o.order_number || present.has(key)) continue;
    present.add(key);
    orders.push({...o, openPacking:true, queueState:'open', revision:['packing',o.revision,o.tracking,o.review]});
  }
  return {orders,packages,queueUnavailable:!available,packingAvailable:available && Array.isArray(index.packing)};
}

export function orderWorkspaceLink(order, open) {
  const id = encodeURIComponent(order.order_number);
  if (order.platform === 'ebay') return open ? 'pending-orders.html?orderId=' + id
    : 'ebay-order-history.html?focusOrder=' + id + '&allDates=1';
  if (!['tiktok','whatnot'].includes(order.platform)) return '';
  return 'pending-' + order.platform + '-orders.html?' + (open ? '' : 'view=history&') + 'search=' + id;
}
