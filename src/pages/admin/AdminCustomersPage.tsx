import * as React from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Search, UserRound } from 'lucide-react'
import { api } from '@/lib/api'
import { friendlyError } from '@/lib/errors'
import { PageHeading } from '@/components/AppShell'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  LoadingBlock,
} from '@/components/ui'
import { formatDate } from '@/lib/utils'
import type { AdminCustomerRow, Paged } from '@/lib/types'

const PAGE_SIZE = 25

export function AdminCustomersPage() {
  const [query, setQuery] = React.useState('')
  const [submitted, setSubmitted] = React.useState('')
  const [offset, setOffset] = React.useState(0)
  const [data, setData] = React.useState<Paged<AdminCustomerRow> | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const load = React.useCallback(async (q: string, off: number) => {
    setLoading(true)
    setError(null)
    try {
      const result = await api.adminSearchCustomers(q, PAGE_SIZE, off)
      setData(result)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void load(submitted, offset)
  }, [load, submitted, offset])

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    setOffset(0)
    setSubmitted(query.trim())
  }

  const total = data?.total ?? 0
  const start = total === 0 ? 0 : offset + 1
  const end = Math.min(offset + PAGE_SIZE, total)

  return (
    <div className="space-y-5">
      <PageHeading title="Customers" description="Search customer accounts and open their loyalty record." />

      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="customer-search" className="sr-only">
            Search customers
          </label>
          <Input
            id="customer-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, customer code, phone or email"
            autoComplete="off"
          />
        </div>
        <Button type="submit" loading={loading}>
          <Search className="h-4 w-4" aria-hidden />
          Search
        </Button>
      </form>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <Card>
        <CardContent className="p-0">
          {loading && !data ? (
            <LoadingBlock />
          ) : !data || data.rows.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="No customers found"
                description={submitted ? 'Try a different search term.' : 'Customers appear here after they register.'}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                  <tr className="border-b border-coffee-100">
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Contact</th>
                    <th className="px-4 py-3 text-right font-semibold">Stamps</th>
                    <th className="px-4 py-3 text-right font-semibold">Vouchers</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Joined</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.id} className="border-b border-coffee-50 last:border-0 hover:bg-coffee-50/50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-coffee-900">{row.full_name}</p>
                        <p className="font-mono text-xs text-muted-foreground">{row.customer_code}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {row.email ? <p>{row.email}</p> : null}
                        {row.phone ? <p>{row.phone}</p> : null}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {row.stamp_balance}/{row.stamps_required}
                        <span className="block text-xs text-muted-foreground">cycle {row.cycle_number}</span>
                      </td>
                      <td className="px-4 py-3 text-right">{row.active_vouchers}</td>
                      <td className="px-4 py-3">
                        <Badge tone={row.status === 'ACTIVE' ? 'success' : row.status === 'SUSPENDED' ? 'warning' : 'danger'}>
                          {row.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(row.created_at)}</td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/admin/customers/${row.id}`}
                          className="inline-flex items-center gap-1 text-sm font-semibold text-coffee-800 hover:underline"
                        >
                          <UserRound className="h-4 w-4" aria-hidden />
                          Open
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {data && total > PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            Showing {start}–{end} of {total}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={offset === 0 || loading}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={offset + PAGE_SIZE >= total || loading}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
