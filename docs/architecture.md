# Architecture

## Components

```
PWA (GitHub Pages, static)
  ├─ Supabase JS client (anon key, PKCE, session in localStorage)
  │    ├─ Auth: signUp / signInWithPassword / resetPasswordForEmail
  │    └─ RPC: rpc('<fn>', args)  →  SECURITY DEFINER functions
  └─ Edge Functions (supabase.functions.invoke)
       ├─ admin-create-staff     (super_admin only, service role user creation)
       └─ notification-dispatch  (scheduled: expire vouchers, send web push)

Supabase
  ├─ PostgreSQL 17 + RLS (SELECT-only policies on every public table)
  ├─ Auth (email + password, confirmation required)
  └─ Cron → notification-dispatch (every minute)
```

## Data model

| Table | Purpose |
| --- | --- |
| `branches` | Branch master (`BR-001`…), active/inactive |
| `staff` | Portal users, 1:1 with `auth.users`; roles `super_admin`, `manager`, `cashier` |
| `staff_branches` | Branch assignments (cashiers/managers); `super_admin` is global |
| `customers` | Customer profile, `customer_code`, `qr_token`, status, notification prefs |
| `customer_loyalty` | Current stamp balance per customer per program version |
| `loyalty_programs`, `loyalty_program_versions`, `rewards` | Versioned program definition (stamps required, validity days, reward) |
| `transactions` | One stamp-earning purchase; unique receipt per branch per day, idempotency key |
| `vouchers` | Issued reward voucher with `qr_token`, status, expiry, `issued_by_transaction_id` |
| `redemptions` | Voucher redemption record at a branch, idempotency key |
| `stamp_ledger` | Append-only stamp movements (earned, reversed, adjusted, redeemed) |
| `notification_events` | Outbox consumed by `notification-dispatch` |
| `push_subscriptions` | Web Push endpoints per customer |
| `audit_logs` | Every privileged action with actor, branch, before/after payload |

## Design rules

1. **All writes go through RPCs.** Tables have RLS with SELECT policies only;
   `authenticated` has no INSERT/UPDATE/DELETE grants on them. Mutations are
   `SECURITY DEFINER` functions that call `rpc_staff(...)` to verify role and
   branch scope, then `write_audit(...)`.
2. **Human-readable identifiers** — `customer_code`, `transaction_ref`,
   `redemption_ref` come from sequences; `qr_token` is a dash-free random UUID.
3. **Idempotency** — `issue_stamp`, `redeem_voucher` and reversal accept an
   idempotency key; the cashier UI creates a fresh key per attempt
   (`newIdempotencyKey()`).
4. **Program versioning** — editing the program creates a new
   `loyalty_program_versions` row so stamps earned under the old version settle
   under the old rules.
5. **Voucher ↔ transaction link** — `vouchers.issued_by_transaction_id` lets a
   reversal revoke exactly the voucher produced by the reversed stamp.
6. **Notifications are an outbox** — RPCs insert `notification_events` rows;
   the scheduled `notification-dispatch` function claims PENDING rows
   (`MAX_ATTEMPTS = 3`, batch 100), sends Web Push, marks SENT/FAILED. It also
   expires overdue vouchers and enqueues expiry reminders 3 days ahead.
7. **Branch scoping in the UI** — `useSelectedBranch()` reads the staff
   context's branches, remembers the last choice in `localStorage`, and every
   cashier call sends an explicit `branch_id` that the RPC re-validates.
8. **Code splitting** — admin pages are `React.lazy` chunks; `html5-qrcode` is
   imported on demand inside `QrScanner`, so customer devices never download
   the scanner or charts.

## Error handling

Database functions raise with machine-readable codes
(`RAISE EXCEPTION 'VOUCHER_EXPIRED'`), optionally with `CODE: detail`.
`errorCode()` / `friendlyError()` in `src/lib/errors.ts` map them to text the
UI shows in alerts; unknown codes fall back to the raw message.

## PWA

`vite-plugin-pwa` builds `src/sw.ts` in `injectManifest` mode: precache of the
build output plus a network-first navigation handler falling back to the cached
`index.html`. The service worker is registered only in production builds,
scoped to `BASE_URL`. Deep links work on refresh thanks to the SW and the
`404.html` copy of `index.html` written by the deploy workflow.
