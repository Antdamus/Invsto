import { funds, known } from './shipment-watch-money.mjs?v=20261128-finance';

const cents = value => Math.round(Number(value) * 100);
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
    return {
      key, ...identities.get(key), packages: linked.length,
      delivery: open.length ? 'undelivered' : 'delivered',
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
  const undelivered = rows.filter(r => r.delivery === 'undelivered');
  const transit = rows.filter(r => r.inTransit);
  const deliveredHeld = rows.filter(r => r.delivery === 'delivered' && r.held);
  const heldKeys = new Set(deliveredHeld.map(r => r.key));
  return {
    generatedAt: new Date(now).toISOString(), rows,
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
    ['Marketplace', 'Order', 'Delivery', 'In transit', 'Split delivery', 'Net item value USD', 'Funds status', 'Held USD', 'Payment checked', 'Payment source', 'Payment evidence older than 24h or missing'],
    ...rows.map(r => [r.platform, r.order_number, r.delivery, r.inTransit, r.splitDelivery, r.sales === null ? '' : r.sales / 100, r.fundStatus, r.heldCents === null ? '' : r.heldCents / 100, r.checked, r.source, r.stale]),
  ].map(row => row.map(cell).join(',')).join('\r\n');
}
