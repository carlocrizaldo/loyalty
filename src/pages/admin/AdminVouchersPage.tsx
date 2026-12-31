import * as React from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Ticket, Undo2 } from 'lucide-react'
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
  Field,
  Input,
  LoadingBlock,
  Modal,
  Select,
  Textarea,
} from '@/components/ui'
import { formatDateTime } from '@/lib/utils'
import type { AdminVoucherRow, Paged, VoucherStatus } from '@/lib/types'

const PAGE_SIZE = 25

function tone(status: VoucherStatus) {
  switch (status) {
    case 'ISSUED':
      return 'success' as const
    case 'REDEEMED':
      return 'info' as const
    case 'REVOKED':
      return 'danger' as const
    default:
      return 'neutral' as const
  }
}

export function AdminVouchersPage() {
  const [status, setStatus] = React.useState('')
  const [query, setQuery] = React.useState('')
  const [submitted, setSubmitted] = React.useState('')
  const [offset, setOffset] = React.useState(0)
  const [data, setData] = React.useState<Paged<AdminVoucherRow> | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const [target, setTarget] = React.useState<AdminVoucherRow | null>(null)
  const [reason, setReason] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [modalErr, setModalErr] = React.useState<string | null>(null)

  const load = React.useCallback(async (st: string, q: string, off: number) => {
    setLoading(true)
    setError(null)
    try {
      setData(await api.adminListVouchers(st || null, q, PAGE_SIZE, off))
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void load(status, submitted, offset)
  }, [load, status, submitted, offset])

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    setOffset(0)
    setSubmitted(query.trim())
  }

  const confirmRevoke = async () => {
    if (!target) return
    if (reason.trim().length < 3) {
      setModalErr('Enter a short reason for revoking the voucher.')
      return
    }
    setBusy(true)
    setModalErr(null)
    try {
      await api.adminRevokeVoucher(target.id, reason.trim())
      setNotice(`Voucher ${target.voucher_code} revoked.`)
      setTarget(null)
      setReason('')
      await load(status, submitted, offset)
    } catch (err) {
      setModalErr(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  const total = data?.total ?? 0

  return (
    <div className="space-y-5">
      <PageHeading title="Vouchers" description="Every reward voucher issued across your branches." />

      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[200px_1fr_auto] sm:items-end">
        <Field label="Status" htmlFor="voucher-status">
          <Select
            id="voucher-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setOffset(0)
            }}
          >
            <option value="">All statuses</option>
            <option value="ISSUED">Issued</option>
            <option value="REDEEMED">Redeemed</option>
            <option value="EXPIRED">Expired</option>
            <option value="REVOKED">Revoked</option>
          </Select>
        </Field>
        <Field label="Search" htmlFor="voucher-query">
          <Input
            id="voucher-query"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Voucher code, customer name, customer code"
            autoComplete="off"
          />
        </Field>
        <Button type="submit" loading={loading}>
          Filter
        </Button>
      </form>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <Card>
        <CardContent className="p-0">
          {loading && !data ? (
            <LoadingBlock />
          ) : !data || data.rows.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No vouchers" description="Vouchers appear when customers complete a stamp card." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                  <tr className="border-b border-coffee-100">
                    <th className="px-4 py-3 font-semibold">Voucher</th>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Reward</th>
                    <th className="px-4 py-3 font-semibold">Validity</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((v) => (
                    <tr key={v.id} className="border-b border-coffee-50 last:border-0 hover:bg-coffee-50/50">
                      <td className="px-4 py-3">
                        <p className="flex items-center gap-1.5 font-mono text-xs font-semibold text-coffee-900">
                          <Ticket className="h-3.5 w-3.5" aria-hidden />
                          {v.voucher_code}
                        </p>
                        <p className="text-xs text-muted-foreground">cycle {v.cycle_number}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/admin/customers/${v.customer_id}`}
                          className="font-semibold text-coffee-800 hover:underline"
                        >
                          {v.customer_name}
                        </Link>
                        <p className="font-mono text-xs text-muted-foreground">{v.customer_code}</p>
                      </td>
                      <td className="px-4 py-3">{v.reward_name}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <p>Issued {formatDateTime(v.issued_at)}</p>
                        <p>
                          {v.redeemed_at
                            ? `Redeemed ${formatDateTime(v.redeemed_at)}${v.redeemed_branch ? ` · ${v.redeemed_branch}` : ''}`
                            : `Expires ${formatDateTime(v.expires_at)}`}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={tone(v.status)}>{v.status}</Badge>
                        {v.revoked_reason ? (
                          <p className="mt-1 text-xs text-muted-foreground">{v.revoked_reason}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {v.status === 'ISSUED' ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setTarget(v)
                              setReason('')
                              setModalErr(null)
                            }}
                          >
                            <Undo2 className="h-4 w-4" aria-hidden />
                            Revoke
                          </Button>
                        ) : null}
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
            Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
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

      <Modal
        open={Boolean(target)}
        onClose={() => {
          if (!busy) setTarget(null)
        }}
        title="Revoke voucher"
        footer={
          <>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmRevoke} loading={busy}>
              Revoke voucher
            </Button>
          </>
        }
      >
        {target ? (
          <p className="text-sm text-coffee-800">
            Voucher <span className="font-mono font-semibold">{target.voucher_code}</span> for{' '}
            <span className="font-semibold">{target.customer_name}</span> will no longer be redeemable at any branch.
          </p>
        ) : null}
        <Field label="Reason" htmlFor="voucher-revoke-reason">
          <Textarea
            id="voucher-revoke-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Duplicate reward"
          />
        </Field>
        {modalErr ? <Alert tone="error">{modalErr}</Alert> : null}
      </Modal>
    </div>
  )
}
