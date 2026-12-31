# OAuth providers (optional)

The application ships with **email + password** authentication. OAuth is
optional; this guide covers enabling a provider in Supabase and what the
frontend needs if you want social sign-in.

## Enabling a provider in Supabase

1. Create an OAuth app with the provider (Google, Facebook, …) for your
   production domain.
2. Set the **authorized redirect URI** to
   `https://<project-ref>.supabase.co/auth/v1/callback`.
3. In Supabase → Authentication → Providers, enable the provider and paste the
   client ID and client secret. Secrets stay in Supabase.
4. Add your app URLs to Authentication → URL Configuration → Redirect URLs
   (`https://<owner>.github.io/loyalty/**`, `http://localhost:5173/loyalty/**`).

## Adding a button to the frontend

`src/lib/supabase.ts` already creates the client with `flowType: 'pkce'`, so
the redirect flow works with the static site:

```ts
const { error } = await supabase.auth.signInWithOAuth({
  provider: 'google',
  options: { redirectTo: `${window.location.origin}${appBase}` },
})
```

Place it in `src/pages/auth/AuthPages.tsx` (login and signup). After the
redirect back, `AuthContext` resolves the session as usual: a first-time OAuth
user has no `customers` row yet, so the app routes to `/setup`
(`needs_profile`) where `register_customer` creates the profile.

## What to verify

- The provider returns to `/loyalty/` and the session survives a refresh.
- A new OAuth user lands on `/setup`, completes their name/phone, then reaches
  `/customer/dashboard`.
- `staff` accounts must never be auto-provisioned from OAuth; staff creation
  stays restricted to the `admin-create-staff` Edge Function.
