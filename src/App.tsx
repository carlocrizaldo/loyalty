import * as React from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import {
  Building2,
  ClipboardList,
  Gift,
  History,
  LayoutDashboard,
  ScanLine,
  Settings2,
  ShieldCheck,
  Stamp,
  Ticket,
  UserRound,
  Users,
  UsersRound,
} from 'lucide-react'
import { useAuth, type AuthStatus } from '@/context/AuthContext'
import { AppShell, type NavItem } from '@/components/AppShell'
import { LoadingBlock } from '@/components/ui'
import { canManage, homePath, isSuperAdmin } from '@/lib/routing'
import { Landing } from '@/pages/Landing'
import { LoginPage, SignupPage, ForgotPasswordPage, ResetPasswordPage, SetupPage } from '@/pages/auth/AuthPages'
import { CustomerDashboard } from '@/pages/customer/CustomerDashboard'
import { RewardsPage } from '@/pages/customer/RewardsPage'
import { HistoryPage } from '@/pages/customer/HistoryPage'
import { ProfilePage } from '@/pages/customer/ProfilePage'
import { IssueStampPage } from '@/pages/cashier/IssueStampPage'
import { RedeemVoucherPage } from '@/pages/cashier/RedeemVoucherPage'
// Admin screens are code-split: customers and cashiers never download them.
function lazyNamed<K extends string, M extends Record<K, React.ComponentType<never>>>(
  loader: () => Promise<M>,
  name: K,
) {
  return React.lazy(async () => {
    const mod = await loader()
    return { default: mod[name] as unknown as React.ComponentType }
  })
}

const AdminDashboardPage = lazyNamed(() => import('@/pages/admin/AdminDashboardPage'), 'AdminDashboardPage')
const AdminCustomersPage = lazyNamed(() => import('@/pages/admin/AdminCustomersPage'), 'AdminCustomersPage')
const AdminCustomerDetailPage = lazyNamed(
  () => import('@/pages/admin/AdminCustomerDetailPage'),
  'AdminCustomerDetailPage',
)
const AdminVouchersPage = lazyNamed(() => import('@/pages/admin/AdminVouchersPage'), 'AdminVouchersPage')
const AdminStaffPage = lazyNamed(() => import('@/pages/admin/AdminStaffPage'), 'AdminStaffPage')
const AdminBranchesPage = lazyNamed(() => import('@/pages/admin/AdminBranchesPage'), 'AdminBranchesPage')
const AdminProgramPage = lazyNamed(() => import('@/pages/admin/AdminProgramPage'), 'AdminProgramPage')
const AdminAuditPage = lazyNamed(() => import('@/pages/admin/AdminAuditPage'), 'AdminAuditPage')

function RequireStatus({
  allow,
  children,
}: {
  allow: AuthStatus[]
  children: React.ReactNode
}) {
  const { status, role } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <LoadingBlock label="Checking your account…" />
  if (!allow.includes(status)) {
    if (status === 'unauthenticated') {
      return <Navigate to="/login" replace state={{ from: location.pathname }} />
    }
    return <Navigate to={homePath(status, role)} replace />
  }
  return <>{children}</>
}

const customerNav: NavItem[] = [
  { to: '/customer/dashboard', label: 'Card', icon: LayoutDashboard },
  { to: '/customer/rewards', label: 'Rewards', icon: Gift },
  { to: '/customer/history', label: 'History', icon: History },
  { to: '/customer/profile', label: 'Profile', icon: UserRound },
]

function RequireManager({ children }: { children: React.ReactNode }) {
  const { role } = useAuth()
  if (!canManage(role)) return <Navigate to="/cashier" replace />
  return <>{children}</>
}

function AdminLayout() {
  const { role } = useAuth()
  const nav = React.useMemo<NavItem[]>(() => {
    const items: NavItem[] = [
      { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/admin/customers', label: 'Customers', icon: UsersRound },
      { to: '/admin/vouchers', label: 'Vouchers', icon: Ticket },
      { to: '/admin/program', label: 'Program', icon: Settings2 },
      { to: '/admin/audit', label: 'Audit', icon: ShieldCheck },
    ]
    if (isSuperAdmin(role)) {
      items.splice(4, 0,
        { to: '/admin/staff', label: 'Staff', icon: Users },
        { to: '/admin/branches', label: 'Branches', icon: Building2 },
      )
    }
    return items
  }, [role])

  return <AppShell nav={nav} portalLabel="Administration" />
}

function CashierLayout() {
  const { role, staffContext } = useAuth()
  const nav = React.useMemo<NavItem[]>(() => {
    const items: NavItem[] = [
      { to: '/cashier', label: 'Issue stamp', icon: Stamp, end: true },
      { to: '/cashier/redeem', label: 'Redeem voucher', icon: ScanLine },
    ]
    if (role === 'manager' || role === 'super_admin') {
      items.push({ to: '/admin', label: 'Admin', icon: ClipboardList })
    }
    return items
  }, [role])
  return (
    <AppShell
      nav={nav}
      portalLabel={staffContext?.staff ? `Cashier · ${staffContext.staff.full_name}` : 'Cashier'}
    />
  )
}

export default function App() {
  return (
    <React.Suspense fallback={<LoadingBlock label="Loading…" />}>
      <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      {/* Legacy alias: some links/bookmarks use /register. */}
      <Route path="/register" element={<Navigate to="/signup" replace />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route
        path="/setup"
        element={
          <RequireStatus allow={['needs_profile']}>
            <SetupPage />
          </RequireStatus>
        }
      />

      <Route
        path="/customer"
        element={
          <RequireStatus allow={['customer']}>
            <AppShell nav={customerNav} portalLabel="Customer rewards" />
          </RequireStatus>
        }
      >
        <Route index element={<Navigate to="/customer/dashboard" replace />} />
        <Route path="dashboard" element={<CustomerDashboard />} />
        <Route path="rewards" element={<RewardsPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route
        path="/cashier"
        element={
          <RequireStatus allow={['staff']}>
            <CashierLayout />
          </RequireStatus>
        }
      >
        <Route index element={<IssueStampPage />} />
        <Route path="redeem" element={<RedeemVoucherPage />} />
      </Route>

      <Route
        path="/admin"
        element={
          <RequireStatus allow={['staff']}>
            <RequireManager>
              <AdminLayout />
            </RequireManager>
          </RequireStatus>
        }
      >
        <Route index element={<AdminDashboardPage />} />
        <Route path="customers" element={<AdminCustomersPage />} />
        <Route path="customers/:customerId" element={<AdminCustomerDetailPage />} />
        <Route path="vouchers" element={<AdminVouchersPage />} />
        <Route path="program" element={<AdminProgramPage />} />
        <Route path="audit" element={<AdminAuditPage />} />
        <Route path="staff" element={<AdminStaffPage />} />
        <Route path="branches" element={<AdminBranchesPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </React.Suspense>
  )
}
