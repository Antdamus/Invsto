import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

export const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const load=name=>readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');
export const db=new PGlite();
export const resetCases=()=>db.exec(`reset role;
  truncate repair_case_events,repair_cases,storage.objects;
  set test.actor='${id(1)}';set role authenticated;`);
export const rpc=async(name,...args)=>(await db.query(`select ${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
export async function setup() {
  const followups=await load('20261108010000_customer_followups');
  const scanGate=await load('20261127160000_shipping_label_scan_gate');
  const packaging=await load('20261008020000_packaging_workspace');
  const returns=await load('20261009062000_return_barcode_no_restock');
  await db.exec(`
    create role authenticated; create role anon; create schema auth; create schema storage;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as $$select current_setting('test.actor')::uuid$$;
    create table employees(user_id uuid,display_name text,email text,active boolean);
    insert into auth.users values ('${id(1)}'),('${id(2)}'),('${id(3)}');
    insert into employees values ('${id(1)}','Ann','a@example.test',true),('${id(2)}','Ben','b@example.test',true),('${id(3)}','Cam','c@example.test',false);
    create function can_manage_inventory() returns boolean language sql as $$select true$$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,metadata jsonb);
    alter table storage.objects enable row level security;
    grant usage on schema storage, auth to authenticated;
    grant select,insert on storage.objects to authenticated;
    create table ebay_orders(id uuid primary key,order_number text,buyer_username text,buyer_name text,status text,tracking_number text,raw_payload jsonb);
    create table ebay_order_lines(id uuid primary key,order_id uuid,item_number text,item_title text,line_status text,
      quantity int,fulfilled_quantity int,fulfilled_at timestamptz,custom_label text);
    create table ebay_order_tasks(id uuid primary key,order_id uuid,order_line_ids uuid[]);
    create table ebay_order_task_events(task_id uuid,created_at timestamptz,photo_attachments jsonb);
    create table ebay_order_label_events(order_line_ids uuid[],created_at timestamptz,label_metadata jsonb);
    create table shipping_label_scan_index(tracking text);
    insert into shipping_label_scan_index values('123456789012345');
    insert into ebay_orders values ('${id(5)}','01-33333-76543','alice','Alice','fulfilled','11111111112222',
      '{"first_row":{"Ship To Address 1":"123 Example Lane","Ship To City":"Tampa","Ship To State":"FL","Ship To Zip":"33602"}}'),
     ('${id(6)}','01-34567-12345','bob','Bob','fulfilled',null,null);
    ${Array.from({length:15},(_,i)=>`insert into ebay_order_lines values ('${id(i+10)}','${id(i===1?6:5)}','111222333444','Gold clasp','${i===5?'cancelled':'fulfilled'}',2,1,now(),'SKU');`).join('\n')}
    insert into ebay_order_tasks values ('${id(8)}','${id(5)}',array['${id(10)}','${id(12)}']::uuid[]);
    insert into ebay_order_task_events values ('${id(8)}',now(),'[
      {"bucket":"photos","path":"first.png","metadata":{"source":"live_bag_video_receipt","selectedItemId":"111222333444","orderLineId":"${id(10)}"}},
      {"bucket":"photos","path":"same-item-other-line.png","metadata":{"source":"live_bag_video_receipt","selectedItemId":"111222333444","orderLineId":"${id(12)}"}},
      {"label":"Video receipt - 123456789012","path":"wrong-item.png"},
      {"label":"Video receipt - 111222333444","path":"wrong-line.png","order_line_ids":["${id(12)}"]},
      {"label":"Document","path":"other.pdf"}]');
    insert into ebay_order_label_events values(array['${id(10)}']::uuid[],now(),'{"evidence_photos":[{"path":"video-receipts/111222333444.png"}]}');
    set test.actor='${id(1)}';`);
  const functions=(sql,from,to)=>sql.slice(sql.indexOf('create function public.'+from),sql.indexOf('create function public.'+to));
  await db.exec(functions(followups,'can_access_customer_followups','customer_followup_order').split('alter table')[0]
    +functions(followups,'customer_followup_order','search_customer_followup_orders')
    +functions(packaging,'packaging_normalize_tracking','packaging_tracking_keys')
    +returns.slice(returns.indexOf('create or replace function public.customer_return_tracking_number'),returns.indexOf('create index if not exists customer_returns_canonical_tracking_idx'))
    +functions(scanGate,'shipping_scan_clean','shipping_label_metadata_codes')
    +functions(scanGate,'shipping_scan_match_rank','verify_shipping_label_scan'));
  await db.exec(await load('20261228190000_repair_cases'));
  await db.exec(await load('20261228220000_repair_shipping'));
  await db.exec(await load('20261231010000_repair_drop_off'));
  await db.exec('set role authenticated');
}
