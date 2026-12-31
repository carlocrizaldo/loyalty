import * as React from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Bell, Gift, History, RefreshCw, ScanLine } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { QRCodeImage } from '@/components/QRCode'
import { StampCard } from '@/components/StampCard'
import { PageHeading } from '@/components/AppShell'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingBlock,
} from '@/components/ui'
import { formatDate, formatDateTime, formatMoney } from '@/lib/utils'

export function CustomerDashboard() {
  const { dashboard, refresh } = useAuth()
  const [refreshing, setRefreshing] = React.useState(false)

  const reload = async () => {
    setRefreshing(true)
    try {
      await refresh()
    } finally {
      setRefreshing(false)
    }
  }

  if (!dashboard) return <LoadingBlock label="Loading your card…" />

  const { customer, program, loyalty, reward, vouchers, recent_transactions, notifications } = dashboard
  const activeVouchers = vouchers.filter((v) => v.status === 'ISSUED')
  const firstName = customer.full_name.split(' ')[0]

  return (
    <div className="space-y-5">
      <PageHeading
        title={`Hi, ${firstName}`}
        description={
          program
            ? `${program.program_name} — collect stamps at any participating branch.`
            : 'Your stamp card is ready.'
        }
        actions={
          <Button variant="outline" size="sm" onClick={reload} loading={refreshing}>
            <RefreshCw className="h-4 w-4" aria-hidden />
            Refresh
          </Button>
        }
      />

      {customer.status !== 'ACTIVE' ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Your account is currently {customer.status.toLowerCase()}. Please contact staff for assistance.
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-3">
          <StampCard
            programName={program?.program_name ?? 'Coffee Rewards'}
            balance={loyalty.stamp_balance}
            required={loyalty.stamps_required || 10}
            cycleNumber={loyalty.cycle_number || 1}
            customerName={customer.full_name}
            customerCode={customer.customer_code}
            rewardName={reward?.reward_name ?? null}
          />

          {activeVouchers.length > 0 ? (
            <Card className="border-2 border-emerald-300 bg-emerald-50/70">
              <CardContent className="flex flex-wrap items-center gap-4 p-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <Gift className="h-6 w-6" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                    You have {activeVouchers.length} reward{activeVouchers.length > 1 ? 's' : ''} ready
                  </p>
                  <p className="truncate text-lg font-extrabold text-coffee-900">{activeVouchers[0].reward_name}</p>
                  <p className="text-xs text-coffee-700">
                    Expires {formatDate(activeVouchers[0].expires_at)} · {activeVouchers[0].voucher_code}
                  </p>
                </div>
                <Link to="/customer/rewards">
                  <Button size="sm">
                    View reward
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ScanLine className="h-5 w-5" aria-hidden />
                Your scan code
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Show this code to the cashier before your purchase so they can add your stamps.
              </p>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
              <div className="rounded-xl border border-coffee-200 bg-white p-3 shadow-sm">
                <QRCodeImage value={customer.qr_token} size={196} alt="Your loyalty QR code" />
              </div>
              <div className="space-y-2 text-center sm:text-left">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Customer code</p>
                <p className="font-mono text-xl font-extrabold text-coffee-900">{customer.customer_code}</p>
                <p className="max-w-xs text-sm text-muted-foreground">
                  If the scanner cannot read your screen, the cashier can search by this code or your mobile number.
                </p>
                <Badge tone="brand">Update your code anytime in Profile</Badge>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <History className="h-5 w-5" aria-hidden />
                Recent visits
              </CardTitle>
              <Link to="/customer/history" className="text-xs font-semibold text-coffee-700 hover:underline">
                View all
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {recent_transactions.length === 0 ? (
                <EmptyState
                  title="No visits yet"
                  description="Show your QR code at the counter to collect your first stamp."
                />
              ) : (
                recent_transactions.slice(0, 5).map((t) => (
                  <div key={t.id} className="flex items-start justify-between gap-3 border-b border-coffee-100 pb-3 last:border-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-coffee-900">{t.branch_name}</p>
                      <p className="text-xs text-muted-foreground">{formatDateTime(t.created_at)}</p>
                      <p className="text-xs text-muted-foreground">Ref {t.transaction_reference}</p>
                    </div>
                    <div className="text-right">
                      {t.transaction_status === 'REVERSED' ? (
                        <Badge tone="danger">Reversed</Badge>
                      ) : (
                        <Badge tone="success">+1 stamp</Badge>
                      )}
                      {t.purchase_amount != null ? (
                        <p className="mt-1 text-xs text-muted-foreground">{formatMoney(t.purchase_amount)}</p>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5" aria-hidden />
                Notifications
              </CardTitle>
              <Link to="/customer/profile" className="text-xs font-semibold text-coffee-700 hover:underline">
                Settings
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {notifications.length === 0 ? (
                <p className="text-sm text-muted-foreground">You are all caught up. Updates about stamps and rewards appear here.</p>
              ) : (
                notifications.slice(0, 4).map((n) => (
                  <div key={n.id} className="border-b border-coffee-100 pb-3 last:border-0 last:pb-0">
                    <p className="text-sm font-bold text-coffee-900">{n.title}</p>
                    <p className="text-sm text-coffee-700">{n.body}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(n.created_at)}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
