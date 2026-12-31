import * as React from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { api } from '@/lib/api'
import { errorCode } from '@/lib/errors'
import type { MyDashboard, StaffContext, StaffRole } from '@/lib/types'

export type AuthStatus = 'loading' | 'unauthenticated' | 'customer' | 'staff' | 'needs_profile'

interface AuthValue {
  status: AuthStatus
  session: Session | null
  staffContext: StaffContext | null
  dashboard: MyDashboard | null
  role: StaffRole | null
  refresh: () => Promise<AuthStatus>
  signIn: (email: string, password: string) => Promise<AuthStatus>
  signUp: (email: string, password: string) => Promise<{ needsConfirmation: boolean }>
  signOut: () => Promise<void>
  setStaffContext: (ctx: StaffContext) => void
  setDashboard: (d: MyDashboard | null) => void
  setStatus: (s: AuthStatus) => void
}

const AuthContext = React.createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<AuthStatus>('loading')
  const [session, setSession] = React.useState<Session | null>(null)
  const [staffContext, setStaffContext] = React.useState<StaffContext | null>(null)
  const [dashboard, setDashboard] = React.useState<MyDashboard | null>(null)

  const resolve = React.useCallback(async (current: Session | null): Promise<AuthStatus> => {
    if (!current) {
      setStaffContext(null)
      setDashboard(null)
      setStatus('unauthenticated')
      return 'unauthenticated'
    }
    try {
      const ctx = await api.getStaffContext()
      if (ctx.is_staff && ctx.staff) {
        setStaffContext(ctx)
        setDashboard(null)
        setStatus('staff')
        return 'staff'
      }
    } catch {
      // fall through to customer resolution
    }
    try {
      const dash = await api.getMyDashboard()
      setStaffContext(null)
      setDashboard(dash)
      setStatus('customer')
      return 'customer'
    } catch (error) {
      setStaffContext(null)
      setDashboard(null)
      if (errorCode(error) === 'CUSTOMER_PROFILE_REQUIRED') {
        setStatus('needs_profile')
        return 'needs_profile'
      }
      setStatus('unauthenticated')
      return 'unauthenticated'
    }
  }, [])

  React.useEffect(() => {
    let cancelled = false
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (cancelled) return
        setSession(data.session)
        void resolve(data.session)
      })
      .catch(() => {
        if (!cancelled) setStatus('unauthenticated')
      })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      void resolve(next)
    })

    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [resolve])

  const value: AuthValue = {
    status,
    session,
    staffContext,
    dashboard,
    role: staffContext?.staff?.role ?? null,
    refresh: async () => {
      const { data } = await supabase.auth.getSession()
      setSession(data.session)
      return resolve(data.session)
    },
    signIn: async (email, password) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      })
      if (error) throw error
      setSession(data.session)
      return resolve(data.session)
    },
    signUp: async (email, password) => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
      })
      if (error) throw error
      return { needsConfirmation: !data.session }
    },
    signOut: async () => {
      await supabase.auth.signOut()
      setStaffContext(null)
      setDashboard(null)
      setStatus('unauthenticated')
    },
    setStaffContext,
    setDashboard,
    setStatus,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = React.useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}