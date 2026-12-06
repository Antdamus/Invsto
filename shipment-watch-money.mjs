export const orderKey=o=>o.platform+':'+o.order_id;
export const known=n=>n!==null&&n!==undefined&&Number.isFinite(Number(n));
const cents=n=>Math.round(Number(n)*100);
export const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
export function funds(record){
 const p=record?.payment||{},sent=(p.payouts||[]).filter(x=>x.status==='SUCCEEDED'&&known(x.sale)&&x.sale>0).reduce((n,x)=>n+cents(x.sale),0);
 let state=p.fund||'unknown';
 if(sent>0&&known(p.credit)&&sent>=cents(p.credit))state='paid_out';
 else if(state==='held'&&known(p.held)&&known(p.credit)&&cents(p.held)<cents(p.credit)||state==='mixed'||sent>0&&!['available','initiated','paid_out'].includes(state))state='mixed';
 const labels={held:'On hold',not_on_hold:'No current sale hold · payout status unconfirmed',available:'Released · available for payout',processing:'Processing',paid_out:'Paid out',initiated:'Released · payout started',mixed:'Partly released / mixed',unknown:'Funds unconfirmed'};
 return {state,label:labels[state]||labels.unknown,group:['available','initiated','paid_out'].includes(state)?'released':state};
}
export function totals(keys,records){
 const unique=[...new Set(keys)],out={orders:unique.length,sales:0,salesKnown:0,earnings:0,earningsKnown:0,held:0,released:0,processing:0,mixed:0,unknown:0};
 for(const key of unique){const r=records.get(key);if(r?.sales_complete&&known(r.net_sales)){out.sales+=cents(r.net_sales);out.salesKnown++;}
  if(r?.earnings_complete&&known(r.earnings)){out.earnings+=cents(r.earnings);out.earningsKnown++;}
  else if(known(r?.earnings))out.earnings+=Math.min(0,cents(r.earnings));
  const group=funds(r).group;out[group in out?group:'unknown']++;
 }
 out.sales/=100;out.earnings/=100;return out;
}
export function transitHours(p,now=Date.now()){
 if(!p.accepted_at||p.delivered_at||p.marketplace_delivered||p.stopped_at)return null;
 const scan=Date.parse(p.accepted_at);return Number.isFinite(scan)&&scan<=now?(now-scan)/3600000:null;
}
export function elapsed(p,now=Date.now()){
 const hours=transitHours(p,now);if(hours===null)return null;
 const h=Math.floor(hours);return `${Math.floor(h/24)}d ${h%24}h since first carrier scan · not delivered`;
}
export function scanDay(value){
 if(!value)return '';const d=new Date(value);if(!Number.isFinite(d.getTime()))return '';
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));
 return `${parts.year}-${parts.month}-${parts.day}`;
}
export function selectPackages(rows,records,options={},now=Date.now()){
 const value=p=>{const t=totals(p.orders||[],records);return t.orders&&t.salesKnown===t.orders?t.sales:null;};
 const min=options.minValue===''||options.minValue==null?null:Number(options.minValue),max=options.maxValue===''||options.maxValue==null?null:Number(options.maxValue);
 const minHours=options.minHours===''||options.minHours==null?null:Number(options.minHours),maxHours=options.maxHours===''||options.maxHours==null?null:Number(options.maxHours);
 const picked=rows.filter(p=>{
  const v=value(p),day=scanDay(p.accepted_at),hours=transitHours(p,now);
  return (min===null||v!==null&&v>=min)&&(max===null||v!==null&&v<=max)&&(!options.scanFrom||day&&day>=options.scanFrom)&&(!options.scanTo||day&&day<=options.scanTo)
   &&(minHours===null||hours!==null&&hours>=minHours)&&(maxHours===null||hours!==null&&hours<=maxHours);
 });
 const sort=options.sort||'deadline',descending=['value_desc','scan_desc','transit_desc'].includes(sort);
 const metric=p=>sort.startsWith('value')?value(p):sort.startsWith('scan')?(p.accepted_at?Date.parse(p.accepted_at):null):sort.startsWith('transit')?transitHours(p,now):Date.parse(p.due_at);
 return picked.sort((a,b)=>{const x=metric(a),y=metric(b);return (x==null?y==null?0:1:y==null?-1:(x-y)*(descending?-1:1))||a.id.localeCompare(b.id);});
}
