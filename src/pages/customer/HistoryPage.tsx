import { Bell, Coffee, History, RefreshCw, Ticket } from 'lucide-react'
import * as React from 'react'
import { useAuth } from '@/context/AuthContext'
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
  Tabs,
} from '@/components/ui'
import { formatDateTime, formatMoney } from '@/lib/utils'

export function HistoryPage() {
  const { dashboard, refresh } = useAuth()
  const [tab, setTab] = React.useState('visits')
  const [refreshing, setRefreshing] = React.useState(false)

  const reload = async () => {
    setRefreshing(true)
    try {
      await refresh()
    } finally {
      setRefreshing(false)
    }
  }

  if (!dashboard) return <LoadingBlock label="Loading history…" />

  const { recent_transactions, recent_redemptions, notifications } = dashboard

  return (
    <div className="space-y-5">
      <PageHeading
        title="History"
        description="Your stamp visits, redeemed rewards and notifications."
        actions={
          <Button variant="outline" size="sm" onClick={reload} loading={refreshing}>
            <RefreshCw className="h-4 w-4" aria-hidden />
            Refresh
          </Button>
        }
      />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'visits', label: 'Visits', count: recent_transactions.length },
          { id: 'redemptions', label: 'Redemptions', count: recent_redemptions.length },
          { id: 'notifications', label: 'Notifications', count: notifications.length },
        ]}
      />

      {tab === 'visits' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Coffee className="h-5 w-5" aria-hidden />
              Stamp visits
            </CardTitle>
          </CardHeader>
          <CardContent>
            {recent_transactions.length === 0 ? (
              <EmptyState title="No visits yet" description="Your stamp history will appear here." />
            ) : (
              <div className="divide-y divide-coffee-100">
                {recent_transactions.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-coffee-900">{t.branch_name}</p>
                      <p className="text-xs text-muted-foreground">{formatDateTime(t.created_at)}</p>
                      <p className="font-mono text-xs text-muted-foreground">{t.transaction_reference}</p>
                      {t.receipt_reference ? (
                        <p className="text-xs text-muted-foreground">Receipt {t.receipt_reference}</p>
                      ) : null}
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
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {tab === 'redemptions' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Ticket className="h-5 w-5" aria-hidden />
              Redeemed rewards
            </CardTitle>
          </CardHeader>
          <CardContent>
            {recent_redemptions.length === 0 ? (
              <EmptyState
                title="No redemptions yet"
                description="When you claim a reward, it will be listed here."
              />
            ) : (
              <div className="divide-y divide-coffee-100">
                {recent_redemptions.map((r) => (
                  <div key={r.id} className="flex items-start justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-coffee-900">{r.reward_name}</p>
                      <p className="text-xs text-muted-foreground">{r.branch_name}</p>
                      <p className="text-xs text-muted-foreground">{formatDateTime(r.redeemed_at)}</p>
                      <p className="font-mono text-xs text-muted-foreground">{r.voucher_code}</p>
                    </div>
                    <Badge tone="info">Redeemed</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {tab === 'notifications' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5" aria-hidden />
              Notifications
            </CardTitle>
          </CardHeader>
          <CardContent>
            {notifications.length === 0 ? (
              <EmptyState title="You are all caught up" description="Updates about stamps and rewards appear here." />
            ) : (
              <div className="divide-y divide-coffee-100">
                {notifications.map((n) => (
                  <div key={n.id} className="py-3">
                    <p className="text-sm font-bold text-coffee-900">{n.title}</p>
                    <p className="text-sm text-coffee-700">{n.body}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(n.created_at)}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <History className="h-3.5 w-3.5" aria-hidden />
        History shows your most recent activity. Contact a branch for older records.
      </p>
    </div>
  )
}
