import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';

test('receipt lookup isolates items, original auction times, overlapping shows and staff access',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create function can_manage_inventory() returns boolean language sql as $$select current_setting('test.staff',true)='yes'$$;
    create table ebay_order_lines (id uuid primary key,order_id uuid,item_number text,item_title text,line_status text,quantity int default 1);
    create table ebay_orders (id uuid primary key,order_number text,buyer_username text,raw_payload jsonb,sale_date timestamptz,paid_on_date timestamptz);
    create table ebay_health_orders(id text,purchased timestamptz,items jsonb,paid boolean,buyer text);
    create table ebay_order_time_checks(order_number text,checked_at timestamptz,paid_at timestamptz,sales jsonb);
    create table ebay_order_tasks(id uuid,order_id uuid);
    create table ebay_order_task_events(task_id uuid,order_id uuid,photo_attachments jsonb);
    create table ebay_live_attempts(listing_id text,event_id text,merged_into uuid,event_exclusion jsonb,order_line_id uuid,sold_at timestamptz,buyer text);
    create table ebay_live_connections(event_id text,stream_start_at timestamptz,broadcast_ended_at timestamptz);
    create table ebay_payment_review_items(ref text,paid_line_id uuid,item_number text,title text,buyer text,sold_at timestamptz,paid_order text);
    insert into ebay_orders select md5(i::text)::uuid,'order-'||i,'buyer-'||i,'{}',
      '2026-12-18 05:00Z'::timestamptz+i*interval '10 minutes','2026-12-18 18:00Z' from generate_series(1,4)i;
    insert into ebay_order_lines select id,id,'10000'||right(order_number,1),'#002 Watch','pending' from ebay_orders;
    insert into ebay_health_orders select order_number,sale_date,jsonb_build_array(jsonb_build_object('id',item_number)),true
      from ebay_orders join ebay_order_lines using(id) where item_number='100001';
    insert into ebay_order_time_checks values
      ('order-3',now(),'2026-12-18 18:00Z','{"100003":{"sold":"2026-12-18T05:30:00Z","quantity":1}}'),
      ('order-2',now(),'2026-12-18 18:00Z','{"100002":{"sold":"2026-12-18T05:20:00Z","quantity":1}}');
    update ebay_orders set sale_date=paid_on_date where order_number='order-2';
    insert into ebay_order_tasks select id,id from ebay_orders;
    insert into ebay_order_task_events select id,id,jsonb_build_array(jsonb_build_object('metadata',jsonb_build_object(
      'orderLineId',id,'selectedItemId',item_number,'eventId','showA','videoReceiptUrl',
      'https://www.ebay.com/ebaylive/events/showA/stream?playback=true&selectedItemId='||item_number||'&itemIds='||item_number||'%2C200001')))
      from ebay_order_lines where item_number in ('100001','100003');
    insert into ebay_payment_review_items values
      ('a',null,'200001','#003','buyer','2026-12-18 05:20Z'),
      ('b',null,'200002','#004','buyer','2026-12-18 05:35Z'),
      ('c',null,'200003','Normally listed item','buyer','2026-12-18 05:20Z'),
      ('d',null,'200004','#004','buyer','2026-12-18 07:21Z'),
      ('e',null,'200005','#005','buyer','2026-12-18 05:20Z');
    insert into ebay_live_attempts values ('200005','linked',null,null,null,'2026-12-18 05:20Z','buyer'),
       ('200005','different-sale',null,null,null,'2026-12-19 05:20Z','buyer');
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20261219034500_pending_receipt_shows.sql',import.meta.url),'utf8'));
  const query=()=>db.query(`select item_number,event_id,basis from pending_receipt_shows(array[md5('2')::uuid,md5('4')::uuid],'{a,b,c,d,e}') order by 1`)
    .then(res=>res.rows.map(r=>[r.item_number,r.event_id,r.basis]));
  await db.exec('set role anon');
  await assert.rejects(query(),/permission denied/);
  await db.exec('set role authenticated');
  await assert.rejects(query(),/Inventory staff/);
  await db.exec("set test.staff='yes'");
  assert.deepEqual(await query(),[['100002','showA','time'],['200001','showA','listing'],['200002','showA','time'],['200005','linked','listing']]);
  await db.exec(`reset role; update ebay_order_task_events set photo_attachments=
    replace(photo_attachments::text,'showA','showB')::jsonb where order_id=md5('3')::uuid;`);
  assert.deepEqual(await query(),[['200005','linked','listing']],'two possible shows and conflicting listing data must not pick a winner');
  await db.exec(`update ebay_order_task_events set photo_attachments=
    replace(photo_attachments::text,'www.ebay.com','www.ebay.com.fake')::jsonb where order_id=md5('3')::uuid;`);
  assert.deepEqual(await query(),[['200001','showA','listing'],['200005','linked','listing']],'one valid sale by itself is insufficient to infer the show');
});
