import * as React from 'react'
import { CheckCircle2, Coffee, Search, Stamp, Undo2, UserCheck } from 'lucide-react'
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
  Modal,
  Select,
  Textarea,
} from '@/components/ui'
import { useSelectedBranch } from '@/hooks/useSelectedBranch'
import { formatDateTime, formatMoney, newIdempotencyKey } from '@/lib/utils'
import type { IssueStampResult, LoyaltyLookupRow, StaffTransactionRow } from '@/lib/types'

export function IssueStampPage() {
  const { role } = useAuth()
  const { branches, branchId, setBranchId } = useSelectedBranch()
  const canReverse = role === 'manager' || role === 'super_admin'

  const [query, setQuery] = React.useState('')
  const [searching, setSearching] = React.useState(false)
  const [searchErr, setSearchErr] = React.useState<string | null>(null)
  const [results, setResults] = React.useState<LoyaltyLookupRow[] | null>(null)
  const [selected, setSelected] = React.useState<LoyaltyLookupRow | null>(null)

  const [receipt, setReceipt] = React.useState('')
  const [amount, setAmount] = React.useState('')
  const [notes, setNotes] = React.useState('')
  const [issuing, setIssuing] = React.useState(false)
  const [issueErr, setIssueErr] = React.useState<string | null>(null)
  const [issued, setIssued] = React.useState<IssueStampResult | null>(null)
  const [idempotencyKey, setIdempotencyKey] = React.useState(() => newIdempotencyKey('stamp'))

  const [recent, setRecent] = React.useState<StaffTransactionRow[]>([])
  const [recentBusy, setRecentBusy] = React.useState(false)
  const [recentErr, setRecentErr] = React.useState<string | null>(null)

  const [reverseTarget, setReverseTarget] = React.useState<StaffTransactionRow | null>(null)
  const [reverseReason, setReverseReason] = React.useState('')
  const [reversing, setReversing] = React.useState(false)
  const [reverseErr, setReverseErr] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const loadRecent = React.useCallback(async () => {
    if (!branchId) {
      setRecent([])
      return
    }
    setRecentBusy(true)
    setRecentErr(null)
    try {
      const rows = await api.staffRecentTransactions(branchId, 20)
      setRecent(Array.isArray(rows) ? rows : [])
    } catch (error) {
      setRecentErr(friendlyError(error))
    } finally {
      setRecentBusy(false)
    }
  }, [branchId])

  React.useEffect(() => {
    void loadRecent()
  }, [loadRecent])

  const search = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setSearchErr('Enter at least 2 characters of the customer name, code, phone or email.')
      return
    }
    setSearching(true)
    setSearchErr(null)
    setIssued(null)
    setNotice(null)
    try {
      const rows = await api.lookupCustomer(trimmed, branchId || null, 10)
      setResults(Array.isArray(rows) ? rows : [])
      if (!rows || rows.length === 0) setSelected(null)
    } catch (error) {
      setSearchErr(friendlyError(error))
      setResults(null)
    } finally {
      setSearching(false)
    }
  }

  const pickCustomer = (row: LoyaltyLookupRow) => {
    setSelected(row)
    setIssued(null)
    setIssueErr(null)
    setNotice(null)
    setIdempotencyKey(newIdempotencyKey('stamp'))
    setReceipt('')
    setAmount('')
    setNotes('')
  }

  const submitStamp = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!selected || !branchId) return
    setIssuing(true)
    setIssueErr(null)
    setIssued(null)
    setNotice(null)
    const parsedAmount = amount.trim() ? Number(amount) : null
    if (parsedAmount !== null && (Number.isNaN(parsedAmount) || parsedAmount < 0)) {
      setIssueErr('Purchase amount must be a positive number or left blank.')
      setIssuing(false)
      return
    }
    try {
      const result = await api.issueStamp({
        customerId: selected.id,
        branchId,
        receiptReference: receipt.trim(),
        purchaseAmount: parsedAmount,
        notes: notes.trim() ? notes.trim() : null,
        idempotencyKey,
      })
      setIssued(result)
      setSelected({
        ...selected,
        stamp_balance: result.stamp.balance,
        stamps_required: result.stamp.stamps_required,
      })
      setIdempotencyKey(newIdempotencyKey('stamp'))
      setReceipt('')
      setAmount('')
      setNotes('')
      void loadRecent()
    } catch (error) {
      setIssueErr(friendlyError(error))
    } finally {
      setIssuing(false)
    }
  }

  const confirmReverse = async () => {
    if (!reverseTarget) return
    if (reverseReason.trim().length < 3) {
      setReverseErr('Please enter a short reason for the reversal.')
      return
    }
    setReversing(true)
    setReverseErr(null)
    try {
      const result = await api.reverseTransaction(reverseTarget.id, reverseReason.trim())
      setNotice(
        `Transaction ${reverseTarget.transaction_reference} reversed. Balance is now ${result.balance}.` +
          (result.voucher_revoked ? ' The reward voucher it produced was revoked.' : ''),
      )
      setReverseTarget(null)
      setReverseReason('')
      void loadRecent()
    } catch (error) {
      setReverseErr(friendlyError(error))
    } finally {
      setReversing(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeading
        title="Issue stamp"
        description="Find the customer, confirm their purchase, and add one stamp to their card."
      />

      {branches.length === 0 ? (
        <Alert tone="warning">
          Your account has no active branch assigned. Ask an administrator to assign you to a branch.
        </Alert>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Branch" htmlFor="branch">
            <Select
              id="branch"
              value={branchId}
              onChange={(e) => {
                setBranchId(e.target.value)
                setSelected(null)
                setIssued(null)
                setResults(null)
              }}
              className="min-w-[220px]"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branch_name} ({b.branch_code})
                </option>
              ))}
            </Select>
          </Field>
          <p className="pb-2 text-xs text-muted-foreground">
            Only customers of the selected branch are affected.
          </p>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="h-5 w-5" aria-hidden />
            Find customer
          </CardTitle>
          <CardDescription>Search by name, customer code, phone number, email, or scan their QR code.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form className="flex flex-wrap items-end gap-2" onSubmit={search}>
            <div className="min-w-[220px] flex-1">
              <Field label="Customer" htmlFor="lookup">
                <Input
                  id="lookup"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. Maria, CUS-000123, 09xx…"
                  autoComplete="off"
                />
              </Field>
            </div>
            <Button type="submit" loading={searching}>
              <Search className="h-4 w-4" aria-hidden />
              Search
            </Button>
          </form>
          {searchErr ? <Alert tone="error">{searchErr}</Alert> : null}

          {results !== null && results.length === 0 ? (
            <EmptyState
              title="No matching customers"
              description="Check the spelling or ask the customer to show their QR code in their account."
            />
          ) : null}

          {results && results.length > 0 ? (
            <div className="divide-y divide-coffee-100 rounded-lg border border-coffee-200">
              {results.map((row) => {
                const isSelected = selected?.id === row.id
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => pickCustomer(row)}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left transition ${
                      isSelected ? 'bg-coffee-50' : 'hover:bg-coffee-50/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-coffee-900">{row.full_name}</p>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">{row.customer_code}</span>
                        {row.phone ? ` · ${row.phone}` : ''}
                        {row.email ? ` · ${row.email}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="brand">
                        {row.stamp_balance}/{row.stamps_required} stamps
                      </Badge>
                      {row.status !== 'ACTIVE' ? <Badge tone="warning">{row.status}</Badge> : null}
                      {isSelected ? <UserCheck className="h-4 w-4 text-coffee-800" aria-hidden /> : null}
                    </div>
                  </button>
                )
              })}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {selected ? (
        <Card className="border-coffee-300">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Stamp className="h-5 w-5" aria-hidden />
              Add stamp for {selected.full_name}
            </CardTitle>
            <CardDescription>
              <span className="font-mono">{selected.customer_code}</span> · {selected.stamp_balance} of{' '}
              {selected.stamps_required} stamps collected · cycle {selected.cycle_number}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Receipt / order reference" htmlFor="receipt" hint="From the POS receipt.">
                <Input
                  id="receipt"
                  value={receipt}
                  onChange={(e) => setReceipt(e.target.value)}
                  placeholder="OR-00012345"
                  required
                />
              </Field>
              <Field label="Purchase amount (PHP)" htmlFor="amount" hint="Optional.">
                <Input
                  id="amount"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  inputMode="decimal"
                  placeholder="0.00"
                />
              </Field>
              <Field label="Notes" htmlFor="notes" hint="Optional. Visible to staff only.">
                <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. dine-in" />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={submitStamp} loading={issuing} disabled={!receipt.trim() || !branchId}>
                <Stamp className="h-4 w-4" aria-hidden />
                Add 1 stamp
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setSelected(null)
                  setIssued(null)
                  setIssueErr(null)
                }}
              >
                Cancel
              </Button>
            </div>
            {issueErr ? <Alert tone="error">{issueErr}</Alert> : null}
            {issued ? (
              <Alert tone="success">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      {issued.idempotent ? 'Already recorded' : 'Stamp added'} ·{' '}
                      {issued.transaction.transaction_reference}
                    </p>
                    <p>
                      {issued.customer.full_name} now has {issued.stamp.balance} of{' '}
                      {issued.stamp.stamps_required} stamps.
                    </p>
                    {issued.voucher ? (
                      <p className="font-semibold">
                        Reward unlocked! Voucher {issued.voucher.voucher_code} — valid until{' '}
                        {formatDateTime(issued.voucher.expires_at)}.
                      </p>
                    ) : null}
                  </div>
                </div>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Coffee className="h-5 w-5" aria-hidden />
                Recent transactions
              </CardTitle>
              <CardDescription>Latest stamp activity at this branch.</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => void loadRecent()} loading={recentBusy}>
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {recentErr ? <Alert tone="error">{recentErr}</Alert> : null}
          {!recentErr && recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {recentBusy ? 'Loading…' : 'No transactions recorded at this branch yet.'}
            </p>
          ) : (
            <div className="divide-y divide-coffee-100">
              {recent.map((t) => (
                <div key={t.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-coffee-900">
                      {t.customer_name}{' '}
                      <span className="font-mono text-xs font-normal text-muted-foreground">
                        {t.customer_code}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(t.created_at)}
                      {t.cashier_name ? ` · by ${t.cashier_name}` : ''}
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
                    {t.transaction_status === 'REVERSED' ? (
                      <Badge tone="danger">Reversed</Badge>
                    ) : (
                      <Badge tone="success">Stamped</Badge>
                    )}
                    {canReverse && t.transaction_status !== 'REVERSED' ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setReverseTarget(t)
                          setReverseReason('')
                          setReverseErr(null)
                        }}
                      >
                        <Undo2 className="h-4 w-4" aria-hidden />
                        Reverse
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={Boolean(reverseTarget)}
        onClose={() => {
          if (!reversing) setReverseTarget(null)
        }}
        title="Reverse this stamp?"
        footer={
          <>
            <Button variant="outline" onClick={() => setReverseTarget(null)} disabled={reversing}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmReverse} loading={reversing}>
              Reverse transaction
            </Button>
          </>
        }
      >
        {reverseTarget ? (
          <p className="text-sm text-coffee-800">
            This removes the stamp from{' '}
            <span className="font-semibold">{reverseTarget.customer_name}</span> (
            {reverseTarget.transaction_reference}). If that stamp produced a reward voucher, the voucher is revoked
            too — unless it was already redeemed.
          </p>
        ) : null}
        <Field label="Reason" htmlFor="reverse-reason">
          <Textarea
            id="reverse-reason"
            value={reverseReason}
            onChange={(e) => setReverseReason(e.target.value)}
            placeholder="e.g. Duplicate entry"
          />
        </Field>
        {reverseErr ? <Alert tone="error">{reverseErr}</Alert> : null}
      </Modal>
    </div>
  )
}
