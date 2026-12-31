import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Coffee, ShieldCheck } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'
import { friendlyError } from '@/lib/errors'
import { homePath } from '@/lib/routing'
import { supabase } from '@/lib/supabase'
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input } from '@/components/ui'

function AuthLayout({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-coffee-50 to-background px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-coffee-800 text-coffee-50">
            <Coffee className="h-5 w-5" aria-hidden />
          </span>
          <span className="text-lg font-extrabold tracking-tight text-coffee-900">Coffee Rewards</span>
        </Link>
        <Card>
          <CardHeader>
            <CardTitle>{title}</CardTitle>
            {description ? <CardDescription>{description}</CardDescription> : null}
          </CardHeader>
          <CardContent>{children}</CardContent>
        </Card>
      </div>
    </div>
  )
}

export function LoginPage() {
  const { signIn, status, role } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (status === 'customer' || status === 'staff' || status === 'needs_profile') {
      navigate(homePath(status, role), { replace: true })
    }
  }, [status, role, navigate])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!email.trim() || !password) {
      setError('Enter your email and password.')
      return
    }
    setBusy(true)
    try {
      const next = await signIn(email, password)
      navigate(homePath(next, null), { replace: true })
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Sign in" description="Customers, cashiers, managers and administrators use this page.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Email" htmlFor="login-email">
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
          />
        </Field>
        <Field label="Password" htmlFor="login-password">
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-sm font-semibold text-coffee-700 hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" className="w-full" size="lg" loading={busy}>
          Sign in
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          New here?{' '}
          <Link to="/register" className="font-semibold text-coffee-800 hover:underline">
            Create a customer account
          </Link>
        </p>
      </form>
    </AuthLayout>
  )
}

const PENDING_KEY = 'coffee-rewards-pending-registration'

export function RegisterPage() {
  const { signUp, refresh, status, role } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [sentTo, setSentTo] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (sentTo) return
    if (status === 'customer' || status === 'staff') navigate(homePath(status, role), { replace: true })
  }, [status, role, sentTo, navigate])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (fullName.trim().length < 2) {
      setError('Enter your full name.')
      return
    }
    if (!email.trim()) {
      setError('Enter your email address.')
      return
    }
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setBusy(true)
    try {
      const { needsConfirmation } = await signUp(email, password)
      if (needsConfirmation) {
        try {
          localStorage.setItem(PENDING_KEY, JSON.stringify({ fullName: fullName.trim(), phone: phone.trim() }))
        } catch {
          // storage unavailable — setup page will just ask again
        }
        setSentTo(email.trim().toLowerCase())
        return
      }
      try {
        await api.registerCustomer(fullName.trim(), email.trim().toLowerCase(), phone.trim() || null)
      } catch (err) {
        const msg = friendlyError(err)
        if (!/already|profile/i.test(msg)) throw err
      }
      const next = await refresh()
      navigate(homePath(next, null), { replace: true })
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" description={`We sent a confirmation link to ${sentTo}.`}>
        <div className="space-y-4">
          <Alert tone="info">
            Click the link in the email to confirm your address, then sign in. You will finish setting up your
            stamp card right after your first sign-in.
          </Alert>
          <Button className="w-full" onClick={() => navigate('/login')}>
            Go to sign in
          </Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Create your account" description="Join the digital loyalty programme in under a minute.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Full name" htmlFor="reg-name">
          <Input
            id="reg-name"
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Juan Dela Cruz"
            required
          />
        </Field>
        <Field label="Email" htmlFor="reg-email">
          <Input
            id="reg-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
          />
        </Field>
        <Field label="Mobile number (optional)" htmlFor="reg-phone" hint="Used by cashiers to find your account.">
          <Input
            id="reg-phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+63 917 000 0000"
          />
        </Field>
        <Field label="Password" htmlFor="reg-password" hint="At least 8 characters.">
          <Input
            id="reg-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <Field label="Confirm password" htmlFor="reg-confirm">
          <Input
            id="reg-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={busy}>
          Create account
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-coffee-800 hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  )
}

