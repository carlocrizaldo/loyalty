import * as React from 'react'
import { Camera, CheckCircle2, Gift, ScanLine, TicketX } from 'lucide-react'
import { api } from '@/lib/api'
import { friendlyError } from '@/lib/errors'
import { PageHeading } from '@/components/AppShell'
import { QrScanner } from '@/components/QrScanner'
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
} from '@/components/ui'
import { useSelectedBranch } from '@/hooks/useSelectedBranch'
import { formatDateTime, newIdempotencyKey } from '@/lib/utils'
import type { RedeemResult, VoucherValidation } from '@/lib/types'

export function RedeemVoucherPage() {
  const { branches, branchId, setBranchId } = useSelectedBranch()
  const [code, setCode] = React.useState('')
  const [validating, setValidating] = React.useState(false)
  const [validateErr, setValidateErr] = React.useState<string | null>(null)
  const [validation, setValidation] = React.useState<VoucherValidation | null>(null)
  const [scanning, setScanning] = React.useState(false)

  const [redeeming, setRedeeming] = React.useState(false)
  const [redeemErr, setRedeemErr] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<RedeemResult | null>(null)
  const [idempotencyKey, setIdempotencyKey] = React.useState(() => newIdempotencyKey('redeem'))

  const reset = () => {
    setValidation(null)
    setValidateErr(null)
    setResult(null)
    setRedeemErr(null)
    setIdempotencyKey(newIdempotencyKey('redeem'))
  }

  const validate = async (rawCode: string) => {
    const value = rawCode.trim()
    if (value.length < 4) {
      setValidateErr('Enter the voucher code shown by the customer.')
      return
    }
    setValidating(true)
    setValidateErr(null)
    setRedeemErr(null)
    setResult(null)
    setValidation(null)
    try {
      const data = await api.validateVoucher(value, branchId)
      setValidation(data)
    } catch (error) {
      setValidateErr(friendlyError(error))
    } finally {
      setValidating(false)
    }
  }

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setScanning(false)
    await validate(code)
  }

  const handleScan = React.useCallback((text: string) => {
    setScanning(false)
    setCode(text)
    void validate(text)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId])

  const redeem = async () => {
    if (!validation || !branchId) return
    setRedeeming(true)
    setRedeemErr(null)
    try {
      const data = await api.redeemVoucher(validation.voucher.voucher_code, branchId, idempotencyKey)
      setResult(data)
      setValidation(null)
      setCode('')
      setIdempotencyKey(newIdempotencyKey('redeem'))
    } catch (error) {
      setRedeemErr(friendlyError(error))
    } finally {
      setRedeeming(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeading
        title="Redeem voucher"
        description="Check a reward voucher and mark it as claimed. A voucher can only be redeemed once."
      />

      {branches.length === 0 ? (
        <Alert tone="warning">
          Your account has no active branch assigned. Ask an administrator to assign you to a branch.
        </Alert>
      ) : (
        <div className="max-w-xs">
          <Field label="Redeeming at branch" htmlFor="redeem-branch">
            <select
              id="redeem-branch"
              value={branchId}
              onChange={(e) => {
                setBranchId(e.target.value)
                setValidation(null)
                setValidateErr(null)
                setResult(null)
              }}
              className="field-input h-10 w-full"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branch_name} ({b.branch_code})
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ScanLine className="h-5 w-5" aria-hidden />
            Voucher code
          </CardTitle>
          <CardDescription>Type the code or scan the QR code from the customer's Rewards screen.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {scanning ? (
            <QrScanner active={scanning} onDetected={handleScan} onClose={() => setScanning(false)} />
          ) : (
            <form className="flex flex-wrap items-end gap-2" onSubmit={onSubmit}>
              <div className="min-w-[220px] flex-1">
                <Field label="Voucher code" htmlFor="voucher-code">
                  <Input
                    id="voucher-code"
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.toUpperCase())
                      reset()
                    }}
                    placeholder="e.g. RWD-7K3M9Q"
                    autoComplete="off"
                    autoCapitalize="characters"
                    className="font-mono uppercase"
                  />
                </Field>
              </div>
              <Button type="submit" loading={validating}>
                Check voucher
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  reset()
                  setScanning(true)
                }}
              >
                <Camera className="h-4 w-4" aria-hidden />
                Scan QR
              </Button>
            </form>
          )}
          {validateErr ? <Alert tone="error">{validateErr}</Alert> : null}
        </CardContent>
      </Card>

      {result ? (
        <Alert tone="success">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div className="space-y-1">
              <p className="font-semibold">
                {result.idempotent ? 'Voucher was already redeemed' : 'Reward redeemed'}
              </p>
              <p>
                {result.reward.reward_name} — {result.customer.full_name} ({result.customer.customer_code})
              </p>
              <p className="text-sm">
                Voucher <span className="font-mono">{result.voucher.voucher_code}</span> ·{' '}
                {result.redemption.redemption_reference} · {formatDateTime(result.redemption.redeemed_at)}
              </p>
            </div>
          </div>
        </Alert>
      ) : null}

      {validation ? (
        <Card className={validation.redeemable ? 'border-emerald-300' : 'border-amber-300'}>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <Gift className="h-5 w-5" aria-hidden />
                {validation.reward.reward_name}
              </CardTitle>
              <Badge
                tone={
                  validation.voucher.status === 'ISSUED'
                    ? 'success'
                    : validation.voucher.status === 'REDEEMED'
                      ? 'info'
                      : validation.voucher.status === 'REVOKED'
                        ? 'danger'
                        : 'neutral'
                }
              >
                {validation.voucher.status}
              </Badge>
            </div>
            <CardDescription>
              <span className="font-mono">{validation.voucher.voucher_code}</span>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {validation.reward.reward_description ? (
              <p className="text-sm text-coffee-800">{validation.reward.reward_description}</p>
            ) : null}
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Customer</dt>
                <dd className="font-semibold text-coffee-900">
                  {validation.customer.full_name}{' '}
                  <span className="font-mono text-xs font-normal text-muted-foreground">
                    {validation.customer.customer_code}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Expires</dt>
                <dd className="font-semibold text-coffee-900">{formatDateTime(validation.voucher.expires_at)}</dd>
              </div>
            </dl>

            {!validation.redeemable ? (
              <Alert tone="warning">
                <div className="flex items-start gap-2">
                  <TicketX className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                  <p>
                    {validation.voucher.status === 'REDEEMED'
                      ? `This voucher was already redeemed${
                          validation.voucher.redeemed_at ? ` on ${formatDateTime(validation.voucher.redeemed_at)}` : ''
                        }.`
                      : validation.voucher.status === 'EXPIRED'
                        ? 'This voucher has expired and can no longer be redeemed.'
                        : validation.voucher.status === 'REVOKED'
                          ? 'This voucher was revoked by an administrator.'
                          : !validation.branch_eligible
                            ? 'This voucher is not valid at this branch. Ask the customer to redeem it at a participating branch.'
                            : 'This voucher is not redeemable.'}
                  </p>
                </div>
              </Alert>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={redeem}
                loading={redeeming}
                disabled={!validation.redeemable || !branchId}
              >
                Confirm redemption
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  reset()
                  setCode('')
                }}
                disabled={redeeming}
              >
                Cancel
              </Button>
            </div>
            {redeemErr ? <Alert tone="error">{redeemErr}</Alert> : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
