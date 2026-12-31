import * as React from 'react'
import { Building2, MapPin, Phone, Plus, UsersRound } from 'lucide-react'
import { api } from '@/lib/api'
import { friendlyError } from '@/lib/errors'
import { isSuperAdmin } from '@/lib/routing'
import { useAuth } from '@/context/AuthContext'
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
} from '@/components/ui'
import { formatDate } from '@/lib/utils'
import type { AdminBranchRow } from '@/lib/types'

interface Draft {
  id: string | null
  code: string
  name: string
  address: string
  contact: string
  status: string
}

const EMPTY_DRAFT: Draft = { id: null, code: '', name: '', address: '', contact: '', status: 'ACTIVE' }

export function AdminBranchesPage() {
  const { role } = useAuth()
  const canEdit = isSuperAdmin(role)

  const [rows, setRows] = React.useState<AdminBranchRow[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const [draft, setDraft] = React.useState<Draft | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [formError, setFormError] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await api.adminListBranches())
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void load()
  }, [load])

  const openCreate = () => {
    setDraft({ ...EMPTY_DRAFT })
    setFormError(null)
  }

  const openEdit = (row: AdminBranchRow) => {
    setDraft({
      id: row.id,
      code: row.branch_code,
      name: row.branch_name,
      address: row.address ?? '',
      contact: row.contact_number ?? '',
      status: row.status,
    })
    setFormError(null)
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft) return
    const code = draft.code.trim()
    const name = draft.name.trim()
    if (code.length < 2) {
      setFormError('Branch code must be at least 2 characters.')
      return
    }
    if (name.length < 2) {
      setFormError('Branch name must be at least 2 characters.')
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      await api.adminUpsertBranch({
        id: draft.id,
        code,
        name,
        address: draft.address.trim() || null,
        contact: draft.contact.trim() || null,
        status: draft.status,
      })
      setNotice(draft.id ? `Branch ${code.toUpperCase()} updated.` : `Branch ${code.toUpperCase()} created.`)
      setDraft(null)
      await load()
    } catch (err) {
      setFormError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  const activeCount = rows.filter((r) => r.status === 'ACTIVE').length

  return (
    <div className="space-y-5">
      <PageHeading
        title="Branches"
        description="Every location that participates in the loyalty programme."
        actions={
          canEdit ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              New branch
            </Button>
          ) : null
        }
      />

      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {!canEdit ? (
        <Alert tone="info">
          Only a super admin can add or edit branches. You can still review every branch below.
        </Alert>
      ) : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Building2 className="h-8 w-8 text-coffee-600" />
            <div>
              <div className="text-2xl font-bold text-coffee-900">{rows.length}</div>
              <div className="text-xs uppercase tracking-wide text-coffee-500">Total branches</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <MapPin className="h-8 w-8 text-emerald-600" />
            <div>
              <div className="text-2xl font-bold text-coffee-900">{activeCount}</div>
              <div className="text-xs uppercase tracking-wide text-coffee-500">Active</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <UsersRound className="h-8 w-8 text-coffee-600" />
            <div>
              <div className="text-2xl font-bold text-coffee-900">
                {rows.reduce((sum, r) => sum + (r.staff_count ?? 0), 0)}
              </div>
              <div className="text-xs uppercase tracking-wide text-coffee-500">Assigned staff</div>
            </div>
          </CardContent>
        </Card>
      </div>

      {loading ? (
        <LoadingBlock label="Loading branches…" />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No branches yet"
          description={canEdit ? 'Create your first branch so staff can be assigned to it.' : 'Ask a super admin to create branches.'}
          action={
            canEdit ? (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                New branch
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-coffee-100 bg-coffee-50 text-xs uppercase tracking-wide text-coffee-600">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Branch</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Staff</th>
                    <th className="px-4 py-3">Created</th>
                    {canEdit ? <th className="px-4 py-3 text-right">Actions</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-coffee-50">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-coffee-50/60">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-coffee-800">{row.branch_code}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-coffee-900">{row.branch_name}</div>
                        {row.address ? (
                          <div className="mt-0.5 text-xs text-coffee-500">{row.address}</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-coffee-700">
                        {row.contact_number ? (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-coffee-400" />
                            {row.contact_number}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={row.status === 'ACTIVE' ? 'success' : 'neutral'}>{row.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-coffee-900">{row.staff_count ?? 0}</td>
                      <td className="px-4 py-3 text-coffee-600">{formatDate(row.created_at)}</td>
                      {canEdit ? (
                        <td className="px-4 py-3 text-right">
                          <Button variant="ghost" size="sm" onClick={() => openEdit(row)}>
                            Edit
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <Modal
        open={draft !== null}
        onClose={() => {
          if (!busy) setDraft(null)
        }}
        title={draft?.id ? 'Edit branch' : 'New branch'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDraft(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="branch-form" disabled={busy}>
              {busy ? 'Saving…' : draft?.id ? 'Save changes' : 'Create branch'}
            </Button>
          </>
        }
      >
        {formError ? <Alert tone="error">{formError}</Alert> : null}
        <form id="branch-form" onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Branch code" htmlFor="branch-code">
              <Input
                id="branch-code"
                value={draft?.code ?? ''}
                onChange={(e) => setDraft((d) => (d ? { ...d, code: e.target.value.toUpperCase() } : d))}
                placeholder="BR-003"
                maxLength={20}
                required
              />
            </Field>
            <Field label="Status" htmlFor="branch-status">
              <Select
                id="branch-status"
                value={draft?.status ?? 'ACTIVE'}
                onChange={(e) => setDraft((d) => (d ? { ...d, status: e.target.value } : d))}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </Field>
          </div>
          <Field label="Branch name" htmlFor="branch-name">
            <Input
              id="branch-name"
              value={draft?.name ?? ''}
              onChange={(e) => setDraft((d) => (d ? { ...d, name: e.target.value } : d))}
              placeholder="Harbor Point Branch"
              maxLength={120}
              required
            />
          </Field>
          <Field label="Address (optional)" htmlFor="branch-address">
            <Input
              id="branch-address"
              value={draft?.address ?? ''}
              onChange={(e) => setDraft((d) => (d ? { ...d, address: e.target.value } : d))}
              placeholder="123 Harbor Rd, City"
              maxLength={240}
            />
          </Field>
          <Field label="Contact number (optional)" htmlFor="branch-contact">
            <Input
              id="branch-contact"
              value={draft?.contact ?? ''}
              onChange={(e) => setDraft((d) => (d ? { ...d, contact: e.target.value } : d))}
              placeholder="+63 900 000 0000"
              maxLength={40}
            />
          </Field>
        </form>
      </Modal>
    </div>
  )
}
