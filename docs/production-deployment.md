# Production deployment

Two independent pipelines. The Pages workflow only publishes static files;
database changes go through the manual Supabase workflow or the CLI.

## 1. Repositories and Pages

1. The repository is `carlocrizaldo/loyalty`; production is served at
   `https://loyalty.droolymacaroni.com` (custom domain, `CNAME` on the
   `gh-pages` branch).
2. **Settings → Pages → Build and deployment**: Source = **GitHub Actions**.
3. **Settings → Environments**: create `github-pages` (auto-created on first
   run) and `production`; add required reviewers to `production` so backend
   deploys need approval.
4. **Settings → Secrets and variables → Actions → Variables** (these are not
   secrets, they are compiled into the public bundle):

   | Variable | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | anon/publishable key |
   | `VITE_VAPID_PUBLIC_KEY` | VAPID public key |
   | `VITE_BASE` | `/` for `loyalty.droolymacaroni.com` (use `/loyalty/` only for an uncustomised project page) |

   **Secrets** (used only by `supabase.yml`): `SUPABASE_ACCESS_TOKEN`,
   `SUPABASE_DB_PASSWORD`.

5. Push to `main` → `.github/workflows/deploy.yml` runs install → lint → test
   → build → upload artifact → deploy. The build itself copies `dist/index.html`
   to `dist/404.html` (vite plugin `spa-fallback`) so deep links such as
   `/customer/dashboard` resolve on refresh with the current bundle; the service
   worker keeps the same fallback offline.

   For a manual local build, create a git-ignored `.env.local` with
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_VAPID_PUBLIC_KEY`
   — without them the bundle bakes in empty values and the app shows
   "Backend not configured". Never commit it.
6. Pull requests run `.github/workflows/ci.yml` (lint, typecheck, test, build)
   without deploying.

## 2. Backend deployment

From the Actions tab run **Deploy backend to Supabase** (`workflow_dispatch`):
inputs `project_ref`, `deploy_functions`, optional `apply_seed` (dev only).
It links the project, prints `supabase migration list`, runs `db push`,
optionally seeds, and deploys both Edge Functions.

Or locally:

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push
npx supabase functions deploy admin-create-staff --no-verify-jwt
npx supabase functions deploy notification-dispatch --no-verify-jwt
```

Never run migrations or deploy functions from the Pages workflow, and never
commit the service-role key or database password.

## 3. Supabase production checklist

- Upgrade to **Pro** (or higher) for production: no inactivity pausing, longer
  backup retention, larger database.
- Authentication → URL Configuration: production Site URL and redirect URLs;
  localhost URLs removed if not needed.
- Custom SMTP configured and auth rate limits raised; email confirmation on.
- Function secrets set: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT`, `NOTIFICATION_DISPATCH_SECRET` (if used).
- Cron job for `notification-dispatch` every minute (see supabase-setup.md).
- Confirm migrations applied: run `npx supabase migration list` — local and
  remote columns match.

## 4. Post-deploy verification

1. Open `https://<owner>.github.io/loyalty/` — landing page renders.
2. Sign up a customer, confirm email, complete `/setup`.
3. Claim super admin at `/setup` (first staff only) — or, if the project is
   already bootstrapped, create staff from Admin → Staff.
4. Admin → Program: stamps required, reward, validity days, branches.
5. Cashier: search the customer by code/name/phone, issue a stamp with a
   unique receipt reference; repeat with the same receipt → duplicate is
   rejected; reaching the threshold issues a voucher.
6. Customer dashboard shows the voucher QR; cashier scans/enters it and redeems;
   re-validating shows already redeemed.
7. Refresh `/loyalty/customer/dashboard` directly — it must load (404.html +
   service worker).
8. Admin → Audit log shows the actions with actor and branch.
9. Install the PWA, enable push, confirm an event (e.g. voucher issued) arrives.

## 5. Rollback

- **Frontend**: re-run the failed/older workflow from a known-good commit, or
  revert the commit on `main`.
- **Backend**: migrations are forward-only — ship a fix migration. Use the
  database backups in [backup-and-recovery.md](backup-and-recovery.md) if data
  must be restored.

## 6. Data retention and hygiene

- `audit_logs`, `notification_events` and `stamp_ledger` grow over time.
  Schedule a periodic cleanup in Cron (keep what your policy requires):

```sql
-- Example: drop delivered/failed notifications older than 90 days
delete from notification_events
where status in ('SENT','FAILED','CANCELLED')
  and created_at < now() - interval '90 days';

-- Example: anonymise inactive customers after 24 months
update customers
set full_name = 'Former customer', email = null, phone = null, status = 'INACTIVE'
where status = 'INACTIVE'
  and updated_at < now() - interval '24 months';
```

- Apply your own anonymisation/retention policy before launch; review access
  logs and rotate secrets (service-role key, VAPID keys, SMTP password,
  `SUPABASE_ACCESS_TOKEN`) on staff changes.
