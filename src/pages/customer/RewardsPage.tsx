import * as React from 'react'
import { Gift, RefreshCw, Ticket } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { QRCodeImage } from '@/components/QRCode'
import { PageHeading } from '@/components/AppShell'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingBlock,
} from '@/components/ui'
import { daysLeft, formatDate, formatDateTime } from '@/lib/utils'
import type { DashboardVoucher, VoucherStatus } from '@/lib/types'

function statusTone(status: VoucherStatus) {
  switch (status) {
    case 'ISSUED':
      return 'success' as const
    case 'REDEEMED':
      return 'info' as const
    case 'EXPIRED':
      return 'neutral' as const
    case 'REVOKED':
      return 'danger' as const
    default:
      return 'neutral' as const
  }
}

function statusText(status: VoucherStatus) {
  switch (status) {
    case 'ISSUED':
      return 'Ready to use'
    case 'REDEEMED':
      return 'Redeemed'
    case 'EXPIRED':
      return 'Expired'
    case 'REVOKED':
      return 'Revoked'
    default:
      return status
  }
}

export function RewardsPage() {
  const { dashboard, refresh } = useAuth()
  const [refreshing, setRefreshing] = React.useState(false)
  const [selectedId] = React.useState<string | null>(null)

  const reload = async () => {
    setRefreshing(true)
    try {
      await refresh()
    } finally {
      setRefreshing(false)
    }
  }

  if (!dashboard) return <LoadingBlock label="Loading rewards…" />

  const active = dashboard.vouchers.filter((v) => v.status === 'ISSUED')
  const past = dashboard.vouchers.filter((v) => v.status !== 'ISSUED')
  const selected: DashboardVoucher | undefined =
    active.find((v) => v.id === selectedId) ?? active[0]

  return (
    <div className="space-y-5">
      <PageHeading
        title="My rewards"
        description="Show the QR code or voucher code at any participating branch to claim your reward."
        actions={
          <Button variant="outline" size="sm" onClick={reload} loading={refreshing}>
            <RefreshCw className="h-4 w-4" aria-hidden />
            Refresh
          </Button>
        }
      />

      {active.length === 0 ? (
        <EmptyState
          title="No rewards ready yet"
          description={
            dashboard.loyalty
              ? `Collect ${dashboard.loyalty.stamps_required} stamps to earn ${dashboard.reward?.reward_name ?? 'a free reward'}.`
              : 'Keep collecting stamps to earn your next reward.'
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {active.map((v) => {
            const left = daysLeft(v.expires_at)
            const isSelected = selected?.id === v.id
            return (
              <Card key={v.id} className={isSelected ? 'border-2 border-coffee-700' : undefined}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="flex items-center gap-2">
                        <Gift className="h-5 w-5" aria-hidden />
                        {v.reward_name}
                      </CardTitle>
                      {v.reward_description ? (
                        <CardDescription>{v.reward_description}</CardDescription>
                      ) : null}
                    </div>
                    <Badge tone={statusTone(v.status)}>{statusText(v.status)}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-col items-center gap-3 rounded-lg bg-coffee-50 p-3 sm:flex-row">
                    <div className="rounded-lg border border-coffee-200 bg-white p-2">
                      <QRCodeImage
                        value={v.voucher_code}
                        size={140}
                        alt={`QR code for voucher ${v.voucher_code}`}
                      />
                    </div>
                    <div className="space-y-1 text-center sm:text-left">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Voucher code
                      </p>
                      <p className="font-mono text-lg font-extrabold text-coffee-900">{v.voucher_code}</p>
                      <p className="text-xs text-coffee-700">Expires {formatDate(v.expires_at)}</p>
                      <p className="text-xs text-muted-foreground">
                        {left > 0 ? `${left} day${left === 1 ? '' : 's'} left` : 'Expires today'}
                      </p>
                    </div>
                  </div>
                  <div className="text-xs text-muted-foreground">Issued {formatDateTime(v.issued_at)}</div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Ticket className="h-5 w-5" aria-hidden />
            Reward history
          </CardTitle>
        </CardHeader>
        <CardContent>
          {past.length === 0 ? (
            <p className="text-sm text-muted-foreground">Your redeemed and expired rewards will appear here.</p>
          ) : (
            <div className="divide-y divide-coffee-100">
              {past.map((v) => (
                <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-coffee-900">{v.reward_name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{v.voucher_code}</p>
                    <p className="text-xs text-muted-foreground">
                      {v.redeemed_at
                        ? `Redeemed ${formatDateTime(v.redeemed_at)}`
                        : `Expired ${formatDateTime(v.expires_at)}`}
                    </p>
                    {v.revoked_reason ? (
                      <p className="text-xs text-red-700">Revoked: {v.revoked_reason}</p>
                    ) : null}
                  </div>
                  <Badge tone={statusTone(v.status)}>{statusText(v.status)}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
