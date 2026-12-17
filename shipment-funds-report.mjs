import { ebayShipping, ebayOrderLink } from './shipment-ebay-status.mjs?v=20261214-ebay-status';
import { funds, known } from './shipment-watch-money.mjs?v=20261128-finance';
import { deliveryBusinessWindow, newYorkDay } from './shipment-business-days.mjs?v=20261204-followup';

const cents = value => Math.round(Number(value) * 100);
const trackingOrder = new Intl.Collator('en', {numeric:true});
const byTracking = (a,b) => trackingOrder.compare(a,b) || a.localeCompare(b);
const byAmount = (a,b) => (b.heldCents ?? -1) - (a.heldCents ?? -1)
  || String(a.order_number).localeCompare(String(b.order_number));

// Work on the full filtered list before pagination. A split order has one
// order-level credit, so keep its tracking numbers together and count it once.
export function heldOrderGroups(rows, sort = 'largest') {
  if (sort === 'amount') return [{rows:[...rows].sort(byAmount)}];
  const groups = new Map();
  for (const row of rows) {
    const tracking = row.tracking || '';
    if (!groups.has(tracking)) groups.set(tracking,{tracking,rows:[],cents:0,unknown:0});
    const group = groups.get(tracking);
    group.rows.push(row);
    if (row.heldCents == null) group.unknown++;
    else group.cents += row.heldCents;
  }
  for (const group of groups.values()) group.rows.sort(byAmount);
  return [...groups.values()].sort((a,b) => {
    if (!a.tracking || !b.tracking) return Number(!a.tracking) - Number(!b.tracking);
    if (sort === 'largest') {
      const difference = (b.rows[0].heldCents ?? -1) - (a.rows[0].heldCents ?? -1);
      if (difference) return difference;
    }
    return byTracking(a.tracking,b.tracking);
  });
}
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
    const stale = !Number.isFinite(checked) || checked > now || now - checked > 86400000;
    const followup = record?.followup;
    const ebay = identities.get(key)?.platform === 'ebay' ? ebayShipping(followup, now) : null;
    const issueCheck = Date.parse(followup?.issues_checked_at);
    const issuesFresh = Number.isFinite(issueCheck) && issueCheck <= now && now - issueCheck <= 86400000;
    const exclusions = [...(followup?.exclusions || [])];
    if (Number(record?.refunded) > 0 || Number(record?.cancelled) > 0) exclusions.push('Refund or cancellation recorded');
    const heldCents = held && known(payment.held) && Number(payment.held) >= 0 && record?.currency === 'USD' ? cents(payment.held) : null;
    const dates = linked.map(p => p.delivered_at).filter(value => value && Number.isFinite(Date.parse(value)) && Date.parse(value) <= now);
    const marketplaceDate = followup?.delivery?.at;
    const fallbackDate = marketplaceDate && Number.isFinite(Date.parse(marketplaceDate)) && Date.parse(marketplaceDate) <= now ? marketplaceDate : null;
    const deliveredAt = !open.length && (dates.length === linked.length || fallbackDate)
      ? new Date(Math.max(...dates.map(Date.parse), ...(fallbackDate ? [Date.parse(fallbackDate)] : []))).toISOString() : null;
    const window = deliveredAt ? deliveryBusinessWindow(deliveredAt, now) : null;
    const deliveredHold = !open.length && held && heldCents !== 0;
    const routineHold = deliveredHold && !exclusions.length && issuesFresh && !ebay?.authentication;
    const followupStatus = !deliveredHold ? 'not_applicable' : exclusions.length ? 'excluded_issue'
      : !issuesFresh ? 'verify_issues' : ebay?.authentication ? 'authentication' : !window ? 'verify_delivery' : heldCents === null ? 'verify_amount'
      : window.overdue && (stale || !payment.checked || newYorkDay(payment.checked) <= window.dueDay) ? 'verify_payment'
      : window.overdue ? 'overdue' : 'waiting';
    const stage = !open.length ? 'delivered' : open.some(p => packageStage(p) === 'accepted') ? 'accepted'
      : open.some(p => packageStage(p) === 'unknown') ? 'unknown' : 'awaiting';
    return {
      key, ...identities.get(key), packages: linked.length,
      delivery: open.length ? 'not_confirmed' : 'delivered', stage,
      carriers: [...new Set((open.length ? open : linked).map(p => p.carrier || 'unconfirmed'))].sort().join(' / '),
      tracking: [...new Set(linked.map(p => String(p.tracking_number ?? '').trim().toUpperCase()).filter(Boolean))].sort(byTracking).join(' / '),
      packageIds: open.map(p => p.id),
      trackingChecked: open.map(p => p.last_checked_at).filter(Boolean).sort()[0] || '',
      inTransit: open.some(p => Boolean(p.accepted_at)),
      splitDelivery: open.length > 0 && linked.some(delivered),
      sales: record?.sales_complete && known(record.net_sales) && record.currency === 'USD' ? cents(record.net_sales) : null,
      held, fundStatus: status,
      heldCents, buyer:followup?.buyer || '', deliveredAt,
      deliveryDay:window?.deliveryDay || '', followupDueDay:window?.dueDay || '', businessDays:window?.completed ?? null,
      ebay, routineHold, followupStatus, exclusions, issuesFresh, issuesChecked:followup?.issues_checked_at || '',
      holdMemo:(followup?.hold_memos || []).join('; '),
      checked: payment.checked || '', source: payment.source || 'Unconfirmed',
      stale,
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
  const deliveredHeld = rows.filter(r => r.routineHold);
  const heldKeys = new Set(deliveredHeld.map(r => r.key));
  const selectedGroup = selected => group(selected, new Set(selected.flatMap(r => byOrder.get(r.key).map(p => p.id))).size);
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
    overdueHeld: selectedGroup(rows.filter(r => r.followupStatus === 'overdue')),
    authenticationHeld: selectedGroup(rows.filter(r => r.followupStatus === 'authentication')),
    excludedHeld: selectedGroup(rows.filter(r => r.followupStatus === 'excluded_issue')),
    unverifiedIssues: selectedGroup(rows.filter(r => r.followupStatus === 'verify_issues')),
    followupNeedsVerification: selectedGroup(rows.filter(r => r.followupStatus.startsWith('verify_'))),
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
    ['Marketplace', 'Order', 'Delivery evidence', 'Carrier acceptance confirmed', 'Split delivery', 'Net item value USD', 'Funds status', 'Held USD', 'Payment checked', 'Payment source', 'Payment evidence older than 24h or missing', 'Shipment status', 'Carrier', 'Tracking number', 'Oldest saved tracking check', 'Buyer', 'Last package delivered', 'Delivery date New York', 'Completed business days after delivery', 'Two business days end New York', 'Payment follow-up', 'Exclusion reasons', 'eBay hold explanation', 'Issues checked', 'eBay shipping status', 'eBay status checked', 'eBay tracking at last check', 'Order link'],
    ...rows.map(r => [r.platform, r.order_number, r.delivery === 'delivered' ? 'Delivery confirmed' : 'Delivery not confirmed', r.inTransit, r.splitDelivery, r.sales === null ? '' : r.sales / 100, r.fundStatus, r.heldCents === null ? '' : r.heldCents / 100, r.checked, r.source, r.stale, shipmentLabels[r.stage], r.carriers, r.tracking, r.trackingChecked, r.buyer, r.deliveredAt, r.deliveryDay, r.businessDays, r.followupDueDay, r.followupStatus, (r.exclusions || []).join('; '), r.holdMemo, r.issuesChecked, r.ebay?.label || '', r.ebay?.checked || '', r.ebay?.tracking || '', r.platform === 'ebay' ? ebayOrderLink(r.order_number) : '']),
  ].map(row => row.map(cell).join(',')).join('\r\n');
}
