import { ebayShipping } from './shipment-ebay-status.mjs?v=20261214-ebay-status';
import { updateHeading, updateLabels } from './shipment-tracking-status.mjs?v=20261224-pickup';
export const accountGroupLabels = {
 pending_no_label:'No tracking number',
 pending_label:'Tracking saved · packing open',
 awaiting:'Awaiting first carrier scan',
 unknown:updateLabels.pending,
 handoff_review:'Check before shipping',
 accepted_open:'Carrier scanned · still open in Pending Orders',
 accepted_closed:'Carrier scanned · not open in Pending Orders',
 accepted_unknown:'Carrier scanned · queue status unverified',
 delivered_open:'Delivered label · still open',
 waiting:'Delivered · under 2 days',
 overdue:'2 days after delivery · still on hold',
 verification:'Delivered · needs verification',
 authentication:'Awaiting eBay authentication',
 outside:'Closed or unmatched shipment · needs tracking review',
};
const fresh=(value,now,maxAge=86400000)=>Number.isFinite(Date.parse(value))&&Date.parse(value)<=now&&now-Date.parse(value)<=maxAge;
// A sale can still appear on the held list alongside a separate reserve.
// Only use explicit order links. A buyer or package can span unrelated orders.
function restrictedOrders(entries) {
 const reasons=new Map();
 for(const entry of entries){
  if(!entry.oid)continue;
  if(entry.kind!=='sale'&&entry.cents>0)reasons.set(entry.oid,'Separate '+entry.kind+' reserve');
  if(entry.order_status==='cancelled')reasons.set(entry.oid,'Cancellation');
 }
 return reasons;
}
export function holdExclusions(followup, restriction) {
 const reasons=new Set(followup?.exclusions||[]);
 // shipment_funds_followup only returns active issues in this array.
 if(followup?.issues?.length)reasons.add('Active return, dispute or buyer claim');
 if(restriction)reasons.add(restriction);
 return [...reasons];
}
export function buildAccountFunds(account, shipmentRows, followups, now=Date.now()) {
 if(!account?.verified_at||!Array.isArray(account.entries))return {available:false};
 const identities=new Set();
 for(const r of account.entries){
  const key=(r.kind==='sale'?'sale:':'reserve:')+r.ref;
  if(!Number.isSafeInteger(r.cents)||r.cents<0||!r.ref||identities.has(key))return {available:false,error:'The saved ledger did not reconcile.'};
  identities.add(key);
 }
 if(account.entries.reduce((n,r)=>n+r.cents,0)!==account.ledger_cents)return {available:false,error:'The saved ledger did not reconcile.'};
 const tracked=new Map(shipmentRows.filter(r=>r.platform==='ebay').map(r=>[r.order_number,r]));
 const restrictions=restrictedOrders(account.entries);
 const rows=account.entries.map(entry=>{
  const followup=followups.get('ebay:'+entry.order_id), shipment=tracked.get(entry.oid);
  const exclusions=holdExclusions(followup,restrictions.get(entry.oid));
  for(const reason of shipment?.exclusions||[])if(!exclusions.includes(reason))exclusions.push(reason);
  const conflict=entry.release_observed&&Date.parse(entry.finance_checked)>Date.parse(account.verified_at);
  const reason=entry.kind!=='sale'?'Separate '+(entry.kind==='other'?'unclassified':entry.kind)+' reserve'
   :exclusions.length?exclusions.join('; ')
   :!entry.order_id?'Order not matched'
   :!fresh(followup?.issues_checked_at,now)?'Return/dispute checks need verification'
   :conflict?'Newer payment evidence reports release':'';
  const bucket=entry.kind!=='sale'?'reserve':exclusions.length?'excluded':reason?'unverified':'routine';
  const pendingOpen=shipment?.queueState==='open' || (shipment?.queueState!=='closed' && ['pending','partially_fulfilled'].includes(entry.order_status));
  const pendingStage=pendingOpen?(entry.saved_tracking?.trim()?'pending_label':'pending_no_label'):'outside';
  const ebay=shipment?.ebay || ebayShipping(followup,now);
  const deliveredStage=['waiting','overdue'].includes(shipment?.followupGroup)?shipment.followupGroup:'verification';
  const stage=ebay.authentication?'authentication':shipment?.stage==='delivered'?deliveredStage
   :shipment?.stage==='accepted'?'accepted_'+(shipment.queueState || 'unknown'):shipment?.stage||pendingStage;
  return {...entry,ebay,bucket,reason,stage,pendingOpen,trackingReason:shipment?.trackingReason,tracking:shipment?.scanTracking||shipment?.tracking||entry.saved_tracking||'',buyer:followup?.buyer||shipment?.buyer||'',holdMemo:(followup?.hold_memos||[]).join('; ')};
 });
 const group=items=>({count:items.length,cents:items.reduce((n,r)=>n+r.cents,0)});
 const routine=rows.filter(r=>r.bucket==='routine');
 const newerControl=Date.parse(account.api_at)>Date.parse(account.verified_at)&&Number.isSafeInteger(account.api_cents);
 return {available:true,verifiedAt:account.verified_at,stale:!fresh(account.verified_at,now,6*3600000),rows,
  total:group(rows),routine:group(routine),excluded:group(rows.filter(r=>r.bucket==='excluded')),
  reserves:group(rows.filter(r=>r.bucket==='reserve')),unverified:group(rows.filter(r=>r.bucket==='unverified')),
  groups:Object.entries(accountGroupLabels).map(([stage,label])=>{
    const entries=routine.filter(r=>r.stage===stage);
    return {stage,label:stage==='unknown'?updateHeading(entries.map(r=>r.trackingReason)):label,...group(entries)};
  })
   .filter(g=>!['accepted_unknown','delivered_open','handoff_review'].includes(g.stage)||g.count),
  controlAt:account.api_at,controlCents:account.api_cents,controlDifference:newerControl?account.api_cents-account.ledger_cents:null,
  availableCents:account.api_available_cents,processingCents:account.api_processing_cents,totalCents:account.api_total_cents};
}

// Reconcile display evidence only. Never infer a bank payout from absence on a held list.
export function reconcileShipmentPayments(records, account, now=Date.now()) {
 if(!buildAccountFunds(account,[],new Map(),now).available||!fresh(account.verified_at,now))return records;
 const credits=new Map(account.entries.filter(r=>r.kind==='sale').map(r=>[r.oid,r]));
 const restrictions=restrictedOrders(account.entries);
 const result=new Map(records);
 for(const [key,record] of records){
  if(!key.startsWith('ebay:'))continue;
  const p=record.payment||{},credit=credits.get(record.order_number);
  const restriction=restrictions.get(record.order_number);
  const sale=restriction?{...record,holdRestriction:restriction}:record;
  if(restriction)result.set(key,sale);
  if(Date.parse(p.checked)>Date.parse(account.verified_at))continue;
  if(credit){
   // A completed payout is stronger evidence; leave contradictory evidence for review.
   if((p.payouts||[]).some(x=>x.status==='SUCCEEDED'&&Number(x.sale)>0))continue;
   result.set(key,{...sale,payment:{...p,fund:'held',held:credit.cents/100,checked:account.verified_at,source:'Seller Hub complete held-funds list'}});
  }else if(['held','mixed'].includes(p.fund)){
   result.set(key,{...record,payment:{...p,fund:'not_on_hold',held:0,checked:account.verified_at,source:'Seller Hub: no current sale hold'}});
  }
 }
 return result;
}
