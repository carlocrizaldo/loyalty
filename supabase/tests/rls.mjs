import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const dir = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const db = new PGlite()
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
`)
for (const f of ['migrations/20260101000000_core_schema.sql','migrations/20260101000100_functions.sql','migrations/20260101000200_rls.sql','migrations/20260101000300_bootstrap_and_reads.sql','seed.sql'])
  await db.exec(readFileSync(`${dir}/${f}`, 'utf8'))

// emulate Supabase default grants
await db.exec(`
  grant usage on schema public to anon, authenticated;
  grant select, insert, update, delete on all tables in schema public to anon, authenticated;
  grant usage, select on all sequences in schema public to anon, authenticated;
`)

const U1 = 'cccccccc-0000-4000-8000-000000000003' // customer A
const U2 = 'dddddddd-0000-4000-8000-000000000004' // customer B
const ADMIN = 'aaaaaaaa-0000-4000-8000-000000000001'
const BR1 = '11111111-1111-4111-8111-111111111111'
await db.exec(`insert into auth.users(id,email,email_confirmed_at) values ('${U1}','a@t.test',now()),('${U2}','b@t.test',now()),('${ADMIN}','o@t.test',now())`)

const call = async (uid, sig, params = []) => {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid])
  return (await db.query(`select public.${sig} as r`, params)).rows[0].r
}

let pass = 0, fail = 0
const check = (n, c, e = '') => { c ? pass++ : fail++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : e}`) }

// seed data through RPCs as superuser role
await db.exec('reset role')
await db.query("select set_config('request.jwt.claim.sub', $1, false)", [ADMIN])
await db.query("select public.claim_super_admin('Owner')")
const adminUser = (await db.query("select id from public.users where role='super_admin'")).rows[0].id

const custA = (await call(U1, 'register_customer($1,$2,$3)', ['Alice', 'a@t.test', null])).customer
const custB = (await call(U2, 'register_customer($1,$2,$3)', ['Bob', 'b@t.test', null])).customer
check('two customers registered with distinct codes', custA.id !== custB.id)

// staff user assigned to BR1 and acting as cashier
await db.exec(`insert into auth.users(id,email,email_confirmed_at) values ('eeeeeeee-0000-4000-8000-000000000005','c@t.test',now())`)
await db.query(`insert into public.users(auth_user_id, full_name, email, username, role) values ('eeeeeeee-0000-4000-8000-000000000005','Cash','c@t.test','cash1','cashier')`)
await db.query(`insert into public.user_branches(user_id, branch_id) select id, $1 from public.users where username='cash1'`, [BR1])
await call('eeeeeeee-0000-4000-8000-000000000005', 'issue_stamp($1,$2,$3,$4,$5,$6)', [custA.id, BR1, 'R-A1', 100, null, 'ka1'])
await call('eeeeeeee-0000-4000-8000-000000000005', 'issue_stamp($1,$2,$3,$4,$5,$6)', [custB.id, BR1, 'R-B1', 100, null, 'kb1'])

const asRole = async (role, uid) => {
  await db.exec(`set role ${role}`)
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid])
}
const q = async (sql) => (await db.query(sql)).rows
const blocked = async (label, sql) => {
  try { const r = await db.query(sql); check(label + ' (0 rows affected)', (r.affectedRows ?? 0) === 0, 'affectedRows=' + r.affectedRows) }
  catch (e) { check(label + ' (' + e.message.split('\n')[0].slice(0, 60) + ')', true) }
}
const denied = async (label, sql) => {
  try { await db.query(sql); check(label, false, 'statement succeeded') }
  catch (e) { check(label + ' (' + e.message.split('\n')[0].slice(0, 60) + ')', true) }
}

// ---- customer A cannot see customer B's data
await asRole('authenticated', U1)
const seenCustomers = await q('select id from public.customers')
check('RLS: customer sees only own customers row', seenCustomers.length === 1 && seenCustomers[0].id === custA.id, JSON.stringify(seenCustomers))
const seenTx = await q('select customer_id from public.transactions')
check('RLS: customer sees only own transactions', seenTx.length === 1 && seenTx.every((r) => r.customer_id === custA.id), JSON.stringify(seenTx))
const seenStaff = await q('select * from public.users')
check('RLS: customer cannot read staff users table', seenStaff.length === 0, JSON.stringify(seenStaff).slice(0, 120))
const seenBranches = await q('select id from public.branches')
check('RLS: customer can read branches (public catalogue)', seenBranches.length >= 2, seenBranches.length)
const seenAudit = await q('select * from public.audit_logs')
check('RLS: customer cannot read audit logs', seenAudit.length === 0, seenAudit.length)
const seenProg = await q('select id from public.loyalty_programs')
check('RLS: customer can read the active program', seenProg.length === 1, seenProg.length)
const seenLoyalty = await q('select customer_id from public.customer_loyalty')
check('RLS: customer sees only own loyalty row', seenLoyalty.length === 1 && seenLoyalty[0].customer_id === custA.id, JSON.stringify(seenLoyalty))

await blocked('RLS: customer cannot UPDATE own loyalty balance', `update public.customer_loyalty set current_stamp_balance = 99 where customer_id = '${custA.id}'`)
await denied('RLS: customer cannot INSERT transactions', `insert into public.transactions(customer_id, branch_id, transaction_reference, cashier_id) values ('${custA.id}','${BR1}','X1', null)`)
await blocked('RLS: customer cannot DELETE own customer row', `delete from public.customers where id = '${custA.id}'`)
await denied('RLS: customer cannot write audit_logs', `insert into public.audit_logs(actor_type, action) values ('customer','FAKE')`)
const afterUpdate = (await db.query(`select 1`)).rows
await db.exec('reset role')
const balA = (await q(`select current_stamp_balance from public.customer_loyalty where customer_id='${custA.id}'`))[0].current_stamp_balance
check('RLS: stamp balance unchanged after blocked update', balA === 1, String(balA))

// ---- customer cannot escalate via RPC
await asRole('authenticated', U1)
const escalations = [
  ['issue_stamp', `select public.issue_stamp('${custA.id}','${BR1}','R-H',1,null,'h1')`],
  ['admin_get_dashboard', 'select public.admin_get_dashboard()'],
  ['admin_list_staff', 'select public.admin_list_staff()'],
  ['admin_list_audit', "select public.admin_list_audit(10,0,null)"],
  ['expire_vouchers', 'select public.expire_vouchers()'],
  ['enqueue_voucher_expiry_reminders', 'select public.enqueue_voucher_expiry_reminders(3)'],
]
for (const [name, sql] of escalations) await denied(`RPC denies customer: ${name}`, sql)

// ---- anon sees nothing
await asRole('anon', '')
const anonC = await q('select * from public.customers')
check('RLS: anon sees no customers', anonC.length === 0, anonC.length)
await denied('RPC denies anon: get_my_dashboard', 'select public.get_my_dashboard()')

console.log(`\nRLS: ${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
await db.close()
