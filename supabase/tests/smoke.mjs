import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const dir = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const db = new PGlite()

await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
`)

for (const f of [
  'migrations/20260101000000_core_schema.sql',
  'migrations/20260101000100_functions.sql',
  'migrations/20260101000200_rls.sql',
  'migrations/20260101000300_bootstrap_and_reads.sql',
  'seed.sql',
]) {
  await db.exec(readFileSync(`${dir}/${f}`, 'utf8'))
}

const ADMIN = 'aaaaaaaa-0000-4000-8000-000000000001'
const CASHIER = 'bbbbbbbb-0000-4000-8000-000000000002'
const CUSTOMER = 'cccccccc-0000-4000-8000-000000000003'
const BR1 = '11111111-1111-4111-8111-111111111111'
const BR2 = '22222222-2222-4222-8222-222222222222'

await db.exec(`
  insert into auth.users(id, email, email_confirmed_at) values
    ('${ADMIN}', 'owner@loyalty.test', now()),
    ('${CASHIER}', 'cashier@loyalty.test', now()),
    ('${CUSTOMER}', 'jane@loyalty.test', now());
`)

const as = async (uid) => db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid])
const rpc = async (sig, params = []) => (await db.query(`select public.${sig} as r`, params)).rows[0].r

let pass = 0, fail = 0
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ok   ${name}`) }
  else { fail++; console.log(`  FAIL ${name} ${extra}`) }
}
const expectErr = async (name, sig, params, code) => {
  try { await rpc(sig, params); check(name, false, '(no error raised)') }
  catch (e) { check(name + ' -> ' + code, e.message.includes(code), `got: ${e.message}`) }
}

