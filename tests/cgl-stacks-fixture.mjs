import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

export async function testStore() {
  const db = new PGlite();
  const ann = randomUUID(), bill = randomUUID();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
    create table employees(id uuid primary key default gen_random_uuid(), user_id uuid, display_name text, active boolean);
    insert into employees(user_id,display_name,active) values('${ann}','Ann',true),('${bill}','Bill',true);
    create function current_employee_id() returns uuid language sql stable security definer as $$
      select id from employees where user_id=auth.uid() and active is distinct from false limit 1$$;
    grant usage on schema auth,public to authenticated;`);
  await db.exec(await readFile(new URL('../supabase/migrations/20261227232000_cgl_stacks.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261227234100_cgl_stack_limit.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261227235200_cgl_repeated_serials.sql',import.meta.url),'utf8'));
  const act = async (user, sql, params=[]) => db.transaction(async tx => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('test.actor',$1,true)",[user]);
    return (await tx.query(sql,params)).rows;
  });
  const read = async (id,actor=ann) => (await act(actor,'select read_cgl_stacks($1) as data',[id]))[0].data;
  const change = async (args,actor=ann) => (await act(actor,
    'select change_cgl_stack($1,$2,$3,$4,$5,$6,$7,$8,$9) as data',
    ['_session','_request','_op','_stack','_expected','_serial','_name','_capacity','_position'].map(k=>args[k]??null)
  ))[0].data;
  const resize = async (args,actor=ann) => (await act(actor,
    'select set_cgl_stack_limit($1,$2,$3,$4) as data',
    [args._session,args._request,args._previous_capacity,args._capacity]
  ))[0].data;
  return {db,ann,bill,act,read,change,resize};
}
