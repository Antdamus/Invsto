import {readFile} from 'node:fs/promises';
import {db,id,setup} from './repairs-fixture.mjs';
export {db,id,rpc} from './repairs-fixture.mjs';
export const find=async(q='',ids=null,buyer='')=>(await db.query(
  'select find_extra_shipment_items($1,$2,$3) item',[q,ids,buyer])).rows.map(r=>r.item);
export async function start() {
  await setup();
  const migration=await readFile(new URL('../supabase/migrations/20261230170000_ebay_extra_shipments.sql',import.meta.url),'utf8');
  await db.exec(`reset role;
    insert into ebay_orders values ('${id(7)}','07-44444-22222','Alice','Alice','fulfilled','11111111112222',null);
    update ebay_order_lines set order_id='${id(7)}',item_title='Watch with links' where id='${id(12)}';
    update ebay_order_lines set line_status='pending' where id='${id(13)}';`);
  await db.exec(migration);
  await db.exec('set role authenticated');
}
export const reset=()=>db.exec(`reset role; truncate ebay_extra_shipments,ebay_extra_shipment_events,storage.objects;
  set test.actor='${id(1)}'; set role authenticated;`);
export const upload=(name,mime,bytes=1024)=>db.query(
  "insert into storage.objects values ('ebay-extra-shipments',$1,$2)",[name,{mimetype:mime,size:bytes}]);
