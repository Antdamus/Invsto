import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('only a unique, fully paid-out matching release resolves a retroactive hold debit',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;
   create function weekly_sales_order_rows_for_market(date,date,text[],text) returns boolean language sql as $$
    select jsonb_path_exists(e.raw_payload,'$.ebayFinance.transactions[*] ? ((@.transactionType == "DISPUTE" || @.transactionType == "ADJUSTMENT") && @.bookingEntry == "DEBIT" && @.transactionStatus != "FAILED")')
    from (select '{}'::jsonb raw_payload,'order-1'::text order_number)e$$;`);
  const migration=await readFile(new URL('../supabase/migrations/20261205193000_ebay_released_hold_reconciliation.sql',import.meta.url),'utf8');
  await db.exec(migration);await db.exec(migration);
  const hold={transactionId:'RETRO_HOLD-123',transactionType:'DISPUTE',bookingEntry:'DEBIT',transactionStatus:'PAYOUT',orderNumber:'order-1',currency:'USD',amount:54.51,transactionDate:'2026-10-28T18:11:14.069Z'};
  const release={...hold,transactionId:'RETRO_RELEASE-123',transactionType:'CREDIT',bookingEntry:'CREDIT',transactionDate:'2026-10-30T18:42:13.946Z'};
  const base={source:'ebay_finances_api',orderNumber:'order-1',transactions:[hold,release]};
  const unresolved=async f=>(await db.query('select ebay_has_unresolved_ledger_debit($1,$2) unresolved',[JSON.stringify(f),'order-1'])).rows[0].unresolved;
  assert.equal(await unresolved(base),false);
  assert.equal(await unresolved({...base,transactions:[{...hold,transactionStatus:'FAILED'}]}),false);
  assert.equal(await unresolved({...base,transactions:[]}),false);
  const variants=[
   ['missing release',f=>f.transactions.pop()],
   ['partial release',f=>f.transactions[1].amount=50],
   ['extra release',f=>f.transactions.push(release)],
   ['duplicate hold',f=>f.transactions.push(hold)],
   ['wrong reference',f=>f.transactions[1].transactionId='RETRO_RELEASE-124'],
   ['wrong order',f=>f.transactions[1].orderNumber='order-2'],
   ['wrong envelope order',f=>f.orderNumber='order-2'],
   ['wrong source',f=>f.source='manual'],
   ['wrong currency',f=>f.transactions[1].currency='EUR'],
   ['failed release',f=>f.transactions[1].transactionStatus='FAILED'],
   ['held release',f=>f.transactions[1].transactionStatus='FUNDS_ON_HOLD'],
   ['held debit',f=>f.transactions[0].transactionStatus='FUNDS_ON_HOLD'],
   ['earlier release',f=>f.transactions[1].transactionDate='2026-10-27T18:42:13.946Z'],
   ['missing date',f=>delete f.transactions[1].transactionDate],
   ['invalid date',f=>f.transactions[1].transactionDate='2026-99-30T18:42:13.946Z'],
   ['invalid amount',f=>f.transactions[1].amount='NaN'],
   ['zero amount',f=>f.transactions.forEach(t=>t.amount=0)],
   ['generic adjustment',f=>f.transactions[0].transactionType='ADJUSTMENT'],
   ['unmatched additional dispute',f=>f.transactions.push({...hold,transactionId:'DISPUTE-999'})],
  ];
  for(const [name,mutate] of variants){const f=structuredClone(base);mutate(f);assert.equal(await unresolved(f),true,name);}
  assert.equal((await db.query("select has_function_privilege('authenticated','ebay_has_unresolved_ledger_debit(jsonb,text)','execute') allowed")).rows[0].allowed,false);
 }finally{await db.close();}
});
