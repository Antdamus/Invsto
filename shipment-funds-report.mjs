import { funds, known } from './shipment-watch-money.mjs?v=20261128-finance';

const cents = value => Math.round(Number(value) * 100);
export const shipmentLabels = {
  accepted: 'Carrier accepted · delivery pending',
  awaiting: 'Awaiting first carrier scan',
  unknown: 'Tracking status unconfirmed',
  delivered: 'Delivery confirmed',
};
const packageStage = p => p.accepted_at ? 'accepted' : ['awaiting', 'overdue'].includes(p.state) ? 'awaiting' : 'unknown';
export function buildShipmentFundsReport(packages, orderRows, records, now = Date.now()) {
  const byOrder = new Map();
  const live = packages.filter(p => !p.stopped_at && p.state !== 'stopped');
  const delivered = p => Boolean(p.delivered_at || p.marketplace_delivered || p.state === 'delivered');
  for (const p of live) for (const key of new Set(p.orders || [])) {
    if (!byOrder.has(key)) byOrder.set(key, []);
    byOrder.get(key).push(p);
  }
  const identities = new Map(orderRows.map(o => [o.platform + ':' + o.order_id, o]));
  const rows = [...byOrder].map(([key, linked]) => {
    const record = records.get(key), payment = record?.payment || {};
    const open = linked.filter(p => !delivered(p));
    const status = funds(record).group;
    const held = ['held', 'mixed'].includes(status);
    const checked = Date.parse(payment.checked);
    const stage = !open.length ? 'delivered' : open.some(p => packageStage(p) === 'accepted') ? 'accepted'
      : open.some(p => packageStage(p) === 'unknown') ? 'unknown' : 'awaiting';
    return {
      key, ...identities.get(key), packages: linked.length,
      delivery: open.length ? 'not_confirmed' : 'delivered', stage,
      carriers: [...new Set((open.length ? open : linked).map(p => p.carrier || 'unconfirmed'))].sort().join(' / '),
      tracking: [...new Set(linked.map(p => p.tracking_number).filter(Boolean))].join(' / '),
      packageIds: open.map(p => p.id),
      trackingChecked: open.map(p => p.last_checked_at).filter(Boolean).sort()[0] || '',
      inTransit: open.some(p => Boolean(p.accepted_at)),
      splitDelivery: open.length > 0 && linked.some(delivered),
      sales: record?.sales_complete && known(record.net_sales) && record.currency === 'USD' ? cents(record.net_sales) : null,
      held, fundStatus: status,
      heldCents: held && known(payment.held) && Number(payment.held) >= 0 && record?.currency === 'USD' ? cents(payment.held) : null,
      checked: payment.checked || '', source: payment.source || 'Unconfirmed',
      stale: !Number.isFinite(checked) || checked > now || now - checked > 86400000,
    };
  });
  function group(selected, packageCount) {
    return {
      orders: selected.length, packages: packageCount,
      itemValue: selected.reduce((sum, r) => sum + (r.sales ?? 0), 0) / 100,
      itemValueKnown: selected.filter(r => r.sales !== null).length,
      heldOrders: selected.filter(r => r.held).length,
      heldAmount: selected.reduce((sum, r) => sum + (r.heldCents ?? 0), 0) / 100,
      heldAmountKnown: selected.filter(r => r.heldCents !== null).length,
      unknownFunds: selected.filter(r => r.fundStatus === 'unknown').length,
      stalePayments: selected.filter(r => r.stale).length,
      staleHeld: selected.filter(r => r.held && r.stale).length,
    };
  }
  const undelivered = rows.filter(r => r.delivery === 'not_confirmed');
  const transit = rows.filter(r => r.inTransit);
  const deliveredHeld = rows.filter(r => r.delivery === 'delivered' && r.held);
  const heldKeys = new Set(deliveredHeld.map(r => r.key));
  const breakdown = ['accepted', 'awaiting', 'unknown'].map(stage => ({stage, label:shipmentLabels[stage],
    ...group(rows.filter(r => r.stage === stage), live.filter(p => !delivered(p) && packageStage(p) === stage).length)}));
  const pendingAcceptance = undelivered.filter(r => !r.inTransit);
  const carrierBreakdown = [...new Set(pendingAcceptance.map(r => r.carriers))].sort().map(carrier => ({carrier,
    ...group(pendingAcceptance.filter(r => r.carriers === carrier), new Set(pendingAcceptance.filter(r => r.carriers === carrier).flatMap(r => r.packageIds)).size)}));
  return {
    generatedAt: new Date(now).toISOString(), rows, breakdown, carrierBreakdown,
    acceptanceUnconfirmed: group(pendingAcceptance, live.filter(p => !delivered(p) && !p.accepted_at).length),
    inTransit: group(transit, live.filter(p => !delivered(p) && p.accepted_at).length),
    undelivered: group(undelivered, live.filter(p => !delivered(p)).length),
    deliveredHeld: group(deliveredHeld, live.filter(p => delivered(p) && p.orders?.some(key => heldKeys.has(key))).length),
    allDelivered: group(rows.filter(r => r.delivery === 'delivered'), live.filter(delivered).length),
    total: group(rows, live.length),
    stoppedPackages: packages.length - live.length,
    splitDeliveryOrders: rows.filter(r => r.splitDelivery).length,
  };
}

export function reportCsv(rows) {
  const cell = value => {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return [
    ['Marketplace', 'Order', 'Delivery evidence', 'Carrier acceptance confirmed', 'Split delivery', 'Net item value USD', 'Funds status', 'Held USD', 'Payment checked', 'Payment source', 'Payment evidence older than 24h or missing', 'Shipment status', 'Carrier', 'Tracking number', 'Oldest saved tracking check'],
    ...rows.map(r => [r.platform, r.order_number, r.delivery === 'delivered' ? 'Delivery confirmed' : 'Delivery not confirmed', r.inTransit, r.splitDelivery, r.sales === null ? '' : r.sales / 100, r.fundStatus, r.heldCents === null ? '' : r.heldCents / 100, r.checked, r.source, r.stale, shipmentLabels[r.stage], r.carriers, r.tracking, r.trackingChecked]),
  ].map(row => row.map(cell).join(',')).join('\r\n');
}
