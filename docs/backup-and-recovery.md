# Backup and recovery

GitHub holds source code only. **Source-code backups are not database backups.**
All customer, stamp, voucher and audit data lives in Supabase PostgreSQL and
must be backed up separately.

## Automated backups

| Plan | What Supabase provides |
| --- | --- |
| Free | Limited daily backups; project pauses after inactivity; no PITR |
| Pro | Daily backups with 7-day retention (default), optional PITR add-on |

Check the current retention in Dashboard → Settings → Database → Backups and
match it to your business requirements before launch. Production should run on
Pro or above.

## Recommended strategy

1. **Supabase native backups** — verify daily backups are enabled and note the
   retention window.
2. **Scheduled logical dump (offsite)** — a GitHub Actions workflow or a local
   scheduled task running nightly, stored in a private bucket/repo or encrypted
   archive. Keep the connection string and password in secrets only.

```bash
# Nightly logical dump (run from a machine or a private workflow with secrets)
pg_dump "postgresql://postgres:<db-password>@db.<ref>.supabase.co:5432/postgres?sslmode=require" \
  --format=custom --file="loyalty-$(date +%Y%m%d).dump"
```

Retention suggestion: 7 daily, 4 weekly, 6 monthly. Encrypt offsite copies.

3. **What to include besides SQL**: `.env`/repository variables list, Edge
   Function secrets (`VAPID_*`, SMTP settings), Supabase Auth settings, the
   cron SQL. Store them in a password manager — not in the repo.

## Restore procedures

### Restore a full database (new/clean project)

```bash
createdb -h db.<ref>.supabase.co -U postgres loyalty_restore
pg_restore --clean --if-exists --no-owner \
  -h db.<ref>.supabase.co -U postgres -d loyalty_restore loyalty-YYYYMMDD.dump
```

Then, on a brand-new Supabase project, reapply prerequisites that are not in
the dump (roles/grants, extensions if missing), set Auth URL settings, SMTP,
Function secrets and redeploy functions. If restoring through the dashboard
backup instead, Supabase restores the Postgres database only — **Auth users in
`auth.users` are included in the database**, but Storage objects and Edge
Function secrets are not.

### Point-in-time recovery (PITR)

If PITR is enabled: Dashboard → Settings → Database → Backups → choose a
timestamp and restore to a new project, then repoint `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY` at it and redeploy the frontend.

### Targeted restore of a single record

- Recover the row(s) from a dump into a scratch database and copy only what is
  needed with SQL.
- Prefer corrective RPCs (e.g. `admin_adjust_stamps`, voucher revoke/issue)
  over editing tables directly: they keep `stamp_ledger` and `audit_logs`
  consistent. Direct table edits bypass audit logging.

## Restore testing

Test restores, don't assume them:

1. Quarterly: restore the latest dump into a scratch project.
2. `select count(*)` on `customers`, `transactions`, `vouchers`,
   `redemptions`, `stamp_ledger`, `audit_logs`; compare against the source.
3. Sign in as a customer and as staff in a local build pointed at the scratch
   project; issue one stamp and redeem one voucher.
4. Record the date, backup used, restore duration and any gaps here:

| Date | Backup | Duration | Outcome | Notes |
| --- | --- | --- | --- | --- |
| _pending_ | | | | |

## Recovery runbook (incident)

1. Stop writes if corruption is ongoing (revoke RPC execute or deactivate the
   Pages deployment / pause the project).
2. Identify the last known-good time.
3. Restore to a **new** project (never overwrite blindly).
4. Verify counts and spot-check customers/vouchers.
5. Repoint env vars (repository variables), redeploy frontend, set secrets,
   redeploy functions, recreate cron.
6. Audit `audit_logs` to understand what was lost or duplicated.
