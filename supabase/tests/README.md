# Database tests (offline)

`smoke.mjs` and `rls.mjs` load every file in `supabase/migrations/` plus `supabase/seed.sql`
into an in-process Postgres (PGlite) with a stubbed `auth` schema, then exercise the RPCs
end to end: bootstrap, staff/branch scoping, stamping, voucher issue, reversal,
cross-branch redemption, idempotency, audit trail and notification outbox — and the RLS
policies as the `authenticated` and `anon` roles.

```bash
cd supabase/tests
npm install          # installs @electric-sql/pglite only
npm test             # smoke.mjs + rls.mjs
```

These are development checks, not a replacement for applying migrations to a real
Supabase project (`npx supabase db push`). PGlite is single-session Postgres without the
`auth`/`storage` schemas, so the harness creates minimal `auth.users` / `auth.uid()` /
`auth.jwt()` stubs.
