# Supabase setup

## 1. Create the project

1. Create a project in the Supabase dashboard (Free plan is fine for
   development; Pro is recommended for production).
2. Note the **project ref**, the **Project URL**, the **anon/publishable key**
   and (server-side only) the **service_role key** and **database password**.
3. Check current pricing/quotas before going live: Free projects pause after
   inactivity and have limited backup retention.

## 2. Push the schema

Migrations are ordered:

| File | Contents |
| --- | --- |
| `20260101000000_core_schema.sql` | Extensions, sequences, 18 tables, indexes, triggers |
| `20260101000100_functions.sql` | 32 `SECURITY DEFINER` RPCs, grants |
| `20260101000200_rls.sql` | `enable row level security` + SELECT-only policies, helper predicates |
| `20260101000300_bootstrap_and_reads.sql` | `claim_super_admin`, `get_staff_context`, admin read models |
| `seed.sql` | Two branches, program + version + reward. No staff users. |

With the CLI logged in (`npx supabase login` or `SUPABASE_ACCESS_TOKEN`):

```bash
npx supabase link --project-ref <ref>
npx supabase db push                 # applies migrations/
npx supabase db execute --file supabase/seed.sql   # dev/staging only
```

Alternatively, open the SQL editor and run the four migration files in order,
then `seed.sql` in the SQL editor.

### Offline check before pushing (recommended)

`supabase/tests` loads all four migrations + `seed.sql` into an in-process
Postgres (PGlite) with stubbed `auth` helpers and runs the RPCs end to end
(stamping, voucher issue, reversal, cross-branch redemption, idempotency,
audit trail) plus the RLS policies as `authenticated` / `anon`:

```bash
cd supabase/tests && npm install && npm test
```

PGlite is not the hosted engine — always `npx supabase db push` afterwards —
but it catches SQL syntax, `create function` signature, grant and policy
mistakes in seconds without touching the project.

## 3. Auth settings (Dashboard → Authentication → Providers / URL Configuration)

- **Email** provider: enabled. **Confirm email**: enabled (required).
- **Site URL**: `https://<owner>.github.io/loyalty/`
- **Redirect URLs**: add
  - `https://<owner>.github.io/loyalty/**`
  - `http://localhost:5173/loyalty/**` (local dev)
- **Phone**: off. **Anonymous sign-ins**: off.
- Minimum password length: 8 or more.

The signup flow stores pending profile details and sends the user to
`/loyalty/setup` after confirmation, which calls `register_customer` to create
the `public.customers` row.

## 4. Transactional email (recommended for production)

The built-in Supabase mailer is rate-limited and meant for testing. For real
customer volume configure **custom SMTP** (Authentication → Emails → SMTP
Settings), e.g.:

| Field | Example |
| --- | --- |
| Host | `smtp.office365.com` (or your provider) |
| Port | `587` |
| User / Password | provider credentials (stored in Supabase only) |
| Sender email / name | `no-reply@yourdomain.com` / brand name |

Then raise the auth email rate limit under Authentication → Rate Limits.

## 5. First administrator

1. Deploy the frontend (locally or on Pages) and open `/signup`.
2. Create the account and confirm the email.
3. At `/setup` the app calls `get_staff_context`; while no active
   `super_admin` exists it reports `bootstrap_available = true` and shows
   **Claim super admin** — this runs `claim_super_admin(name)` and creates the
   `staff` row for the signed-in user.
4. After that, the button disappears; further staff are created from
   **Admin → Staff** (Edge Function `admin-create-staff`, service-role user
   creation, super_admin only).

## 6. Edge Functions

```bash
npx supabase functions deploy admin-create-staff --no-verify-jwt
npx supabase functions deploy notification-dispatch --no-verify-jwt
```

Both are deployed with JWT verification disabled at the gateway because they
authenticate callers themselves:

- `admin-create-staff` validates the caller's JWT and requires the
  `super_admin` role.
- `notification-dispatch` is a scheduled job; protect it with a shared secret
  header (`NOTIFICATION_DISPATCH_SECRET`) if you expose it.

Function secrets (Dashboard → Edge Functions → Secrets, or
`npx supabase secrets set KEY=value`):

| Secret | Used by |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Injected automatically by Supabase |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `notification-dispatch` (Web Push) |
| `NOTIFICATION_DISPATCH_SECRET` | Optional shared header check |

Never put these values in `.env`, workflow files or the repository.

## 7. Schedule notification dispatch

Create a cron job (Dashboard → Integrations → Cron, or SQL `cron.schedule`)
that runs every minute:

```sql
select cron.schedule(
  'notification-dispatch',
  '* * * * *',
  $$
    select net.http_post(
      url := 'https://<ref>.supabase.co/functions/v1/notification-dispatch',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-dispatch-secret', '<shared secret>'
      ),
      body := '{}'::jsonb
    );
  $$
);
```

Each run is idempotent: it expires overdue vouchers, enqueues expiry reminders
3 days ahead, then claims up to 100 PENDING events and delivers them
(`MAX_ATTEMPTS = 3`).

## 8. Verify

- `select * from branches;` → 2 seeded branches.
- `select * from loyalty_program_versions order by version_number desc limit 1;` → v1.
- Sign up as a customer → `customers` row exists, `customer_loyalty` row exists.
- Claim super admin → `staff` row with role `super_admin`.
