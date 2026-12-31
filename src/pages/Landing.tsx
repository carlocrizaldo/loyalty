import { Link, Navigate } from 'react-router-dom'
import { Coffee, Gift, QrCode, Sparkles, Store } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { homePath } from '@/lib/routing'
import { isBackendConfigured } from '@/lib/supabase'
import { Button, Card, LoadingBlock } from '@/components/ui'

const steps = [
  {
    icon: QrCode,
    title: 'Show your QR code',
    body: 'Every cashier scans the code on your digital stamp card. No app store, no paper card.',
  },
  {
    icon: Sparkles,
    title: 'Collect stamps',
    body: 'Each qualifying purchase adds a stamp. Works across every branch in the programme.',
  },
  {
    icon: Gift,
    title: 'Unlock your reward',
    body: 'Complete the card and a reward voucher is issued automatically to your account.',
  },
]

export function Landing() {
  const { status, role } = useAuth()

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingBlock label="Checking your session…" />
      </div>
    )
  }

  if (status !== 'unauthenticated') {
    return <Navigate to={homePath(status, role)} replace />
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-coffee-50 via-background to-background">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4">
        <div className="flex items-center gap-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-coffee-800 text-coffee-50">
            <Coffee className="h-5 w-5" aria-hidden />
          </span>
          <span className="text-lg font-extrabold tracking-tight text-coffee-900">Coffee Rewards</span>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/login">
            <Button variant="ghost" size="sm">
              Sign in
            </Button>
          </Link>
          <Link to="/register" className="hidden sm:block">
            <Button size="sm">Join free</Button>
          </Link>
        </div>
      </header>

      {!isBackendConfigured ? (
        <div className="mx-auto max-w-6xl px-4">
          <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Backend is not configured yet. Set <code>VITE_SUPABASE_URL</code> and{' '}
            <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in your <code>.env</code> file.
          </div>
        </div>
      ) : null}

      <section className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 md:grid-cols-2 md:items-center md:py-16">
        <div className="space-y-5">
          <p className="inline-flex items-center gap-2 rounded-full bg-coffee-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-coffee-800">
            One card · Every branch
          </p>
          <h1 className="text-4xl font-black leading-tight tracking-tight text-coffee-900 md:text-5xl">
            Your loyalty card, finally in your pocket.
          </h1>
          <p className="max-w-xl text-base text-coffee-800/90 md:text-lg">
            Collect digital stamps at any participating branch, unlock rewards automatically, and keep every
            voucher in one place. No paper cards to lose.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to="/register">
              <Button size="lg">Create your free account</Button>
            </Link>
            <Link to="/login">
              <Button size="lg" variant="outline">
                I already have an account
              </Button>
            </Link>
          </div>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Store className="h-4 w-4" aria-hidden />
            Staff and cashiers sign in through the same page.
          </p>
        </div>

        <Card className="overflow-hidden">
          <div className="bg-coffee-800 p-6 text-coffee-50">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-coffee-200">Digital stamp card</p>
                <p className="mt-1 text-xl font-extrabold">Gold Rewards</p>
              </div>
              <Coffee className="h-7 w-7" aria-hidden />
            </div>
            <div className="mt-6 grid grid-cols-5 gap-2">
              {Array.from({ length: 10 }).map((_, i) => (
                <div
                  key={i}
                  className={`flex aspect-square items-center justify-center rounded-full border-2 ${
                    i < 7 ? 'border-coffee-100 bg-coffee-100 text-coffee-800' : 'border-coffee-400/60 text-coffee-300'
                  }`}
                >
                  {i < 7 ? <Coffee className="h-4 w-4" aria-hidden /> : <span className="text-xs">{i + 1}</span>}
                </div>
              ))}
            </div>
            <p className="mt-4 text-sm text-coffee-100">7 of 10 stamps collected — 3 to go!</p>
          </div>
          <div className="space-y-3 p-6">
            {steps.map((s) => (
              <div key={s.title} className="flex gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-coffee-100 text-coffee-800">
                  <s.icon className="h-4 w-4" aria-hidden />
                </span>
                <div>
                  <p className="font-bold text-coffee-900">{s.title}</p>
                  <p className="text-sm text-muted-foreground">{s.body}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </section>

      <footer className="mx-auto w-full max-w-6xl px-4 pb-10 pt-2 text-xs text-muted-foreground">
        Coffee Rewards · Digital loyalty programme · Install this page to your home screen for the best experience.
      </footer>
    </div>
  )
}