export function ForgotPasswordPage() {
  const navigate = useNavigate()
  const [email, setEmail] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [sent, setSent] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!email.trim()) {
      setError('Enter your email address.')
      return
    }
    setBusy(true)
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}reset-password`,
      })
      if (err) throw err
      setSent(true)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Reset your password" description="We will email you a secure link to choose a new password.">
      {sent ? (
        <div className="space-y-4">
          <Alert tone="success">If an account exists for that address, a reset link is on its way.</Alert>
          <Button className="w-full" variant="outline" onClick={() => navigate('/login')}>
            Back to sign in
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Field label="Email" htmlFor="fp-email">
            <Input
              id="fp-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          <Button type="submit" className="w-full" size="lg" loading={busy}>
            Send reset link
          </Button>
          <p className="text-center text-sm">
            <Link to="/login" className="font-semibold text-coffee-800 hover:underline">
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  )
}

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const [password, setPassword] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [ready, setReady] = React.useState(false)
  const [done, setDone] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    // Supabase places the recovery session in the URL hash; the client parses it on load.
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      setReady(Boolean(data.session))
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') setReady(true)
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setBusy(true)
    try {
      const { error: err } = await supabase.auth.updateUser({ password })
      if (err) throw err
      setDone(true)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <AuthLayout title="Password updated">
        <div className="space-y-4">
          <Alert tone="success">Your password has been changed. You can now sign in with it.</Alert>
          <Button className="w-full" onClick={() => navigate('/login', { replace: true })}>
            Go to sign in
          </Button>
        </div>
      </AuthLayout>
    )
  }

  if (!ready) {
    return (
      <AuthLayout title="Reset link required">
        <div className="space-y-4">
          <Alert tone="warning">
            Open the password reset link from your email on this device to continue. Links expire after a short
            time.
          </Alert>
          <Button className="w-full" variant="outline" onClick={() => navigate('/forgot-password')}>
            Request a new link
          </Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Choose a new password">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="New password" htmlFor="rp-password" hint="At least 8 characters.">
          <Input
            id="rp-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <Field label="Confirm new password" htmlFor="rp-confirm">
          <Input
            id="rp-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={busy}>
          Update password
        </Button>
      </form>
    </AuthLayout>
  )
}

// Route alias: App routes /signup to <SignupPage />.
export const SignupPage = RegisterPage

export function SetupPage() {
  const { session, status, refresh, setStaffContext } = useAuth()
  const navigate = useNavigate()
  const email = session?.user.email ?? ''
  const [fullName, setFullName] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [bootstrapAvailable, setBootstrapAvailable] = React.useState(false)
  const [showAdminClaim, setShowAdminClaim] = React.useState(false)
  const [adminName, setAdminName] = React.useState('')
  const [claimBusy, setClaimBusy] = React.useState(false)
  const [claimError, setClaimError] = React.useState<string | null>(null)

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(PENDING_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as { fullName?: string; phone?: string }
        if (parsed.fullName) setFullName(parsed.fullName)
        if (parsed.phone) setPhone(parsed.phone)
      }
    } catch {
      // ignore
    }
  }, [])

  React.useEffect(() => {
    if (status === 'customer') navigate('/customer/dashboard', { replace: true })
    if (status === 'staff') navigate('/admin', { replace: true })
  }, [status, navigate])

  React.useEffect(() => {
    if (!session) return
    api
      .getStaffContext()
      .then((ctx) => setBootstrapAvailable(Boolean(ctx.bootstrap_available)))
      .catch(() => setBootstrapAvailable(false))
  }, [session])

  const submitProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (fullName.trim().length < 2) {
      setError('Enter your full name.')
      return
    }
    setBusy(true)
    try {
      await api.registerCustomer(fullName.trim(), email || undefined, phone.trim() || undefined)
      try {
        localStorage.removeItem(PENDING_KEY)
      } catch {
        // ignore
      }
      const next = await refresh()
      navigate(homePath(next, null), { replace: true })
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  const claimAdmin = async (e: React.FormEvent) => {
    e.preventDefault()
    setClaimError(null)
    if (adminName.trim().length < 2) {
      setClaimError('Enter your full name.')
      return
    }
    setClaimBusy(true)
    try {
      await api.claimSuperAdmin(adminName.trim())
      const ctx = await api.getStaffContext()
      setStaffContext(ctx)
      const next = await refresh()
      navigate(homePath(next, ctx.staff?.role ?? null), { replace: true })
    } catch (err) {
      setClaimError(friendlyError(err))
    } finally {
      setClaimBusy(false)
    }
  }

  if (!session) {
    return (
      <AuthLayout title="Sign in required">
        <Button className="w-full" onClick={() => navigate('/login')}>
          Go to sign in
        </Button>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Finish setting up your card"
      description={email ? `Signed in as ${email}` : 'One last step before you start collecting stamps.'}
    >
      <form onSubmit={submitProfile} className="space-y-4" noValidate>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Full name" htmlFor="setup-name">
          <Input
            id="setup-name"
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </Field>
        <Field label="Mobile number (optional)" htmlFor="setup-phone">
          <Input
            id="setup-phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={busy}>
          Activate my stamp card
        </Button>
      </form>

      {bootstrapAvailable ? (
        <div className="mt-6 border-t border-coffee-200 pt-4">
          {showAdminClaim ? (
            <form onSubmit={claimAdmin} className="space-y-3">
              <p className="flex items-center gap-2 text-sm font-bold text-coffee-900">
                <ShieldCheck className="h-4 w-4" aria-hidden />
                Initial administrator setup
              </p>
              <Alert tone="warning">
                No staff accounts exist yet. Only continue if you are setting up the programme as its administrator —
                this grants super admin access to this account.
              </Alert>
              {claimError ? <Alert tone="error">{claimError}</Alert> : null}
              <Field label="Administrator full name" htmlFor="claim-name">
                <Input
                  id="claim-name"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  required
                />
              </Field>
              <Button type="submit" className="w-full" loading={claimBusy}>
                Claim super admin access
              </Button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowAdminClaim(true)}
              className="text-xs font-semibold text-coffee-700 hover:underline"
            >
              Setting up the system as staff?
            </button>
          )}
        </div>
      ) : null}
    </AuthLayout>
  )
}
