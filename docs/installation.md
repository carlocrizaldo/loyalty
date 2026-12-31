# Local installation

## Prerequisites

- Node.js 22+ and npm 10+ (Node 22.23.1 / npm 10.9.8 tested)
- A Supabase project (see [supabase-setup.md](supabase-setup.md)) — or the
  Supabase CLI + Docker for a fully local Supabase stack
- Git

## Steps

```bash
git clone git@github.com:<owner>/loyalty.git
cd loyalty
npm install
cp .env.example .env
```

Edit `.env`:

```dotenv
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<anon / publishable key>
VITE_VAPID_PUBLIC_KEY=<public VAPID key, if push is enabled>
VITE_BASE=/loyalty/
```

Only these public values belong in `.env`. The service-role key, VAPID private
key and SMTP password are configured in Supabase, never here.

```bash
npm run dev        # http://localhost:5173/loyalty/
```

## Checks

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (flat config, ignores `supabase/functions`) |
| `npm test` | Vitest unit tests (`src/lib/__tests__`) |
| `cd supabase/tests && npm install && npm test` | Offline Postgres check of migrations + seed (PGlite): RPC smoke test + RLS |
| `npm run build` | Typecheck + production build into `dist/` |
| `npm run preview` | Serve `dist/` locally (needed to test the service worker) |
| `npm run icons` | Regenerate `public/icons/*` + `public/favicon.svg` |

## First run without a backend

If `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` are missing the app
does not crash: `main.tsx` renders a setup screen listing the missing
variables.

## Local Supabase (optional)

With Docker Desktop running:

```bash
npx supabase start          # applies migrations + seed.sql (config.toml)
npx supabase status         # prints API URL and anon key for .env
npx supabase functions serve notification-dispatch --no-verify-jwt --env-file supabase/functions/.env
```

For a local stack use `VITE_SUPABASE_URL=http://127.0.0.1:54321` and the local
anon key, and set `site_url`/redirect URLs in `supabase/config.toml` (already
pointed at `http://localhost:5173/loyalty/`).
