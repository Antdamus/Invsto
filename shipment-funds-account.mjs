import { ebayShipping } from './shipment-ebay-status.mjs?v=20261214-ebay-status';
export const accountGroupLabels = {
 waiting:'Delivered · within 2 business days',
 overdue:'Delivered · 2 business days elapsed',
 verification:'Delivered · needs verification',
 authentication:'Awaiting eBay authentication',
 accepted:'Carrier accepted · delivery pending',
 awaiting:'Awaiting first carrier scan',
 unknown:'Tracking status unconfirmed',
 pending_no_label:'Pending orders · awaiting label',
 pending_label:'Label saved · packing not completed',
 outside:'Closed or unmatched shipment · needs tracking review',
};
const fresh=(value,now,maxAge=86400000)=>Number.isFinite(Date.parse(value))&&Date.parse(value)<=now&&now-Date.parse(value)<=maxAge;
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
 const rows=account.entries.map(entry=>{
  const followup=followups.get('ebay:'+entry.order_id), shipment=tracked.get(entry.oid);
  const exclusions=[...(followup?.exclusions||[])];
  if(entry.order_status==='cancelled'&&!exclusions.includes('Cancellation'))exclusions.push('Cancellation');
  const conflict=entry.release_observed&&Date.parse(entry.finance_checked)>Date.parse(account.verified_at);
  const reason=entry.kind!=='sale'?'Separate '+(entry.kind==='other'?'unclassified':entry.kind)+' reserve'
   :exclusions.length?exclusions.join('; ')
   :!entry.order_id?'Order not matched'
   :!fresh(followup?.issues_checked_at,now)?'Return/dispute checks need verification'
   :conflict?'Newer payment evidence reports release':'';
  const bucket=entry.kind!=='sale'?'reserve':exclusions.length?'excluded':reason?'unverified':'routine';
  const pendingStage=entry.order_status==='pending'?(entry.label_status==='label_uploaded'||entry.saved_tracking?'pending_label':'pending_no_label'):'outside';
  const ebay=shipment?.ebay || ebayShipping(followup,now);
  const deliveredStage=['waiting','overdue'].includes(shipment?.followupGroup)?shipment.followupGroup:'verification';
  const stage=ebay.authentication?'authentication':shipment?.stage==='delivered'?deliveredStage:shipment?.stage||pendingStage;
  return {...entry,ebay,bucket,reason,stage,tracking:shipment?.tracking||entry.saved_tracking||'',buyer:followup?.buyer||'',holdMemo:(followup?.hold_memos||[]).join('; ')};
 });
 const group=items=>({count:items.length,cents:items.reduce((n,r)=>n+r.cents,0)});
 const routine=rows.filter(r=>r.bucket==='routine');
 const newerControl=Date.parse(account.api_at)>Date.parse(account.verified_at)&&Number.isSafeInteger(account.api_cents);
 return {available:true,verifiedAt:account.verified_at,stale:!fresh(account.verified_at,now,6*3600000),rows,
  total:group(rows),routine:group(routine),excluded:group(rows.filter(r=>r.bucket==='excluded')),
  reserves:group(rows.filter(r=>r.bucket==='reserve')),unverified:group(rows.filter(r=>r.bucket==='unverified')),
  groups:Object.entries(accountGroupLabels).map(([stage,label])=>({stage,label,...group(routine.filter(r=>r.stage===stage))})),
  controlAt:account.api_at,controlCents:account.api_cents,controlDifference:newerControl?account.api_cents-account.ledger_cents:null,
  availableCents:account.api_available_cents,processingCents:account.api_processing_cents,totalCents:account.api_total_cents};
}

// Reconcile display evidence only. Never infer a bank payout from absence on a held list.
export function reconcileShipmentPayments(records, account, now=Date.now()) {
 if(!buildAccountFunds(account,[],new Map(),now).available||!fresh(account.verified_at,now))return records;
 const credits=new Map(account.entries.filter(r=>r.kind==='sale').map(r=>[r.oid,r]));
 const result=new Map(records);
 for(const [key,record] of records){
  if(!key.startsWith('ebay:'))continue;
  const p=record.payment||{},credit=credits.get(record.order_number);
  if(Date.parse(p.checked)>Date.parse(account.verified_at))continue;
  if(credit){
   // A completed payout is stronger evidence; leave contradictory evidence for review.
   if((p.payouts||[]).some(x=>x.status==='SUCCEEDED'&&Number(x.sale)>0))continue;
   result.set(key,{...record,payment:{...p,fund:'held',held:credit.cents/100,checked:account.verified_at,source:'Seller Hub complete held-funds list'}});
  }else if(['held','mixed'].includes(p.fund)){
   result.set(key,{...record,payment:{...p,fund:'not_on_hold',held:0,checked:account.verified_at,source:'Seller Hub: no current sale hold'}});
  }
 }
 return result;
}
