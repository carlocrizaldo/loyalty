# Digital Loyalty System

Multi-branch digital stamp-card loyalty platform: a customer PWA, a cashier
portal and an administration portal on one React frontend, backed by Supabase
(PostgreSQL + Auth + RLS + Edge Functions).

## Portals

| Portal | Route | Who |
| --- | --- | --- |
| Customer PWA | `/loyalty/customer/*` | Registered customers (installable, push notifications) |
| Cashier | `/loyalty/cashier/*` | `cashier` role: issue stamps, validate/redeem voucher QR codes |
| Administration | `/loyalty/admin/*` | `manager`, `super_admin`: dashboard, customers, vouchers, program, staff, branches, audit |

## Stack

- **Frontend** — Vite 6, React 18, TypeScript, Tailwind CSS, React Router (SPA,
  `basename` = `VITE_BASE`), `vite-plugin-pwa` (injectManifest service worker),
  Recharts, `html5-qrcode` (lazy-loaded), `qrcode`, `web-push`.
- **Backend** — Supabase: PostgreSQL 17, Auth (email + password), Row Level
  Security on every `public` table, `SECURITY DEFINER` RPCs for every mutation,
  two Edge Functions (`admin-create-staff`, `notification-dispatch`).
- **Hosting** — static build on GitHub Pages; backend deployed separately with
  the Supabase CLI or the manual `Deploy backend to Supabase` workflow.

## Repository layout

```
src/                  React app (pages/, components/, lib/, context/, hooks/)
public/icons/         Generated PWA icons (npm run icons)
scripts/              generate-icons.mjs (dependency-free PNG generator)
supabase/migrations/  Ordered SQL migrations (schema, functions, RLS, reads)
supabase/functions/   Edge Functions (Deno)
supabase/seed.sql     Dev seed: two branches, program, reward (no staff users)
.github/workflows/    ci.yml, deploy.yml (Pages), supabase.yml (manual backend)
docs/                 Setup, deployment, push, OAuth, backup guides
```

## Quick start

```bash
npm install
cp .env.example .env        # fill VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev                 # http://localhost:5173/loyalty/
```

The backend must exist first — see [docs/supabase-setup.md](docs/supabase-setup.md).
Without env vars the app renders a setup screen instead of crashing.

Scripts: `dev`, `build`, `preview`, `typecheck`, `lint`, `test`, `icons`.

## Documentation

- [Architecture and data model](docs/architecture.md)
- [Local installation](docs/installation.md)
- [Supabase setup (schema, auth, SMTP, seed, bootstrap)](docs/supabase-setup.md)
- [OAuth providers](docs/oauth-setup.md)
- [Push notifications](docs/push-notifications.md)
- [Production deployment](docs/production-deployment.md)
- [Backup and recovery](docs/backup-and-recovery.md)

## Security ground rules

- Secrets never live in the repository. Browser config is limited to the
  publishable anon key and the VAPID **public** key.
- The service-role key, VAPID private key and SMTP credentials live only in
  Supabase Edge Function secrets / Supabase dashboard settings.
- No `public` table accepts client writes: RLS is enabled with SELECT-only
  policies and every mutation runs through a `SECURITY DEFINER` RPC that
  re-checks the caller's role and branch assignment.
- The static frontend workflow never touches the database; backend deployment
  is a separate, manually approved workflow.
