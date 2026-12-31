import * as React from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Coffee, Gift, RefreshCw, Ticket, TrendingUp, UsersRound } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'
import { friendlyError } from '@/lib/errors'
import { PageHeading } from '@/components/AppShell'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Input,
  LoadingBlock,
  Select,
  StatTile,
} from '@/components/ui'
import { formatDateTime, formatMoney, formatNumber } from '@/lib/utils'
import type { AdminDashboard } from '@/lib/types'

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10)
}

export function AdminDashboardPage() {
  const { staffContext, role } = useAuth()
  const branches = staffContext?.branches ?? []

  const [branchId, setBranchId] = React.useState('')
  const [to, setTo] = React.useState(() => isoDate(new Date()))
  const [from, setFrom] = React.useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 29)
    return isoDate(d)
  })
  const [data, setData] = React.useState<AdminDashboard | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const fromIso = from ? new Date(`${from}T00:00:00`).toISOString() : null
      const toIso = to ? new Date(`${to}T23:59:59.999`).toISOString() : null
      const result = await api.adminGetDashboard(branchId || null, fromIso, toIso)
      setData(result)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setLoading(false)
    }
  }, [branchId, from, to])

  React.useEffect(() => {
    void load()
  }, [load])

  const daily = (data?.daily ?? []).map((d) => ({
    ...d,
    label: d.day ? d.day.slice(5) : '',
  }))

  return (
    <div className="space-y-5">
      <PageHeading
        title="Dashboard"
        description="Activity across your branches for the selected period."
        actions={
          <Button variant="outline" onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-4 w-4" aria-hidden />
            Refresh
          </Button>
        }
      />

      <Card>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-4">
          <Field label="Branch" htmlFor="dash-branch">
            <Select id="dash-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              <option value="">{role === 'super_admin' ? 'All branches' : 'All my branches'}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branch_name} ({b.branch_code})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From" htmlFor="dash-from">
            <Input id="dash-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To" htmlFor="dash-to">
            <Input id="dash-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </CardContent>
      </Card>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {loading && !data ? <LoadingBlock /> : null}

      {data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatTile
              label="Stamps issued"
              value={formatNumber(data.totals.transactions)}
              hint={`${formatMoney(data.totals.revenue)} purchase value`}
              icon={<Coffee className="h-5 w-5" aria-hidden />}
            />
            <StatTile
              label="Rewards redeemed"
              value={formatNumber(data.totals.redemptions)}
              hint={`${formatNumber(data.totals.vouchers_issued)} vouchers issued`}
              icon={<Gift className="h-5 w-5" aria-hidden />}
            />
            <StatTile
              label="Active customers"
              value={formatNumber(data.totals.active_customers)}
              hint={`${formatNumber(data.totals.active_vouchers)} vouchers ready to use`}
              icon={<UsersRound className="h-5 w-5" aria-hidden />}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5" aria-hidden />
                Daily activity
              </CardTitle>
              <CardDescription>Stamps issued and rewards redeemed per day.</CardDescription>
            </CardHeader>
            <CardContent>
              {daily.length === 0 ? (
                <EmptyState title="No activity in this period" description="Try a wider date range." />
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={daily} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#eadfd4" />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="stamps" name="Stamps" fill="#6b3f24" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="redemptions" name="Redemptions" fill="#d9a066" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>By branch</CardTitle>
              <CardDescription>Performance for each branch in the period.</CardDescription>
            </CardHeader>
            <CardContent>
              {data.by_branch.length === 0 ? (
                <p className="text-sm text-muted-foreground">No branch activity.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                      <tr className="border-b border-coffee-100">
                        <th className="py-2 pr-3 font-semibold">Branch</th>
                        <th className="py-2 pr-3 text-right font-semibold">Stamps</th>
                        <th className="py-2 pr-3 text-right font-semibold">Purchase value</th>
                        <th className="py-2 text-right font-semibold">Redemptions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.by_branch.map((b) => (
                        <tr key={b.branch_id} className="border-b border-coffee-50 last:border-0">
                          <td className="py-2.5 pr-3">
                            <span className="font-semibold text-coffee-900">{b.branch_name}</span>{' '}
                            <span className="font-mono text-xs text-muted-foreground">{b.branch_code}</span>
                          </td>
                          <td className="py-2.5 pr-3 text-right">{formatNumber(b.stamps)}</td>
                          <td className="py-2.5 pr-3 text-right">{formatMoney(b.revenue)}</td>
                          <td className="py-2.5 text-right">{formatNumber(b.redemptions)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Ticket className="h-5 w-5" aria-hidden />
                Recent transactions
              </CardTitle>
              <CardDescription>Latest stamp activity in the selected scope.</CardDescription>
            </CardHeader>
            <CardContent>
              {data.recent_transactions.length === 0 ? (
                <p className="text-sm text-muted-foreground">No transactions in this period.</p>
              ) : (
                <div className="divide-y divide-coffee-100">
                  {data.recent_transactions.map((t) => (
                    <div key={t.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-coffee-900">
                          {t.customer_name}{' '}
                          <span className="font-mono text-xs font-normal text-muted-foreground">
                            {t.customer_code}
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(t.created_at)} · {t.branch_name}
                          {t.cashier_name ? ` · ${t.cashier_name}` : ''}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {t.transaction_reference}
                          {t.receipt_reference ? ` · ${t.receipt_reference}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {t.purchase_amount != null ? (
                          <span className="text-xs text-muted-foreground">{formatMoney(t.purchase_amount)}</span>
                        ) : null}
                        <Badge tone={t.transaction_status === 'REVERSED' ? 'danger' : 'success'}>
                          {t.transaction_status === 'REVERSED' ? 'Reversed' : 'Stamped'}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  )
}
