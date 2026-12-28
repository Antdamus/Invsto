import { orderEstimates } from './shipment-funds-forecast.mjs?v=20261228-carrier-forecast';
import { ebayShipping, ebayOrderLink } from './shipment-ebay-status.mjs?v=20261214-ebay-status';
import { funds, known } from './shipment-watch-money.mjs?v=20261128-finance';
import { deliveryWindow, verifiedTime } from './shipment-delivery-window.mjs?v=20261218-48h';
import { accountGroupLabels, holdExclusions } from './shipment-funds-account.mjs?v=20261224-pickup';
import { updateHeading, updateLabels, updateReason } from './shipment-tracking-status.mjs?v=20261224-pickup';
import { accepted, delivered } from './shipment-funds-scan-queue.mjs?v=20261224-shared-labels';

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
const ebayDay = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Los_Angeles'});
const scanDeadlines = {late:'Overdue', today:'Due today', later:'Due later', undated:'Deadline unavailable'};
const trackingChecks = {
  pending_late:'Deadline passed · check handoff', pending_today:'Due today · check handoff',
  ...updateLabels, pending_undated:'No scan confirmed · deadline unknown', pending_later:'Due later · no scan confirmed'
};
function deadlineGroup(packages, now, day = easternDay) {
  // Shipment Watch assigns one deadline per package, even on shared labels.
  const due = Math.min(...packages.map(p => Date.parse(p.due_at)).filter(Number.isFinite));
  if (due <= now || packages.some(p => p.state === 'overdue')) return 'late';
  if (!Number.isFinite(due)) return 'undated';
  return day.format(due) === day.format(now) ? 'today' : 'later';
}
const netCents = record => record?.sales_complete && known(record.net_sales) && record.currency === 'USD' ? cents(record.net_sales) : null;
// Unlike Shipment Watch's next-weekday alert, this card uses elapsed hours.
// Only a full history check after the cutoff can confirm the absence of scans.
const DAY = 24 * 3600000;
function movementStatus(p, now) {
  if (!verifiedTime(p.accepted_at,now)) return 'verify';
  const first = Date.parse(p.accepted_at);
  if (now - first < DAY) return null;
  const last = Date.parse(p.last_movement_at);
  if (!verifiedTime(p.last_movement_at,now) || last < first) return 'verify';
  if (now - last < DAY) return null;
  const checked = Date.parse(p.movement_checked_at);
  if (p.check_failed || p.last_error || ['review','unavailable','unverified','needs_carrier'].includes(p.state)
      || !verifiedTime(p.movement_checked_at,now) || now - checked > DAY / 2 || checked < last + DAY) return 'verify';
  return last === first ? 'pickup' : 'later';
}
function saleEvidence(record,now) {
  const payment = record?.payment || {};
  const fundStatus = funds(record).group;
  const held = ['held','mixed'].includes(fundStatus);
  const heldCents = held && known(payment.held) && Number(payment.held) >= 0 && record?.currency === 'USD' ? cents(payment.held) : null;
  const checked = Date.parse(payment.checked);
  const stale = !Number.isFinite(checked) || checked > now || now - checked > 86400000;
  return {sales:netCents(record),held,fundStatus,heldCents,checked:payment.checked || '',source:payment.source || 'Unconfirmed',stale};
}
// An order can have several active labels or no label at all. Decide once at
// order scope before building any pickup, delivery or Pending Orders subtotals.
function issueEvidence(order,record,now) {
  const followup = record?.followup;
  const checked = Date.parse(followup?.issues_checked_at);
  const issuesFresh = Number.isFinite(checked) && checked <= now && now - checked <= 86400000;
  const exclusions = holdExclusions(followup, record?.holdRestriction);
  if (Number(record?.refunded)>0 || Number(record?.cancelled)>0) exclusions.push('Refund or cancellation recorded');
  const reviewState = exclusions.length ? 'issue' : order?.platform && !issuesFresh ? 'unverified' : '';
  return {exclusions, issuesFresh, reviewState, issuesChecked:followup?.issues_checked_at || '',
    issues:followup?.issues || [], holdMemo:(followup?.hold_memos || []).join('; ')};
}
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
    const sale = saleEvidence(record,now);
    const {held,heldCents,stale} = sale;
    const checked = Date.parse(payment.checked);
    const followup = record?.followup;
    const ebay = identities.get(key)?.platform === 'ebay' ? ebayShipping(followup, now) : null;
    const evidence = issueEvidence(identities.get(key),record,now);
    const {issuesFresh,exclusions} = evidence;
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
    // A split order counts once. Give a concrete problem priority over a normal wait.
    const reasons = stage === 'unknown' ? reviewPackages.map(p => updateReason(p,now)) : [];
    const trackingReason = Object.keys(updateLabels).find(key => reasons.includes(key));
    const scanCategory = stage === 'awaiting' ? deadlineGroup(reviewPackages,now)
      : trackingReason === 'pending' ? 'pending_' + deadlineGroup(reviewPackages,now) : trackingReason || null;
    const scanned = open.filter(p => accepted(p,now));
    const movementChecks = scanned.map(p => ({status:movementStatus(p,now),tracking:p.tracking_number,
      last:p.last_movement_at,checked:p.movement_checked_at})).filter(check => check.status);
    // A split order contributes its full value once, even across multiple delayed labels.
    const movement = ['pickup','later','verify'].find(status => movementChecks.some(c => c.status === status));
    return {
      key, ...identities.get(key), packages: linked.length,
      reviewPackages, scanCategory, trackingReason,
      delivery: open.length ? 'not_confirmed' : 'delivered', stage,
      carriers: [...new Set((open.length ? open : linked).map(p => p.carrier || 'unconfirmed'))].sort().join(' / '),
      tracking: [...new Set(linked.map(p => String(p.tracking_number ?? '').trim().toUpperCase()).filter(Boolean))].sort(byTracking).join(' / '),
      packageIds: open.map(p => p.id),
      trackingChecked: open.map(p => p.last_checked_at).filter(Boolean).sort()[0] || '',
      inTransit: stage === 'accepted',
      scanTracking: scanned.map(p => p.tracking_number).filter(Boolean).join(' / '),
      movement, movementChecks,
      estimates:stage === 'accepted' ? orderEstimates(open,identities.get(key),now) : null,
      queueState: identities.get(key)?.queueState || (stage === 'accepted' ? 'unknown' : null),
      splitDelivery: open.length > 0 && linked.some(delivered),
      ...sale, buyer:followup?.buyer || identities.get(key)?.buyer || '', deliveredAt,
      deliveryDay:window?.deliveryDay || '', followupDueAt:window?.dueAt || '', elapsedHours:window?.elapsedHours ?? null,
      ebay, followupGroup, followupStatus, ...evidence,
      // Released historical deliveries do not need a new shipping decision.
      reviewState: open.length || identities.get(key)?.deliveredLabels ? evidence.reviewState : '',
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
  const undelivered = rows.filter(r => r.delivery === 'not_confirmed' && !r.reviewState);
  const regularKeys = new Set(undelivered.map(r=>r.key));
  const regularPackages = live.filter(p=>!delivered(p) && p.orders?.some(key=>regularKeys.has(key)));
  // Open lines without a watched package are operational work only. A saved
  // label may have already shipped, especially when the queue is overdue.
  const packing = [...identities.values()].filter(o => o.openPacking && !byOrder.has(o.platform+':'+o.order_id)).map(o => {
    const key = o.platform+':'+o.order_id, record = records.get(key);
    const scanCategory = deadlineGroup([o],now,o.platform === 'ebay' ? ebayDay : easternDay);
    const tracking = o.tracking?.trim() || '';
    const evidence = issueEvidence(o,record,now);
    const review = o.review || (tracking && scanCategory === 'late' ? 'Deadline passed · check existing shipment' : '');
    const stage = review ? 'handoff_review' : tracking ? 'pending_label' : 'pending_no_label';
    return {...o, key, tracking, stage, ...saleEvidence(record,now), ...evidence, review, scanCategory,
      delivery:'packing', followupStatus:'not_applicable'};
  });
  const packingGroups = ['pending_no_label','pending_label','handoff_review'].map(stage => {
    const items = packing.filter(r => !r.reviewState && r.stage === stage);
    const reviews = Object.entries(scanDeadlines).map(([key,label]) => {
      const selected = items.filter(r => r.scanCategory === key);
      return {key:stage+'_'+key,label,rows:selected,...group(selected,0)};
    }).filter(g => g.orders);
    return {stage,label:accountGroupLabels[stage],rows:items,reviews,...group(items,0)};
  });
  const transit = undelivered.filter(r => r.inTransit);
  // Only the labels with a confirmed post-acceptance delay belong in the
  // tracking key. Keep split orders together so their value is counted once.
  function stalledTrackingGroups(later) {
    const groups = new Map();
    for (const row of later) {
      const numbers = row.movementChecks.filter(c => c.status === 'later')
        .map(c => String(c.tracking ?? '').trim().toUpperCase()).filter(Boolean);
      const tracking = [...new Set(numbers)].sort(byTracking).join(' / ');
      // An unknown tracking number cannot link two unrelated orders.
      const key = tracking || Symbol();
      if (!groups.has(key)) groups.set(key,{tracking,rows:[]});
      groups.get(key).rows.push(row);
    }
    const byValue = (a,b) => (b.sales ?? -Infinity) - (a.sales ?? -Infinity);
    return [...groups.values()].map(({tracking,rows}) => {
      rows.sort((a,b) => byValue(a,b) || a.key.localeCompare(b.key));
      return {tracking,rows,...group(rows)};
    }).sort((a,b) => byValue(a.rows[0],b.rows[0]) || byTracking(a.tracking,b.tracking)
      || a.rows[0].key.localeCompare(b.rows[0].key));
  }
  function movementTotals(selected) {
    const pickup = selected.filter(r => r.movement === 'pickup');
    const later = selected.filter(r => r.movement === 'later');
    return {total:group([...pickup,...later]),pickup:group(pickup),
      later:{...group(later),trackingGroups:stalledTrackingGroups(later)},
      recent:group(selected.filter(r => !r.movement)),
      outsideStalled:group(selected.filter(r => !r.movement || r.movement === 'verify')),
      verify:group(selected.filter(r => r.movement === 'verify'))};
  }
  const queueGroup = state => {
    const selected = transit.filter(r => r.queueState === state);
    const ids = new Set(selected.flatMap(r => byOrder.get(r.key).filter(p => !delivered(p) && accepted(p,now)).map(p => p.id)));
    return {...group(selected, ids.size), rows:selected, movement:movementTotals(selected)};
  };
  // Delivered labels are a separate operational check, never an extra sale
  // or a new source of evidence for 48-hour funds release.
  const deliveredLabels = [...identities].filter(([,o]) => o.deliveredLabels && o.queueState === 'open')
    .map(([key,o]) => ({...o,key,stage:'delivered_open',scanTracking:o.deliveredLabels,tracking:o.deliveredLabels,
      ...saleEvidence(records.get(key),now),...issueEvidence(o,records.get(key),now)}));
  const deliveredOpen = deliveredLabels.filter(r => !r.reviewState);
  // A delivered shared label may have no watch row of its own. Prefer the
  // actual outstanding shipment if we also have one for the same order.
  const setAside = new Map([...deliveredLabels,...packing,...rows.filter(r=>r.delivery==='not_confirmed')]
    .filter(r=>r.reviewState).map(r=>[r.key,r]));
  for (const r of setAside.values()) {
    const due = r.issues.filter(i=>i.action_required).map(i=>Date.parse(i.due_at)).filter(Number.isFinite);
    if (due.length) r.actionDue=Math.min(...due);
  }
  const shippingReview = [
    ['handoff','Shipping handoff',r=>r.openPacking || ['awaiting','unknown'].includes(r.stage)],
    ['transit','Carrier accepted',r=>r.inTransit],
    ['delivered','Delivered label still open',r=>r.stage==='delivered_open'],
    ['unverified','Issue checks unavailable',()=>true]
  ].map(([key,label,match])=>{
    const items=[...setAside.values()].filter(r=>r.reviewState===(key==='unverified'?'unverified':'issue') && match(r));
    return {key,label,rows:items,...group(items)};
  }).filter(g=>g.orders);
  const waiting = rows.filter(r => r.followupGroup === 'waiting');
  const selectedGroup = selected => group(selected, new Set(selected.flatMap(r => byOrder.get(r.key).map(p => p.id))).size);
  const breakdown = ['accepted', 'awaiting', 'unknown'].map(stage => {
    const selected = undelivered.filter(r => r.stage === stage);
    const count = regularPackages.filter(p => packageStage(p) === stage).length;
    const labels = stage === 'awaiting' ? scanDeadlines : stage === 'unknown' ? trackingChecks : {};
    const reviews = Object.entries(labels).map(([key,label]) => {
      const items = selected.filter(r => r.scanCategory === key);
      return {key,label,rows:items,...group(items,new Set(items.flatMap(r => r.reviewPackages.map(p => p.id))).size)};
    }).filter(g => g.orders || ['late','today'].includes(g.key));
    const label = stage === 'unknown' ? updateHeading(selected.map(r => r.trackingReason)) : shipmentLabels[stage];
    return {stage,label,...group(selected,count),reviews};
  });
  const pendingAcceptance = undelivered.filter(r => !r.inTransit);
  // Packing and tracked rows are disjoint. Add their order values in cents,
  // keeping the separate "Check before shipping" list outside the four cards.
  const handoff = group([...packing.filter(r => !r.reviewState && r.stage !== 'handoff_review'), ...pendingAcceptance]);
  const carrierBreakdown = [...new Set(pendingAcceptance.map(r => r.carriers))].sort().map(carrier => ({carrier,
    ...group(pendingAcceptance.filter(r => r.carriers === carrier), new Set(pendingAcceptance.filter(r => r.carriers === carrier).flatMap(r => r.packageIds)).size)}));
  const regularRows = rows.filter(r=>!r.reviewState && !r.exclusions.length);
  const deliveredRows = regularRows.filter(r=>r.delivery==='delivered');
  return {
    generatedAt: new Date(now).toISOString(), rows, breakdown, carrierBreakdown, packing, packingGroups, handoff,
    shippingReview, deliveredLabels,
    acceptanceUnconfirmed: group(pendingAcceptance, regularPackages.filter(p => !accepted(p,now)).length),
    inTransit: {...group(transit, regularPackages.filter(p => accepted(p,now)).length), movement:movementTotals(transit),rows:transit},
    scanQueue: {open:queueGroup('open'), closed:queueGroup('closed'), unknown:queueGroup('unknown'),
      deliveredOpen:{...group(deliveredOpen), rows:deliveredOpen}},
    undelivered: group(undelivered, regularPackages.length),
    waitingHeld: {...selectedGroup(waiting), timeline: waitingTimeline(waiting)},
    overdueHeld: selectedGroup(rows.filter(r => r.followupGroup === 'overdue')),
    authenticationHeld: selectedGroup(rows.filter(r => r.followupStatus === 'authentication')),
    excludedHeld: selectedGroup(rows.filter(r => r.followupStatus === 'excluded_issue')),
    unverifiedIssues: selectedGroup(rows.filter(r => r.followupStatus === 'verify_issues')),
    followupNeedsVerification: selectedGroup(rows.filter(r => r.followupGroup === 'verification')),
    allDelivered: selectedGroup(deliveredRows),
    total: selectedGroup(regularRows),
    stoppedPackages: packages.length - live.length,
    splitDeliveryOrders: regularRows.filter(r => r.splitDelivery).length,
  };
}