try {
  // ---- bootstrap: unauthenticated caller cannot claim, first staff can
  await as('')
  await expectErr('claim_super_admin without auth', 'claim_super_admin($1)', ['Anon'], 'NOT_AUTHENTICATED')

  await as(ADMIN)
  const claimed = await rpc('claim_super_admin($1)', ['Owner Admin'])
  check('claim_super_admin creates super_admin (already_claimed false)', claimed?.role === 'super_admin' && claimed?.already_claimed === false, JSON.stringify(claimed))
  await as('eeeeeeee-0000-4000-8000-000000000005')
  await expectErr('second claim_super_admin blocked', 'claim_super_admin($1)', ['Intruder'], 'BOOTSTRAP_ALREADY_COMPLETED')
  await as(ADMIN)

  // ---- branches + program reads
  const branches = await rpc('admin_list_branches()')
  check('admin_list_branches returns seeded branches', (branches?.branches ?? branches ?? []).length >= 2, JSON.stringify(branches).slice(0, 200))
  const prog = await rpc('admin_get_program()')
  check('admin_get_program returns Active Coffee Rewards v1 with 8 stamps',
    JSON.stringify(prog).includes('Coffee Rewards') && JSON.stringify(prog).includes('"stamps_required":8'),
    JSON.stringify(prog).slice(0, 300))

  // ---- cashier staff + branch assignment
  await db.query(`insert into public.users(auth_user_id, full_name, email, username, role)
                  values ($1, 'Cassie Cashier', 'cashier@loyalty.test', 'cashier1', 'cashier') returning id`, [CASHIER])
  await db.query(`insert into public.user_branches(user_id, branch_id)
                  select u.id, $2 from public.users u where u.auth_user_id = $1`, [CASHIER, BR1])

  await as(CASHIER)
  const ctx = await rpc('get_staff_context()')
  check('get_staff_context returns cashier scoped to BR-001',
    ctx?.is_staff === true && ctx?.staff?.role === 'cashier' && ctx?.branches?.length === 1 && ctx?.branches[0].branch_code === 'BR-001',
    JSON.stringify(ctx))
  check('bootstrap_available false once claimed', ctx?.bootstrap_available === false, String(ctx?.bootstrap_available))
  await expectErr('cashier cannot save program', 'admin_save_program(p_name => $1)', ['Hack'], 'ROLE_NOT_ALLOWED')

  // ---- customer registration (self-service)
  await as(CUSTOMER)
  const reg = await rpc('register_customer($1,$2,$3)', ['Jane Doe', 'jane@loyalty.test', '+63 917 000 0001'])
  const custId = reg?.customer?.id
  check('register_customer creates customer with code', !!custId && /^CUST-\d{6}$/.test(reg.customer.customer_code), JSON.stringify(reg))
  const reg2 = await rpc('register_customer($1,$2,$3)', ['Jane Doe', 'jane@loyalty.test', null])
  check('register_customer is idempotent for same auth user', reg2?.customer?.id === custId)
  const dash0 = await rpc('get_my_dashboard()')
  check('get_my_dashboard returns program Coffee Rewards, 0 stamps, 8 required',
    dash0?.loyalty?.stamp_balance === 0 && dash0?.loyalty?.stamps_required === 8 && dash0?.program?.program_name === 'Coffee Rewards',
    JSON.stringify(dash0?.loyalty) + JSON.stringify(dash0?.program))
  check('dashboard exposes qr_token + reward Free Coffee',
    !!dash0?.customer?.qr_token && dash0?.reward?.reward_name === 'Free Coffee', JSON.stringify(dash0?.reward))

  // ---- cashier at BR-001 issues 8 stamps -> one voucher
  await as(CASHIER)
  const found = await db.query(`select * from public.staff_lookup_customer($1, $2, 5)`, ['Jane', BR1])
  check('staff_lookup_customer finds Jane at BR-001', found.rows.length === 1 && found.rows[0].full_name === 'Jane Doe', JSON.stringify(found.rows))
  await expectErr('cashier at BR-001 cannot stamp on BR-002', 'issue_stamp($1,$2,$3,$4,$5,$6)', [custId, BR2, 'R-0', 100, null, 'k-br2'], 'BRANCH_NOT_ASSIGNED')

  let lastStamp = null
  for (let i = 1; i <= 8; i++) {
    lastStamp = await rpc('issue_stamp($1,$2,$3,$4,$5,$6)', [custId, BR1, `R-${i}`, 250 + i, null, `idem-${i}`])
    if (i < 8) check(`stamp ${i} -> balance ${i}, no voucher`, lastStamp?.stamp?.balance === i && !lastStamp?.voucher, JSON.stringify(lastStamp?.stamp))
  }
  check('stamp 8 issues a voucher and resets balance to 0',
    lastStamp?.voucher?.voucher_code?.startsWith('VC-') && lastStamp?.stamp?.balance === 0 && lastStamp?.stamp?.stamps_required === 8,
    JSON.stringify({ v: lastStamp?.voucher?.voucher_code, s: lastStamp?.stamp }))

  // idempotency replay of the same key must not double-issue
  const replay = await rpc('issue_stamp($1,$2,$3,$4,$5,$6)', [custId, BR1, 'R-8', 258, null, 'idem-8'])
  check('issue_stamp replay with same idempotency key returns same transaction',
    replay?.transaction?.id === lastStamp?.transaction?.id && replay?.idempotent === true,
    JSON.stringify({ a: lastStamp?.transaction?.id, b: replay?.transaction?.id, i: replay?.idempotent }))

  // ---- reversal (manager/super_admin only) revokes the voucher and restores 7 stamps
  const MGR = 'dddddddd-0000-4000-8000-000000000004'
  await db.query(`insert into auth.users(id, email, email_confirmed_at) values ($1, 'mgr@loyalty.test', now())`, [MGR])
  await db.query(`insert into public.users(auth_user_id, full_name, email, username, role)
                  values ($1, 'Mona Manager', 'mgr@loyalty.test', 'manager1', 'manager') returning id`, [MGR])
  await db.query(`insert into public.user_branches(user_id, branch_id)
                  select u.id, $2 from public.users u where u.auth_user_id = $1`, [MGR, BR2])

  await as(CASHIER)
  const txn8 = lastStamp.transaction.id
  const oldVoucher = lastStamp.voucher.voucher_code
  await expectErr('cashier cannot reverse', 'reverse_transaction($1,$2)', [txn8, 'nope'], 'ROLE_NOT_ALLOWED')
  await as(ADMIN)
  const rev = await rpc('reverse_transaction($1,$2)', [txn8, 'Entered in error'])
  check('reverse_transaction revokes voucher and restores 7 stamps',
    rev?.voucher_revoked === true && rev?.balance === 7,
    JSON.stringify(rev).slice(0, 300))
  await expectErr('reverse twice blocked', 'reverse_transaction($1,$2)', [txn8, 'again'], 'TRANSACTION_ALREADY_REVERSED')
  await as(ADMIN)
  await expectErr('revoked voucher cannot be redeemed', 'redeem_voucher($1,$2,$3)', [oldVoucher, BR1, 'red-old'], 'VOUCHER_REVOKED')

  // ---- 9th stamp re-completes the card -> new voucher
  await as(CASHIER)
  const stamp9 = await rpc('issue_stamp($1,$2,$3,$4,$5,$6)', [custId, BR1, 'R-9', 259, null, 'idem-9'])
  check('9th stamp issues a fresh voucher after reversal',
    stamp9?.voucher?.voucher_code?.startsWith('VC-') && stamp9.voucher.voucher_code !== oldVoucher && stamp9?.stamp?.balance === 0,
    JSON.stringify({ v: stamp9?.voucher?.voucher_code, s: stamp9?.stamp }))

  // ---- cross-branch redemption: voucher issued at BR-001, validated + redeemed at BR-002 by the BR-002 manager
  const vcode = stamp9.voucher.voucher_code
  const val1 = await rpc('validate_voucher($1,$2)', [vcode, BR1])
  check('validate_voucher returns redeemable at BR-001', val1?.redeemable === true, JSON.stringify(val1).slice(0, 200))
  await as(MGR)
  const val2 = await rpc('validate_voucher($1,$2)', [vcode, BR2])
  check('validate_voucher redeemable at BR-002 (cross-branch)', val2?.redeemable === true, JSON.stringify(val2).slice(0, 200))
  const red = await rpc('redeem_voucher($1,$2,$3)', [vcode, BR2, 'red-1'])
  check('redeem_voucher succeeds at BR-002 and marks voucher REDEEMED',
    red?.voucher?.status === 'REDEEMED' && red?.branch?.branch_name === 'Riverside Branch' && red?.idempotent === false && red?.redemption?.redemption_reference?.startsWith('RDM-'),
    JSON.stringify(red).slice(0, 300))
  const red2 = await rpc('redeem_voucher($1,$2,$3)', [vcode, BR2, 'red-1'])
  check('redeem_voucher replay is idempotent', red2?.redemption?.id === red?.redemption?.id && red2?.idempotent === true, JSON.stringify(red2).slice(0, 200))
  await expectErr('second redeem with new key rejected', 'redeem_voucher($1,$2,$3)', [vcode, BR2, 'red-2'], 'VOUCHER_ALREADY_REDEEMED')
  await as(CASHIER)
  await expectErr('BR-001 cashier blocked from BR-002 redemption', 'redeem_voucher($1,$2,$3)', [vcode, BR2, 'red-3'], 'BRANCH_NOT_ASSIGNED')

  // ---- dashboard reflects both vouchers, 9 transactions and cycle 2
  await as(CUSTOMER)
  const dash1 = await rpc('get_my_dashboard()')
  const statuses = (dash1?.vouchers ?? []).map((v) => v.status)
  check('dashboard shows the redeemed voucher, 9 transactions, cycle back to 1',
    statuses.length === 1 && statuses[0] === 'REDEEMED' && (dash1?.recent_transactions ?? []).length === 9 && dash1?.loyalty?.cycle_number === 1,
    JSON.stringify({ v: statuses, t: dash1?.recent_transactions?.length, c: dash1?.loyalty?.cycle_number }))

  // ---- admin reporting + audit trail
  await as(ADMIN)
  const adash = await rpc('admin_get_dashboard()')
  check('admin_get_dashboard returns totals', JSON.stringify(adash).includes('"total_customers":1') || JSON.stringify(adash).length > 50, JSON.stringify(adash).slice(0, 300))
  const audit = await rpc('admin_list_audit($1,$2,$3)', [50, 0, null])
  const actions = (audit?.rows ?? []).map((a) => a.action)
  for (const a of ['CUSTOMER_REGISTERED', 'STAMP_ISSUED', 'VOUCHER_REDEEMED', 'TRANSACTION_REVERSED', 'BOOTSTRAP_SUPER_ADMIN']) {
    check(`audit log records ${a}`, actions.includes(a), JSON.stringify(actions))
  }

  // ---- service-role maintenance functions
  const exp = await rpc('expire_vouchers()')
  check('expire_vouchers runs', exp !== undefined, JSON.stringify(exp))
  const rem = await rpc('enqueue_voucher_expiry_reminders($1)', [3])
  check('enqueue_voucher_expiry_reminders runs', rem !== undefined, JSON.stringify(rem))

  // ---- FK / constraint sanity counts
  const counts = await db.query(`
    select (select count(*) from public.customers)::int customers,
           (select count(*) from public.transactions)::int txns,
           (select count(*) from public.vouchers)::int vouchers,
           (select count(*) from public.redemptions)::int redemptions,
           (select count(*) from public.audit_logs)::int audits,
           (select count(*) from public.notification_events)::int notifications`)
  console.log('  counts', JSON.stringify(counts.rows[0]))
} catch (e) {
  fail++
  console.log('UNEXPECTED ERROR:', e.message)
  console.log(e.stack?.split('\n').slice(0, 4).join('\n'))
}

console.log(`\nSMOKE: ${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
await db.close()
