import { ebayShipping, ebayOrderLink } from './shipment-ebay-status.mjs?v=20261214-ebay-status';
import { funds, known } from './shipment-watch-money.mjs?v=20261128-finance';
import { deliveryWindow, verifiedTime } from './shipment-delivery-window.mjs?v=20261218-48h';
import { accountGroupLabels, holdExclusions } from './shipment-funds-account.mjs?v=20261223-stages';
import { accepted, delivered } from './shipment-funds-scan-queue.mjs?v=20261223-queue';

const cents = value => Math.round(Number(value) * 100);
const trackingOrder = new Intl.Collator('en', {numeric:true});
const byTracking = (a,b) => trackingOrder.compare(a,b) || a.localeCompare(b);
const byAmount = (a,b) => (b.heldCents ?? -1) - (a.heldCents ?? -1)
  || String(a.order_number).localeCompare(String(b.order_number));

// Waiting rows already have one verified hold and one final package cutoff per order.
// Sum in cents and draw a single step for all orders reaching 48 hours together.
function waitingTimeline(waiting) {
  const points = [];
  let cents = 0, orders = 0;
  for (const row of [...waiting].sort((a,b) => a.followupDueAt.localeCompare(b.followupDueAt))) {
    const at = Date.parse(row.followupDueAt);
    cents += row.heldCents;
    orders++;
    if (points.at(-1)?.at === at) points.pop();
    points.push({at, cents, orders});
  }
  return points;
}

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
  awaiting: accountGroupLabels.awaiting,
  unknown: accountGroupLabels.unknown,
  delivered: 'Delivery confirmed',
};
const easternDay = new Intl.DateTimeFormat('en-CA', {timeZone:'America/New_York'});
const scanDeadlines = {late:'Overdue', today:'Due today', later:'Due later', undated:'Deadline unavailable'};
const trackingChecks = {
  needs_carrier:'Confirm carrier', review:'Check label', unverified:'Not checked yet',
  unavailable:'Tracking unavailable or stale', exception:'Carrier exception', other:'Check tracking details'
};
function scanCategory(stage, packages, now) {
  if (stage === 'unknown') {
    const states = new Set(packages.map(p => p.state));
    const state = packages[0].state;
    return states.size === 1 && Object.hasOwn(trackingChecks, state) ? state : 'other';
  }
  if (stage !== 'awaiting') return null;
  // Shipment Watch assigns one deadline per package, even on shared labels.
  const due = Math.min(...packages.map(p => Date.parse(p.due_at)).filter(Number.isFinite));
  if (due <= now || packages.some(p => p.state === 'overdue')) return 'late';
  if (!Number.isFinite(due)) return 'undated';
  return easternDay.format(due) === easternDay.format(now) ? 'today' : 'later';
}
const netCents = record => record?.sales_complete && known(record.net_sales) && record.currency === 'USD' ? cents(record.net_sales) : null;
export function buildShipmentFundsReport(packages, orderRows, records, now = Date.now()) {
  const byOrder = new Map();
  const live = packages.filter(p => !p.stopped_at && p.state !== 'stopped');
  const packageStage = p => accepted(p,now) ? 'accepted' : ['awaiting', 'overdue'].includes(p.state) ? 'awaiting' : 'unknown';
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
    const exclusions = holdExclusions(followup, record?.holdRestriction);
    if (Number(record?.refunded) > 0 || Number(record?.cancelled) > 0) exclusions.push('Refund or cancellation recorded');
    const heldCents = held && known(payment.held) && Number(payment.held) >= 0 && record?.currency === 'USD' ? cents(payment.held) : null;
    const dates = linked.map(p => p.delivered_at).filter(value => verifiedTime(value, now));
    const marketplaceDate = followup?.delivery?.at;
    const fallbackDate = verifiedTime(marketplaceDate, now) ? marketplaceDate : null;
    const deliveredAt = !open.length && (dates.length === linked.length || fallbackDate)
      ? new Date(Math.max(...dates.map(Date.parse), ...(fallbackDate ? [Date.parse(fallbackDate)] : []))).toISOString() : null;
    const window = deliveryWindow(deliveredAt, now);
    const deliveredHold = !open.length && held && heldCents !== 0;
    const followupStatus = !deliveredHold ? 'not_applicable' : exclusions.length ? 'excluded_issue'
      : !issuesFresh ? 'verify_issues' : ebay?.authentication ? 'authentication' : !window ? 'verify_delivery' : heldCents === null ? 'verify_amount'
      : stale || !verifiedTime(payment.checked, now) || (window.overdue && checked < Date.parse(window.dueAt)) ? 'verify_payment'
      : window.overdue ? 'overdue' : 'waiting';
    const followupGroup = followupStatus.startsWith('verify_') ? 'verification' : followupStatus;
    const stage = !open.length ? 'delivered' : open.some(p => packageStage(p) === 'accepted') ? 'accepted'
      : open.some(p => packageStage(p) === 'unknown') ? 'unknown' : 'awaiting';
    // Link the order to the package that needs attention, never a delivered sibling.
    const reviewPackages = stage === 'awaiting' || stage === 'unknown'
      ? open.filter(p => packageStage(p) === stage) : [];
    return {
      key, ...identities.get(key), packages: linked.length,
      reviewPackages, scanCategory:scanCategory(stage, reviewPackages, now),
      delivery: open.length ? 'not_confirmed' : 'delivered', stage,
      carriers: [...new Set((open.length ? open : linked).map(p => p.carrier || 'unconfirmed'))].sort().join(' / '),
      tracking: [...new Set(linked.map(p => String(p.tracking_number ?? '').trim().toUpperCase()).filter(Boolean))].sort(byTracking).join(' / '),
      packageIds: open.map(p => p.id),
      trackingChecked: open.map(p => p.last_checked_at).filter(Boolean).sort()[0] || '',
      inTransit: stage === 'accepted',
      scanTracking: open.filter(p => accepted(p,now)).map(p => p.tracking_number).filter(Boolean).join(' / '),
      queueState: identities.get(key)?.queueState || (stage === 'accepted' ? 'unknown' : null),
      splitDelivery: open.length > 0 && linked.some(delivered),
      sales: netCents(record),
      held, fundStatus: status,
      heldCents, buyer:followup?.buyer || identities.get(key)?.buyer || '', deliveredAt,
      deliveryDay:window?.deliveryDay || '', followupDueAt:window?.dueAt || '', elapsedHours:window?.elapsedHours ?? null,
      ebay, followupGroup, followupStatus, exclusions, issuesFresh, issuesChecked:followup?.issues_checked_at || '',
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
  const queueGroup = state => {
    const selected = transit.filter(r => r.queueState === state);
    const ids = new Set(selected.flatMap(r => byOrder.get(r.key).filter(p => !delivered(p) && accepted(p,now)).map(p => p.id)));
    return {...group(selected, ids.size), rows:selected};
  };
  // Delivered labels are a separate operational check, never an extra sale
  // or a new source of evidence for 48-hour funds release.
  const deliveredOpen = [...identities].filter(([,o]) => o.deliveredLabels && o.queueState === 'open')
    .map(([key,o]) => ({...o,key,scanTracking:o.deliveredLabels,sales:netCents(records.get(key))}));
  const waiting = rows.filter(r => r.followupGroup === 'waiting');
  const selectedGroup = selected => group(selected, new Set(selected.flatMap(r => byOrder.get(r.key).map(p => p.id))).size);
  const breakdown = ['accepted', 'awaiting', 'unknown'].map(stage => {
    const selected = rows.filter(r => r.stage === stage);
    const count = live.filter(p => !delivered(p) && packageStage(p) === stage).length;
    const labels = stage === 'awaiting' ? scanDeadlines : stage === 'unknown' ? trackingChecks : {};
    const reviews = Object.entries(labels).map(([key,label]) => {
      const items = selected.filter(r => r.scanCategory === key);
      return {key,label,rows:items,...group(items,new Set(items.flatMap(r => r.reviewPackages.map(p => p.id))).size)};
    }).filter(g => g.orders || ['late','today'].includes(g.key));
    return {stage,label:shipmentLabels[stage],...group(selected,count),reviews};
  });
  const pendingAcceptance = undelivered.filter(r => !r.inTransit);
  const carrierBreakdown = [...new Set(pendingAcceptance.map(r => r.carriers))].sort().map(carrier => ({carrier,
    ...group(pendingAcceptance.filter(r => r.carriers === carrier), new Set(pendingAcceptance.filter(r => r.carriers === carrier).flatMap(r => r.packageIds)).size)}));
  return {
    generatedAt: new Date(now).toISOString(), rows, breakdown, carrierBreakdown,
    acceptanceUnconfirmed: group(pendingAcceptance, live.filter(p => !delivered(p) && !accepted(p,now)).length),
    inTransit: group(transit, live.filter(p => !delivered(p) && accepted(p,now)).length),
    scanQueue: {open:queueGroup('open'), closed:queueGroup('closed'), unknown:queueGroup('unknown'),
      deliveredOpen:{...group(deliveredOpen), rows:deliveredOpen}},
    undelivered: group(undelivered, live.filter(p => !delivered(p)).length),
    waitingHeld: {...selectedGroup(waiting), timeline: waitingTimeline(waiting)},
    overdueHeld: selectedGroup(rows.filter(r => r.followupGroup === 'overdue')),
    authenticationHeld: selectedGroup(rows.filter(r => r.followupStatus === 'authentication')),
    excludedHeld: selectedGroup(rows.filter(r => r.followupStatus === 'excluded_issue')),
    unverifiedIssues: selectedGroup(rows.filter(r => r.followupStatus === 'verify_issues')),
    followupNeedsVerification: selectedGroup(rows.filter(r => r.followupGroup === 'verification')),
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
    ['Marketplace', 'Order', 'Delivery evidence', 'Carrier acceptance confirmed', 'Split delivery', 'Net item value USD', 'Funds status', 'Held USD', 'Payment checked', 'Payment source', 'Payment evidence older than 24h or missing', 'Shipment status', 'Carrier', 'Tracking number', 'Oldest saved tracking check', 'Buyer', 'Last package delivered', 'Delivery date New York', 'Hours since delivery', '48 hours after delivery UTC', 'Payment follow-up', 'Exclusion reasons', 'eBay hold explanation', 'Issues checked', 'eBay shipping status', 'eBay status checked', 'eBay tracking at last check', 'Order link', 'Pending Orders status', 'Shared label match'],
    ...rows.map(r => [r.platform, r.order_number, r.delivery === 'delivered' ? 'Delivery confirmed' : 'Delivery not confirmed', r.inTransit, r.splitDelivery, r.sales === null ? '' : r.sales / 100, r.fundStatus, r.heldCents === null ? '' : r.heldCents / 100, r.checked, r.source, r.stale, shipmentLabels[r.stage], r.carriers, r.tracking, r.trackingChecked, r.buyer, r.deliveredAt, r.deliveryDay, r.elapsedHours, r.followupDueAt, r.followupStatus, (r.exclusions || []).join('; '), r.holdMemo, r.issuesChecked, r.ebay?.label || '', r.ebay?.checked || '', r.ebay?.tracking || '', r.platform === 'ebay' ? ebayOrderLink(r.order_number) : '', r.queueState || '', r.sharedLabel ? 'Verify contents' : '']),
  ].map(row => row.map(cell).join(',')).join('\r\n');
}
