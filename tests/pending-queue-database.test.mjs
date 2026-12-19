import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {after, before, test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';

const migration = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
let db;
const baseline = new Map();
const cases = [
  ['pending', true, 1000, 0], ['pending', false, 1000, 0],
  ['fulfilled', true, 37, 23], ['all', true, 1000, 100],
  [' PENDING ', true, 7, 3], [null, true, null, null],
  ['pending', true, 0, -1], ['pending', true, 1000, 10000],
  ['all', true, 10000, 0],
];
const queue = async args => (await db.query(
  'select * from public.list_pending_ebay_order_queue_v2($1,$2,$3,$4)', args,
)).rows.map(row => row.list_pending_ebay_order_queue_v2);

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create function public.can_manage_inventory() returns boolean language sql stable as $$
      select current_setting('test.staff',true) = 'yes' $$;
    create function public.is_admin() returns boolean language sql stable as $$
      select current_setting('test.admin',true) = 'yes' $$;
    set test.staff='yes'; set test.admin='yes';
    create table public.ebay_orders (
      id uuid primary key, order_number text, sales_record_number text, buyer_username text,
      buyer_name text, sale_date timestamptz, paid_on_date timestamptz, imported_at timestamptz,
      ship_by_date timestamptz, payment_method text, shipping_and_handling numeric,
      ebay_collected_tax numeric, total_price numeric, net_payout numeric, status text,
      raw_payload jsonb, label_status text, label_storage_bucket text, label_file_path text,
      label_uploaded_at timestamptz);
    create table public.ebay_order_lines (
      id uuid primary key, order_id uuid not null references public.ebay_orders,
      item_number text, transaction_id text, item_title text, custom_label text,
      quantity integer, sold_for numeric, shipping_and_handling numeric, total_price numeric,
      net_payout numeric, line_status text, created_at timestamptz, internal_item_id uuid,
      fulfilled_quantity integer, fulfilled_at timestamptz, assigned_seller_employee_id uuid,
      assigned_seller_snapshot jsonb, notes text, raw_payload jsonb);
    create table public.ebay_return_cases (
      id uuid primary key, status text, return_reason text, raw_payload jsonb,
      opened_at timestamptz, ebay_return_id text, case_type text);
    create table public.ebay_return_items (return_case_id uuid references public.ebay_return_cases,
      order_line_id uuid references public.ebay_order_lines);
    create table public.pending_order_item_search (
      order_line_id uuid primary key references public.ebay_order_lines,
      is_missing boolean, updated_at timestamptz, updated_by uuid, updated_by_email text);
    insert into public.ebay_orders
      select md5(n::text)::uuid,'order-'||n,'sale-'||n,'buyer-'||(n%20),'Buyer',
        now(),now(),now(),now()+interval '2 days','CARD',5,2,25,18,'pending',
        jsonb_build_object('orderPaymentStatus','PAID','orderFulfillmentStatus','NOT_STARTED',
          'ebayFinance',jsonb_build_object('memo','preserve this'),'first_row',jsonb_build_object('Sale Date','Oct-01-26')),
        'ready','labels','saved.pdf',now()
      from generate_series(1,2200) n;
    insert into public.ebay_order_lines
      select md5(('line-'||n))::uuid,md5(n::text)::uuid,'item-'||n,'txn-'||n,'Jewelry','SKU-'||n,
        2,20,5,25,18,
        case when n<=138 then case when n%3=0 then 'partially_fulfilled' else 'pending' end
          when n<=2150 then 'fulfilled' else 'cancelled' end,
        '2026-10-01'::timestamptz + ((n/3)||' seconds')::interval,null,
        case when n%3=0 then 1 else 0 end,null,null,null,'saved note',
        jsonb_build_object('orderPaymentStatus','PAID','ebayFinance',jsonb_build_object('memo','line memo'))
      from generate_series(1,2200) n;
    insert into public.pending_order_item_search
      select id,true,now(),null,'worker@example.test' from public.ebay_order_lines
      where item_number='item-1';
    insert into public.ebay_return_cases values
      (md5('return-old')::uuid,'open','Wrong item','{"returnStatus":"OPEN"}',
        '2026-09-01','old','return'),
      (md5('return-new')::uuid,'needs_review','Dispute','{"returnStatus":"ESCALATED","detailsUrl":"https://example.test/case"}',
        '2026-10-01','new','return'),
      (md5('return-closed')::uuid,'closed','Closed','{}','2026-10-02','closed','return');
    insert into public.ebay_return_items
      select c.id,l.id from public.ebay_return_cases c cross join public.ebay_order_lines l
      where l.item_number='item-1';
  `);
  await db.exec(await migration('20260703133000_pending_order_line_only_post_order_issue_badges.sql'));
  const previousV2 = await migration('20261004031000_pending_item_search.sql');
  await db.exec(previousV2.slice(previousV2.indexOf('create or replace function public.list_pending_ebay_order_queue_v2(')));
  // The replacement must preserve the existing API grants as well as row contents.
  await db.exec('revoke all on function public.list_pending_ebay_order_queue_v2(text,boolean,integer,integer) from public,anon; grant execute on function public.list_pending_ebay_order_queue_v2(text,boolean,integer,integer) to authenticated');
  for (const args of cases) baseline.set(JSON.stringify(args), await queue(args));
  await db.exec(await migration('20261005153000_single_pass_pending_order_queue.sql'));
});
after(async () => { await db?.close(); });

test('single-pass queue preserves every legacy field, status filter, and page boundary', async () => {
  const byId = rows => [...rows].sort((a,b) => a.id.localeCompare(b.id));
  for (const args of cases) {
    const actual = await queue(args);
    assert.deepEqual(byId(actual), byId(baseline.get(JSON.stringify(args))), JSON.stringify(args));
    assert.deepEqual(actual, [...actual].sort((a,b) =>
      b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)), 'stable newest-first pages');
  }
  assert.equal((await queue(['all',true,10000,0])).length,2000,'preserve the server page cap');
});

test('queue keeps line-scoped issue badges, raw metadata, and missing-item status', async () => {
  const rows = await queue(['pending',true,1000,0]);
  const row = rows.find(r => r.item_number==='item-1');
  assert.equal(row.post_order_issue_count,2);
  assert.equal(row.post_order_issue_type,'dispute');
  assert.equal(row.post_order_issue_payload.ebayReturnId,'new');
  assert.equal(row.post_order_issue_scope,'line');
  assert.equal(row.item_search.is_missing,true);
  assert.equal(row.line_raw_payload.ebayFinance.memo,'line memo');
  assert.equal(row.order_raw_payload.ebayFinance.memo,'preserve this');
  assert.equal(rows.find(r => r.item_number==='item-2').post_order_issue_count,0);
});

test('staff authorization and admin-only columns remain enforced', async () => {
  await db.exec("set test.admin='no'");
  const rows = await queue(['pending',true,1000,0]);
  for (const row of rows) {
    for (const key of ['net_payout','payment_method','order_shipping_and_handling','ebay_collected_tax','order_net_payout']) {
      assert.equal(row[key],null,key);
    }
    assert.equal(row.sold_for,20,'staff still see sold prices');
  }
  await db.exec("set test.staff='no'");
  await assert.rejects(queue(['pending',true,1000,0]), /Not allowed/);
  const grants = (await db.query(`select
    has_function_privilege('anon','public.list_pending_ebay_order_queue_v2(text,boolean,integer,integer)','execute') as anon,
    has_function_privilege('authenticated','public.list_pending_ebay_order_queue_v2(text,boolean,integer,integer)','execute') as staff`)).rows[0];
  assert.deepEqual(grants,{anon:false,staff:true});
});

test('pending queue includes saved tracking metadata without losing its existing fields', async () => {
  await db.exec("set test.staff='yes'; set test.admin='yes'; alter table ebay_orders add column label_metadata jsonb default '{}', add column tracking_number text");
  const source=await migration('20261030140000_pending_shipping_reconciliation.sql');
  await db.exec(source.slice(source.indexOf('-- Fetch the requested lines once')));
  await db.exec(`update ebay_orders set tracking_number='9400123456789',label_metadata='{"trackingNumbers":["9400123456789"]}' where order_number='order-1'`);
  const rows=await queue(['pending',true,1000,0]);const row=rows.find(r=>r.item_number==='item-1');
  assert.equal(row.order_tracking_number,'9400123456789');
  assert.deepEqual(row.order_label_metadata,{trackingNumbers:['9400123456789']});
  for(const r of rows){delete r.order_tracking_number;delete r.order_label_metadata;}
  assert.deepEqual(rows,baseline.get(JSON.stringify(['pending',true,1000,0])));
});

test('delayed checkout keeps the original sale per item and the actual paid time across syncs', async () => {
  await db.exec(`
    create role service_role;
    create schema net;
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns int language sql as $$select 1$$;
    create table public.ebay_health_orders(id text primary key,purchased timestamptz,buyer text,paid boolean,items jsonb);
    create table public.ebay_payment_review_items(paid_line_id uuid,paid_order text,item_number text,quantity int,sold_at timestamptz);
    set test.staff='yes';
    update ebay_orders set order_number='16-12345-12345',sale_date=now()-interval '2 seconds',paid_on_date=now()
      where order_number='order-1';
    insert into ebay_health_orders values('16-12345-12345',date_trunc('minute',now()-interval '12 hours'),'buyer-1',true,'[{"id":"item-1"}]');
  `);
  await db.exec((await migration('20261219031500_ebay_queue_transaction_times.sql')).replace(/^select cron.schedule.*$/m,''));
  const current = async () => (await queue(['pending',false,1000,0])).find(r=>r.item_number==='item-1');
  const timestamps = async () => (await db.query(`select o.sale_date,o.paid_on_date,h.purchased from ebay_orders o
    join ebay_health_orders h on o.order_number=h.id`)).rows[0];
  const saved=await timestamps();
  const equalTime=(a,b)=>assert.equal(new Date(a).getTime(),new Date(b).getTime());
  equalTime((await current()).sale_date,saved.purchased);
  equalTime((await current()).paid_on_date,saved.paid_on_date);
  await db.exec("update ebay_health_orders set buyer='other'");
  equalTime((await current()).sale_date,saved.sale_date);
  await db.exec(`update ebay_health_orders set buyer='buyer-1',items='[{"id":"other"}]'`);
  equalTime((await current()).sale_date,saved.sale_date);
  await db.exec('select public.dispatch_ebay_sale_times()');
  const [{ticket}]=(await db.query('select ticket from ebay_order_time_checks')).rows;
  const claim=async()=> (await db.query('select public.claim_ebay_sale_times($1) as number',[ticket])).rows;
  assert.deepEqual(await claim(),[{number:'16-12345-12345'}]);
  assert.deepEqual(await claim(),[]);
  await db.exec(`update ebay_order_time_checks set checked_at=now(), paid_at=(select paid_on_date from ebay_orders where order_number='16-12345-12345'),
    sales='{"item-1":{"sold":"2026-01-01T04:12:00Z","quantity":2},"item-2":{"sold":"2026-01-02T13:12:00Z","quantity":2}}';
    update ebay_order_lines set order_id=md5('1')::uuid where item_number='item-2';
    update ebay_orders set sale_date=paid_on_date where order_number='16-12345-12345';`);
  const after=await current();
  equalTime(after.sale_date,'2026-01-01T04:12:00Z');
  equalTime(after.paid_on_date,saved.paid_on_date);
  equalTime((await queue(['pending',false,1000,0])).find(r=>r.item_number==='item-2').sale_date,'2026-01-02T13:12:00Z');
  equalTime((await timestamps()).sale_date,saved.paid_on_date);
  await db.exec("update ebay_order_lines set quantity=3 where item_number='item-1'");
  equalTime((await current()).sale_date,saved.paid_on_date);
  await db.exec("update ebay_order_lines set quantity=2 where item_number='item-1';update ebay_order_time_checks set paid_at=paid_at-interval '1 day'");
  equalTime((await current()).sale_date,saved.paid_on_date);
  await db.exec("set role authenticated");
  await assert.rejects(db.query('select * from ebay_order_time_checks'),/permission denied/);
  await assert.rejects(claim(),/permission denied/);
  await db.exec("set test.staff='no'");
  await assert.rejects(queue(['pending',false,1000,0]),/Not allowed/);
});

test('dispute warnings use the open eBay case, including a payment dispute with no return rows',async()=>{
  await db.exec(`
    reset role; set test.staff='yes';set test.admin='no';
    alter table ebay_return_cases add column order_number text, add column buyer_username text,
      add column issue_kind text,add column source_lane text,add column ebay_status text,add column ebay_due_at timestamptz,
      add column closed_at timestamptz;
    alter table ebay_return_items add column item_number text;
    create function public.can_access_post_order_issues() returns boolean language sql as $$select public.is_admin()$$;
    alter table ebay_payment_review_items add column buyer text,add column unpaid_order text;
    insert into ebay_payment_review_items(buyer,unpaid_order) values('Buyer-1','other');
    create function public.payment_reviews(_refs text[]) returns jsonb language sql as $$
      select jsonb_build_object('event_id',(select min(a.event_id) from (values(1)) a(event_id))) from ebay_payment_review_items p
    $$;
    insert into ebay_return_cases(id,order_number,buyer_username,issue_kind,source_lane,status,ebay_status,ebay_return_id,raw_payload,ebay_due_at)
      values(md5('current')::uuid,'16-12345-12345','BUYER-1','dispute','payment_dispute','open','ACTION_NEEDED','case-a',
        '{"ebayDetail":{"paymentDisputeId":"case-a","orderId":"16-12345-12345","lineItems":[{"lineItemId":"txn-1"}]}}',now()+interval '24 hours'),
      (md5('provider-closed')::uuid,'16-12345-12345','buyer-1','dispute','case','open','CS_CLOSED','case-b','{}',null),
      (md5('manual-closed')::uuid,'16-12345-12345','buyer-1','dispute','case','closed','OPEN','case-c','{}',null),
      (md5('return')::uuid,'16-12345-12345','buyer-1','return','return','open','OPEN','return-1','{}',null);
    update ebay_return_cases set status='closed' where id in (md5('return-old')::uuid,md5('return-new')::uuid);
    update ebay_return_cases set return_reason='Watch case' where ebay_return_id='return-1';
    insert into ebay_return_items(return_case_id,order_line_id) values(md5('return')::uuid,md5('line-1')::uuid);
  `);
  const states=await migration('20261012203000_customer_issue_dispute_filters.sql');
  await db.exec(states.slice(states.indexOf('create or replace function public.customer_issue_dispute_state'),states.indexOf('-- Extend the existing')));
  await db.exec(await migration('20261219032500_pending_open_disputes.sql'));
  const rows=await queue(['pending',false,1000,0]);
  const target=rows.find(r=>r.item_number==='item-1');
  const alerts=target.order_raw_payload.open_disputes;
  assert.equal(alerts.length,1);
  assert.equal(alerts[0].canView,false);
  assert.equal(alerts[0].action,true);
  assert.deepEqual(alerts[0].lines,[target.id]);
  assert.equal(target.post_order_issue_type,'return_request');
  assert.deepEqual(rows.find(r=>r.item_number==='item-21').order_raw_payload.open_disputes,alerts);
  assert.deepEqual(rows.find(r=>r.item_number==='item-4').order_raw_payload.open_disputes,[]);
  await db.exec("set test.admin='yes'");
  const [payment]=(await db.query("select payment_reviews('{}') as result")).rows;
  assert.deepEqual(payment.result.open_disputes,[{...alerts[0],canView:true}]);
  await db.exec("update ebay_return_cases set ebay_status='CLOSED' where ebay_return_id='case-a'");
  assert.deepEqual((await queue(['pending',false,1000,0])).find(r=>r.item_number==='item-1').order_raw_payload.open_disputes,[]);
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select pending_open_disputes('buyer-1','other')"),/permission denied/);
});
