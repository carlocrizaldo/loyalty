import * as React from 'react'
import { ChevronLeft, ChevronRight, RefreshCw, ShieldCheck } from 'lucide-react'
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
  Select,
} from '@/components/ui'
import { formatDateTime, statusLabel } from '@/lib/utils'
import type { AuditRow, Paged } from '@/lib/types'

const PAGE_SIZE = 50

const ACTIONS = [
  'STAMP_ISSUED',
  'TRANSACTION_REVERSED',
  'VOUCHER_ISSUED',
  'VOUCHER_REDEEMED',
  'VOUCHER_REVOKED',
  'VOUCHER_EXPIRED',
  'PROGRAM_CREATED',
  'PROGRAM_UPDATED',
  'PROGRAM_VERSION_CREATED',
  'PROGRAM_BRANCHES_UPDATED',
  'BRANCH_CREATED',
  'BRANCH_UPDATED',
  'STAFF_CREATED',
  'STAFF_UPDATED',
  'STAFF_BRANCHES_UPDATED',
  'CUSTOMER_STATUS_UPDATED',
  'STAMPS_ADJUSTED',
]

function actorTone(actor: string) {
  switch (actor) {
    case 'staff':
      return 'info' as const
    case 'customer':
      return 'success' as const
    case 'system':
      return 'neutral' as const
    default:
      return 'neutral' as const
  }
}

function summarise(details: Record<string, unknown> | null): string {
  if (!details) return '—'
  const entries = Object.entries(details)
  if (entries.length === 0) return '—'
  return entries
    .map(([key, value]) => {
      const rendered =
        typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
          ? String(value)
          : JSON.stringify(value)
      return `${key}: ${rendered.length > 60 ? `${rendered.slice(0, 57)}…` : rendered}`
    })
    .join(' · ')
}

export function AdminAuditPage() {
  const [action, setAction] = React.useState('')
  const [customAction, setCustomAction] = React.useState('')
  const [offset, setOffset] = React.useState(0)
  const [data, setData] = React.useState<Paged<AuditRow> | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [expanded, setExpanded] = React.useState<string | null>(null)

  const appliedAction = (action === '__custom' ? customAction.trim() : action).toUpperCase() || null

  const load = React.useCallback(async (filter: string | null, off: number) => {
    setLoading(true)
    setError(null)
    try {
      setData(await api.adminListAudit(PAGE_SIZE, off, filter))
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void load(appliedAction, offset)
  }, [load, appliedAction, offset])

  const total = data?.total ?? 0
  const rows = data?.rows ?? []
  const page = Math.floor(offset / PAGE_SIZE) + 1
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="space-y-5">
      <PageHeading
        title="Audit log"
        description="A permanent record of every privileged action taken in the system."
        actions={
          <Button variant="outline" onClick={() => void load(appliedAction, offset)} disabled={loading}>
            <RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
            Refresh
          </Button>
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-[260px_1fr] sm:items-end">
        <Field label="Action filter" htmlFor="audit-action">
          <Select
            id="audit-action"
            value={action}
            onChange={(e) => {
              setAction(e.target.value)
              setOffset(0)
            }}
          >
            <option value="">All actions</option>
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {statusLabel(a)}
              </option>
            ))}
            <option value="__custom">Custom action code…</option>
          </Select>
        </Field>
        {action === '__custom' ? (
          <div className="max-w-sm">
            <Field label="Action code" htmlFor="audit-custom">
              <Input
                id="audit-custom"
                value={customAction}
                onChange={(e) => {
                  setCustomAction(e.target.value.toUpperCase())
                  setOffset(0)
                }}
                placeholder="STAMP_ISSUED"
              />
            </Field>
          </div>
        ) : null}
      </div>

      {loading ? (
        <LoadingBlock label="Loading audit entries…" />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No audit entries"
          description="Privileged actions will appear here as soon as they happen."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-coffee-100 bg-coffee-50 text-xs uppercase tracking-wide text-coffee-600">
                  <tr>
                    <th className="px-4 py-3">When</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-coffee-50">
                  {rows.map((row) => (
                    <tr
                      key={row.id}
                      className="cursor-pointer align-top hover:bg-coffee-50/60"
                      onClick={() => setExpanded((cur) => (cur === row.id ? null : row.id))}
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-coffee-700">{formatDateTime(row.created_at)}</td>
                      <td className="px-4 py-3">
                        <Badge tone={actorTone(row.actor_type)}>{row.actor_type}</Badge>
                        <div className="mt-1 text-xs text-coffee-700">{row.actor_name}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-coffee-900">{row.action}</td>
                      <td className="px-4 py-3 text-xs text-coffee-600">
                        <div>{row.entity_type ?? '—'}</div>
                        {row.entity_id ? (
                          <div className="font-mono text-[11px] text-coffee-400">{row.entity_id.slice(0, 8)}…</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-xs text-coffee-600">
                        {expanded === row.id ? (
                          <pre className="max-w-md overflow-x-auto rounded bg-coffee-50 p-2 font-mono text-[11px] leading-relaxed text-coffee-800">
                            {JSON.stringify(row.details ?? {}, null, 2)}
                          </pre>
                        ) : (
                          summarise(row.details)
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-coffee-100 px-4 py-3 text-sm text-coffee-600">
              <span>
                Page {page} of {pages} · {total} {total === 1 ? 'entry' : 'entries'}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset === 0 || loading}
                  onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset + PAGE_SIZE >= total || loading}
                  onClick={() => setOffset((o) => o + PAGE_SIZE)}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <p className="flex items-center gap-2 text-xs text-coffee-500">
        <ShieldCheck className="h-3.5 w-3.5" />
        Audit entries are append-only and cannot be edited or deleted from the app.
      </p>
    </div>
  )
}
