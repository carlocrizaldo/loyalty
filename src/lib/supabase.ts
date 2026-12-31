import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const publishableKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim()

export const isBackendConfigured = Boolean(url && publishableKey)

if (!isBackendConfigured) {
  // The app still renders a clear setup screen instead of crashing.
  console.error(
    'Supabase is not configured. Copy .env.example to .env and set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.',
  )
}

export const supabase: SupabaseClient = createClient(
  url || 'http://127.0.0.1:54321',
  publishableKey || 'public-anon-key-not-configured',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
      storageKey: 'coffee-rewards-auth',
    },
  },
)

export const vapidPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim() ?? ''

export const appBase = (import.meta.env.BASE_URL || '/loyalty/').replace(/\/$/, '')
