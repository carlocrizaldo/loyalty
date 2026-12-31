import * as React from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Coffee, LogOut } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui'
import { cn, initials } from '@/lib/utils'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

export function AppShell({
  nav,
  portalLabel,
  children,
}: {
  nav: NavItem[]
  portalLabel: string
  children?: React.ReactNode
}) {
  const { staffContext, dashboard, signOut, session } = useAuth()
  const navigate = useNavigate()
  const displayName = staffContext?.staff?.full_name ?? dashboard?.customer.full_name ?? 'Account'
  const email = staffContext?.staff?.email ?? dashboard?.customer.email ?? session?.user.email ?? ''
  const [signingOut, setSigningOut] = React.useState(false)

  const handleSignOut = async () => {
    setSigningOut(true)
    try {
      await signOut()
      navigate('/login', { replace: true })
    } finally {
      setSigningOut(false)
    }
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold transition',
      isActive ? 'bg-coffee-800 text-white shadow-sm' : 'text-coffee-800 hover:bg-coffee-100',
    )

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-coffee-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-coffee-800 text-coffee-50">
              <Coffee className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold leading-tight text-coffee-900">
                Coffee Rewards
              </p>
              <p className="truncate text-xs text-muted-foreground">{portalLabel}</p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden items-center gap-2 sm:flex">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-coffee-100 text-xs font-bold text-coffee-900">
                {initials(displayName)}
              </span>
              <div className="leading-tight">
                <p className="max-w-[160px] truncate text-xs font-semibold text-coffee-900">{displayName}</p>
                <p className="max-w-[160px] truncate text-[11px] text-muted-foreground">{email}</p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={handleSignOut} loading={signingOut}>
              <LogOut className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
        {nav.length > 0 ? (
          <nav className="mx-auto hidden w-full max-w-6xl gap-1 overflow-x-auto px-3 pb-2 md:flex">
            {nav.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={linkClass}>
                <item.icon className="h-4 w-4" aria-hidden />
                {item.label}
              </NavLink>
            ))}
          </nav>
        ) : null}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 pb-24 md:pb-10">{children ?? <Outlet />}</main>

      {nav.length > 0 ? (
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-coffee-200 bg-white/95 backdrop-blur md:hidden">
          <div className="mx-auto flex max-w-xl items-stretch justify-around px-1 pt-1.5">
            {nav.slice(0, 5).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-md px-1 py-1.5 text-[11px] font-semibold',
                    isActive ? 'text-coffee-900' : 'text-coffee-500',
                  )
                }
              >
                <item.icon className="h-5 w-5" aria-hidden />
                <span className="max-w-full truncate">{item.label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      ) : null}
    </div>
  )
}

export function PageHeading({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: React.ReactNode
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-coffee-900">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  )
}