export function reportCsv(rows) {
  const cell = value => {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return [
    ['Marketplace', 'Order', 'Delivery evidence', 'Carrier acceptance confirmed', 'Split delivery', 'Net item value USD', 'Funds status', 'Held USD', 'Payment checked', 'Payment source', 'Payment evidence older than 24h or missing', 'Shipment status', 'Carrier', 'Tracking number', 'Oldest saved tracking check', 'Buyer', 'Last package delivered', 'Delivery date New York', 'Hours since delivery', '48 hours after delivery UTC', 'Payment follow-up', 'Exclusion reasons', 'eBay hold explanation', 'Issues checked', 'eBay shipping status', 'eBay status checked', 'eBay tracking at last check', 'Order link', 'Pending Orders status', 'Shared label match', 'Shipping handoff review', 'Shipping queue', 'Open cases'],
    ...rows.map(r => [r.platform, r.order_number, r.openPacking ? 'Open in Pending Orders' : r.stage === 'delivered_open' ? 'Delivered label / order open' : r.delivery === 'delivered' ? 'Delivery confirmed' : 'Delivery not confirmed', r.inTransit, r.splitDelivery, r.sales === null ? '' : r.sales / 100, r.fundStatus, r.heldCents === null ? '' : r.heldCents / 100, r.checked, r.source, r.stale, updateLabels[r.trackingReason] || shipmentLabels[r.stage] || accountGroupLabels[r.stage], r.carriers, r.tracking, r.trackingChecked, r.buyer, r.deliveredAt, r.deliveryDay, r.elapsedHours, r.followupDueAt, r.followupStatus, (r.exclusions || []).join('; '), r.holdMemo, r.issuesChecked, r.ebay?.label || '', r.ebay?.checked || '', r.ebay?.tracking || '', r.platform === 'ebay' ? ebayOrderLink(r.order_number) : '', r.queueState || '', r.sharedLabel ? 'Verify contents' : '', [r.review, r.labelOnly && 'Saved label only', r.packingNote].filter(Boolean).join(' / '),
      r.reviewState==='issue' ? 'Set aside · order issue' : r.reviewState==='unverified' ? 'Set aside · checks unavailable'
        : r.stage==='handoff_review' ? 'Check before shipping' : r.stage==='delivered_open' ? 'Delivered label still open'
        : r.delivery==='delivered' ? '' : r.inTransit ? 'Carrier accepted' : 'Shipping handoff',
      (r.issues || []).map(i=>[i.kind,i.reference,i.status].filter(Boolean).join(' ')).join(' | ')]),
  ].map(row => row.map(cell).join(',')).join('\r\n');
}
