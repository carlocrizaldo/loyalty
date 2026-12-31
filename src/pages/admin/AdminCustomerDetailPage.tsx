import * as React from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Gift, Minus, Plus, RefreshCw, Ticket, Undo2 } from 'lucide-react'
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
  Field,
  Input,
  LoadingBlock,
  Modal,
  Select,
  Textarea,
} from '@/components/ui'
import { formatDate, formatDateTime, formatMoney } from '@/lib/utils'
import type { AdminCustomerDetail, ProgramPayload, VoucherStatus } from '@/lib/types'

function voucherTone(status: VoucherStatus) {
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

export function AdminCustomerDetailPage() {
  const { customerId } = useParams<{ customerId: string }>()
  const [detail, setDetail] = React.useState<AdminCustomerDetail | null>(null)
  const [program, setProgram] = React.useState<ProgramPayload | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const [statusDraft, setStatusDraft] = React.useState('ACTIVE')
  const [savingStatus, setSavingStatus] = React.useState(false)

  const [adjustOpen, setAdjustOpen] = React.useState(false)
  const [delta, setDelta] = React.useState('1')
  const [adjustNote, setAdjustNote] = React.useState('')
  const [adjustBusy, setAdjustBusy] = React.useState(false)
  const [adjustErr, setAdjustErr] = React.useState<string | null>(null)

  const [issueOpen, setIssueOpen] = React.useState(false)
  const [issueRewardId, setIssueRewardId] = React.useState('')
  const [issueReason, setIssueReason] = React.useState('')
  const [issueBusy, setIssueBusy] = React.useState(false)
  const [issueErr, setIssueErr] = React.useState<string | null>(null)

  const [revokeTarget, setRevokeTarget] = React.useState<AdminCustomerDetail['vouchers'][number] | null>(null)
  const [revokeReason, setRevokeReason] = React.useState('')
  const [revokeBusy, setRevokeBusy] = React.useState(false)
  const [revokeErr, setRevokeErr] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    if (!customerId) return
    setLoading(true)
    setError(null)
    try {
      const result = await api.adminGetCustomer(customerId)
      setDetail(result)
      setStatusDraft(result.customer.status)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setLoading(false)
    }
  }, [customerId])

  React.useEffect(() => {
    void load()
  }, [load])

  React.useEffect(() => {
    api
      .adminGetProgram()
      .then((p) => {
        setProgram(p)
        if (p.reward) setIssueRewardId(p.reward.id)
      })
      .catch(() => undefined)
  }, [])

  const saveStatus = async () => {
    if (!customerId || !detail) return
    setSavingStatus(true)
    setError(null)
    setNotice(null)
    try {
      await api.adminUpdateCustomerStatus(customerId, statusDraft)
      setNotice(`Customer status set to ${statusDraft}.`)
      await load()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setSavingStatus(false)
    }
  }

  const submitAdjust = async () => {
    if (!customerId) return
    const value = Number(delta)
    if (!Number.isInteger(value) || value === 0) {
      setAdjustErr('Enter a non-zero whole number (use a minus sign to deduct).')
      return
    }
    if (adjustNote.trim().length < 3) {
      setAdjustErr('Describe why the balance is being adjusted.')
      return
    }
    setAdjustBusy(true)
    setAdjustErr(null)
    try {
      const result = await api.adminAdjustStamps(customerId, value, adjustNote.trim())
      setNotice(`Stamp balance adjusted. New balance: ${result.balance}.`)
      setAdjustOpen(false)
      setDelta('1')
      setAdjustNote('')
      await load()
    } catch (err) {
      setAdjustErr(friendlyError(err))
    } finally {
      setAdjustBusy(false)
    }
  }

  const submitIssue = async () => {
    if (!customerId || !issueRewardId) return
    if (issueReason.trim().length < 3) {
      setIssueErr('Enter a short reason for issuing the voucher.')
      return
    }
    setIssueBusy(true)
    setIssueErr(null)
    try {
      const result = await api.adminIssueVoucher(customerId, issueRewardId, issueReason.trim())
      setNotice(`Voucher ${result.voucher.voucher_code} issued.`)
      setIssueOpen(false)
      setIssueReason('')
      await load()
    } catch (err) {
      setIssueErr(friendlyError(err))
    } finally {
      setIssueBusy(false)
    }
  }

  const submitRevoke = async () => {
    if (!revokeTarget) return
    if (revokeReason.trim().length < 3) {
      setRevokeErr('Enter a short reason for revoking the voucher.')
      return
    }
    setRevokeBusy(true)
    setRevokeErr(null)
    try {
      await api.adminRevokeVoucher(revokeTarget.id, revokeReason.trim())
      setNotice(`Voucher ${revokeTarget.voucher_code} revoked.`)
      setRevokeTarget(null)
      setRevokeReason('')
      await load()
    } catch (err) {
      setRevokeErr(friendlyError(err))
    } finally {
      setRevokeBusy(false)
    }
  }

  if (loading && !detail) {
    return (
      <div className="space-y-5">
        <PageHeading title="Customer" />
        <LoadingBlock />
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="space-y-5">
        <PageHeading title="Customer" />
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Link to="/admin/customers" className="inline-flex items-center gap-1 text-sm font-semibold text-coffee-800 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to customers
        </Link>
      </div>
    )
  }

  const { customer, loyalty } = detail

  return (
    <div className="space-y-5">
      <Link
        to="/admin/customers"
        className="inline-flex items-center gap-1 text-sm font-semibold text-coffee-800 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to customers
      </Link>

      <PageHeading
        title={customer.full_name}
        description={`${customer.customer_code} · joined ${formatDate(customer.created_at)}`}
        actions={
          <>
            <Button variant="outline" onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-4 w-4" aria-hidden />
              Refresh
            </Button>
            <Button variant="outline" onClick={() => setAdjustOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden />
              Adjust stamps
            </Button>
            <Button variant="outline" onClick={() => setIssueOpen(true)} disabled={!program?.reward}>
              <Gift className="h-4 w-4" aria-hidden />
              Issue voucher
            </Button>
          </>
        }
      />

      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <dl className="grid grid-cols-2 gap-2">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Email</dt>
                <dd className="font-medium text-coffee-900">{customer.email ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Phone</dt>
                <dd className="font-medium text-coffee-900">{customer.phone ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Status</dt>
                <dd>
                  <Badge tone={customer.status === 'ACTIVE' ? 'success' : customer.status === 'SUSPENDED' ? 'warning' : 'danger'}>
                    {customer.status}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Deleted</dt>
                <dd className="font-medium text-coffee-900">
                  {customer.deleted_at ? formatDateTime(customer.deleted_at) : '—'}
                </dd>
              </div>
            </dl>
            {customer.status !== 'DELETED' ? (
              <div className="flex flex-wrap items-end gap-2 border-t border-coffee-100 pt-3">
                <div className="min-w-[160px]">
                  <Field label="Change status" htmlFor="customer-status">
                    <Select id="customer-status" value={statusDraft} onChange={(e) => setStatusDraft(e.target.value)}>
                      <option value="ACTIVE">Active</option>
                      <option value="SUSPENDED">Suspended</option>
                    </Select>
                  </Field>
                </div>
                <Button onClick={saveStatus} loading={savingStatus} disabled={statusDraft === customer.status}>
                  Save status
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Loyalty progress</CardTitle>
            <CardDescription>
              {loyalty ? `${loyalty.program_name} · v${loyalty.program_version}` : 'No loyalty record yet.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {loyalty ? (
              <>
                <p className="text-3xl font-extrabold text-coffee-900">
                  {loyalty.current_stamp_balance}
                  <span className="text-base font-semibold text-muted-foreground"> / {loyalty.stamps_required} stamps</span>
                </p>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-coffee-100">
                  <div
                    className="h-full rounded-full bg-coffee-600"
                    style={{
                      width: `${Math.min(100, (loyalty.current_stamp_balance / Math.max(1, loyalty.stamps_required)) * 100)}%`,
                    }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Cycle {loyalty.current_cycle_number} · updated {formatDateTime(loyalty.updated_at)}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">The customer has not started collecting stamps.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Ticket className="h-5 w-5" aria-hidden />
            Vouchers
          </CardTitle>
          <CardDescription>{detail.vouchers.length} voucher(s) on record.</CardDescription>
        </CardHeader>
        <CardContent>
          {detail.vouchers.length === 0 ? (
            <p className="text-sm text-muted-foreground">No vouchers yet.</p>
          ) : (
            <div className="divide-y divide-coffee-100">
              {detail.vouchers.map((v) => (
                <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="text-sm font-bold text-coffee-900">
                      {v.reward_name}{' '}
                      <span className="font-mono text-xs font-normal text-muted-foreground">{v.voucher_code}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Issued {formatDateTime(v.issued_at)} · expires {formatDateTime(v.expires_at)}
                      {v.redeemed_at ? ` · redeemed ${formatDateTime(v.redeemed_at)}` : ''}
                      {v.revoked_reason ? ` · revoked: ${v.revoked_reason}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={voucherTone(v.status)}>{v.status}</Badge>
                    {v.status === 'ISSUED' ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setRevokeTarget(v)
                          setRevokeReason('')
                          setRevokeErr(null)
                        }}
                      >
                        <Undo2 className="h-4 w-4" aria-hidden />
                        Revoke
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Stamp transactions</CardTitle>
          </CardHeader>
          <CardContent>
            {detail.transactions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No transactions.</p>
            ) : (
              <div className="divide-y divide-coffee-100 text-sm">
                {detail.transactions.map((t) => (
                  <div key={t.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{t.transaction_reference}</span>
                      <Badge tone={t.transaction_status === 'REVERSED' ? 'danger' : 'success'}>
                        {t.transaction_status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(t.created_at)} · {t.branch_name}
                      {t.cashier_name ? ` · ${t.cashier_name}` : ''}
                      {t.purchase_amount != null ? ` · ${formatMoney(t.purchase_amount)}` : ''}
                    </p>
                    {t.reversal_reason ? (
                      <p className="text-xs text-red-700">Reversed: {t.reversal_reason}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Stamp ledger</CardTitle>
          </CardHeader>
          <CardContent>
            {detail.ledger.length === 0 ? (
              <p className="text-sm text-muted-foreground">No ledger entries.</p>
            ) : (
              <div className="divide-y divide-coffee-100 text-sm">
                {detail.ledger.map((entry) => (
                  <div key={entry.id} className="flex items-start justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold text-coffee-900">{entry.entry_type}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(entry.created_at)}
                        {entry.description ? ` · ${entry.description}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className={entry.stamp_quantity >= 0 ? 'font-semibold text-emerald-700' : 'font-semibold text-red-700'}>
                        {entry.stamp_quantity >= 0 ? '+' : ''}
                        {entry.stamp_quantity}
                      </span>
                      <p className="text-xs text-muted-foreground">bal {entry.balance_after}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Redemptions</CardTitle>
        </CardHeader>
        <CardContent>
          {detail.redemptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No redemptions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                  <tr className="border-b border-coffee-100">
                    <th className="py-2 pr-3 font-semibold">Reference</th>
                    <th className="py-2 pr-3 font-semibold">Reward</th>
                    <th className="py-2 pr-3 font-semibold">Voucher</th>
                    <th className="py-2 pr-3 font-semibold">Branch</th>
                    <th className="py-2 font-semibold">Redeemed</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.redemptions.map((r) => (
                    <tr key={r.id} className="border-b border-coffee-50 last:border-0">
                      <td className="py-2 pr-3 font-mono text-xs">{r.redemption_reference}</td>
                      <td className="py-2 pr-3">{r.reward_name}</td>
                      <td className="py-2 pr-3 font-mono text-xs">{r.voucher_code}</td>
                      <td className="py-2 pr-3">{r.branch_name}</td>
                      <td className="py-2">{formatDateTime(r.redeemed_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={adjustOpen}
        onClose={() => {
          if (!adjustBusy) setAdjustOpen(false)
        }}
        title="Adjust stamp balance"
        footer={
          <>
            <Button variant="outline" onClick={() => setAdjustOpen(false)} disabled={adjustBusy}>
              Cancel
            </Button>
            <Button onClick={submitAdjust} loading={adjustBusy}>
              Apply adjustment
            </Button>
          </>
        }
      >
        <p className="text-sm text-coffee-800">
          Use a positive number to add stamps or a negative number to deduct. Adjustments are written to the audit log.
        </p>
        <Field label="Stamps (+ / −)" htmlFor="adjust-delta">
          <Input id="adjust-delta" value={delta} onChange={(e) => setDelta(e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Reason" htmlFor="adjust-note">
          <Textarea
            id="adjust-note"
            value={adjustNote}
            onChange={(e) => setAdjustNote(e.target.value)}
            placeholder="e.g. Goodwill correction for missed stamp"
          />
        </Field>
        {adjustErr ? <Alert tone="error">{adjustErr}</Alert> : null}
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Minus className="h-3.5 w-3.5" aria-hidden /> Negative deducts
          <Plus className="ml-2 h-3.5 w-3.5" aria-hidden /> Positive adds
        </div>
      </Modal>

      <Modal
        open={issueOpen}
        onClose={() => {
          if (!issueBusy) setIssueOpen(false)
        }}
        title="Issue reward voucher"
        footer={
          <>
            <Button variant="outline" onClick={() => setIssueOpen(false)} disabled={issueBusy}>
              Cancel
            </Button>
            <Button onClick={submitIssue} loading={issueBusy} disabled={!issueRewardId}>
              Issue voucher
            </Button>
          </>
        }
      >
        <p className="text-sm text-coffee-800">
          Issues a voucher directly without consuming stamps. The action is recorded in the audit log.
        </p>
        <Field label="Reward" htmlFor="issue-reward">
          <Select id="issue-reward" value={issueRewardId} onChange={(e) => setIssueRewardId(e.target.value)}>
            {program?.reward ? (
              <option value={program.reward.id}>{program.reward.reward_name}</option>
            ) : (
              <option value="">No active reward</option>
            )}
          </Select>
        </Field>
        <Field label="Reason" htmlFor="issue-reason">
          <Textarea
            id="issue-reason"
            value={issueReason}
            onChange={(e) => setIssueReason(e.target.value)}
            placeholder="e.g. Replacement for missing reward"
          />
        </Field>
        {issueErr ? <Alert tone="error">{issueErr}</Alert> : null}
      </Modal>

      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => {
          if (!revokeBusy) setRevokeTarget(null)
        }}
        title="Revoke voucher"
        footer={
          <>
            <Button variant="outline" onClick={() => setRevokeTarget(null)} disabled={revokeBusy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={submitRevoke} loading={revokeBusy}>
              Revoke voucher
            </Button>
          </>
        }
      >
        {revokeTarget ? (
          <p className="text-sm text-coffee-800">
            Voucher <span className="font-mono">{revokeTarget.voucher_code}</span> will no longer be redeemable at any
            branch.
          </p>
        ) : null}
        <Field label="Reason" htmlFor="revoke-reason">
          <Textarea
            id="revoke-reason"
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            placeholder="e.g. Issued in error"
          />
        </Field>
        {revokeErr ? <Alert tone="error">{revokeErr}</Alert> : null}
      </Modal>
    </div>
  )
}
