import * as React from 'react'
import { Building2, RefreshCw, UserPlus, UsersRound } from 'lucide-react'
import { api } from '@/lib/api'
import { friendlyError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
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
} from '@/components/ui'
import { formatDate } from '@/lib/utils'
import type { AdminBranchRow, AdminStaffRow, StaffRole } from '@/lib/types'

const roleLabel: Record<string, string> = {
  super_admin: 'Super admin',
  manager: 'Manager',
  cashier: 'Cashier',
}

async function edgeError(error: unknown): Promise<string> {
  const ctx = (error as { context?: { json?: () => Promise<unknown> } } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = (await ctx.json()) as { error?: { code?: string; message?: string } | string }
      if (typeof body?.error === 'string') return body.error
      if (body?.error?.code) return friendlyError({ message: body.error.code })
      if (body?.error?.message) return body.error.message
    } catch {
      // fall through
    }
  }
  return friendlyError(error)
}

export function AdminStaffPage() {
  const [staff, setStaff] = React.useState<AdminStaffRow[]>([])
  const [branches, setBranches] = React.useState<AdminBranchRow[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const [createOpen, setCreateOpen] = React.useState(false)
  const [fullName, setFullName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [role, setRole] = React.useState<StaffRole>('cashier')
  const [createBranchIds, setCreateBranchIds] = React.useState<string[]>([])
  const [creating, setCreating] = React.useState(false)
  const [createErr, setCreateErr] = React.useState<string | null>(null)

  const [edit, setEdit] = React.useState<AdminStaffRow | null>(null)
  const [editName, setEditName] = React.useState('')
  const [editRole, setEditRole] = React.useState<StaffRole>('cashier')
  const [editStatus, setEditStatus] = React.useState('ACTIVE')
  const [editBranchIds, setEditBranchIds] = React.useState<string[]>([])
  const [saving, setSaving] = React.useState(false)
  const [editErr, setEditErr] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [s, b] = await Promise.all([api.adminListStaff(), api.adminListBranches()])
      setStaff(Array.isArray(s) ? s : [])
      setBranches(Array.isArray(b) ? b : [])
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void load()
  }, [load])

  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id]

  const submitCreate = async () => {
    if (fullName.trim().length < 2) {
      setCreateErr('Enter the staff member’s full name.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setCreateErr('Enter a valid email address.')
      return
    }
    if (password.length < 8) {
      setCreateErr('Password must be at least 8 characters.')
      return
    }
    setCreating(true)
    setCreateErr(null)
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('admin-create-staff', {
        body: {
          full_name: fullName.trim(),
          email: email.trim(),
          password,
          role,
          branch_ids: role === 'super_admin' ? [] : createBranchIds,
        },
      })
      if (fnErr) {
        setCreateErr(await edgeError(fnErr))
        return
      }
      void data
      setNotice(`Staff account created for ${email.trim()}.`)
      setCreateOpen(false)
      setFullName('')
      setEmail('')
      setPassword('')
      setRole('cashier')
      setCreateBranchIds([])
      await load()
    } catch (err) {
      setCreateErr(friendlyError(err))
    } finally {
      setCreating(false)
    }
  }

  const openEdit = (row: AdminStaffRow) => {
    setEdit(row)
    setEditName(row.full_name)
    setEditRole(row.role)
    setEditStatus(row.status)
    setEditBranchIds(row.branches.map((b) => b.id))
    setEditErr(null)
  }

  const submitEdit = async () => {
    if (!edit) return
    if (editName.trim().length < 2) {
      setEditErr('Enter the staff member’s full name.')
      return
    }
    setSaving(true)
    setEditErr(null)
    try {
      await api.adminUpdateStaff(edit.id, editName.trim(), editRole, editStatus)
      await api.adminSetStaffBranches(edit.id, editRole === 'super_admin' ? [] : editBranchIds)
      setNotice(`${edit.full_name} updated.`)
      setEdit(null)
      await load()
    } catch (err) {
      setEditErr(friendlyError(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeading
        title="Staff & roles"
        description="Create staff accounts and decide which branches each person can work in."
        actions={
          <>
            <Button variant="outline" onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-4 w-4" aria-hidden />
              Refresh
            </Button>
            <Button
              onClick={() => {
                setCreateErr(null)
                setCreateOpen(true)
              }}
            >
              <UserPlus className="h-4 w-4" aria-hidden />
              Add staff
            </Button>
          </>
        }
      />

      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UsersRound className="h-5 w-5" aria-hidden />
            Team
          </CardTitle>
          <CardDescription>{staff.length} staff account(s).</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {loading && staff.length === 0 ? (
            <LoadingBlock />
          ) : staff.length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">No staff accounts yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                  <tr className="border-b border-coffee-100">
                    <th className="px-4 py-3 font-semibold">Name</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Branches</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Added</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {staff.map((row) => (
                    <tr key={row.id} className="border-b border-coffee-50 last:border-0 hover:bg-coffee-50/50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-coffee-900">{row.full_name}</p>
                        <p className="text-xs text-muted-foreground">{row.email ?? row.username ?? '—'}</p>
                        {!row.auth_linked ? (
                          <p className="text-xs text-amber-700">No login linked yet</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={row.role === 'super_admin' ? 'brand' : row.role === 'manager' ? 'info' : 'neutral'}>
                          {roleLabel[row.role] ?? row.role}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {row.role === 'super_admin'
                          ? 'All branches'
                          : row.branches.length === 0
                            ? '—'
                            : row.branches.map((b) => b.branch_name).join(', ')}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={row.status === 'ACTIVE' ? 'success' : 'warning'}>{row.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(row.created_at)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(row)}>
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={createOpen}
        onClose={() => {
          if (!creating) setCreateOpen(false)
        }}
        title="Add staff account"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button onClick={submitCreate} loading={creating}>
              Create account
            </Button>
          </>
        }
      >
        <Field label="Full name" htmlFor="staff-name">
          <Input id="staff-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </Field>
        <Field label="Email" htmlFor="staff-email">
          <Input id="staff-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Temporary password" htmlFor="staff-password" hint="At least 8 characters. Share it securely.">
          <Input id="staff-password" type="text" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Role" htmlFor="staff-role">
          <Select id="staff-role" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
            <option value="cashier">Cashier — issue stamps and redeem vouchers</option>
            <option value="manager">Manager — cashier duties plus reports and management</option>
            <option value="super_admin">Super admin — full access to all branches and settings</option>
          </Select>
        </Field>
        {role !== 'super_admin' ? (
          <div className="space-y-2">
            <p className="field-label">Assigned branches</p>
            {branches.length === 0 ? (
              <p className="text-xs text-muted-foreground">Create a branch first.</p>
            ) : (
              <div className="space-y-1.5">
                {branches.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-sm text-coffee-900">
                    <input
                      type="checkbox"
                      checked={createBranchIds.includes(b.id)}
                      onChange={() => setCreateBranchIds((prev) => toggle(prev, b.id))}
                      className="h-4 w-4 rounded border-coffee-300"
                    />
                    <Building2 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                    {b.branch_name} <span className="font-mono text-xs text-muted-foreground">({b.branch_code})</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        ) : null}
        {createErr ? <Alert tone="error">{createErr}</Alert> : null}
      </Modal>

      <Modal
        open={Boolean(edit)}
        onClose={() => {
          if (!saving) setEdit(null)
        }}
        title={edit ? `Edit ${edit.full_name}` : 'Edit staff'}
        footer={
          <>
            <Button variant="outline" onClick={() => setEdit(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={submitEdit} loading={saving}>
              Save changes
            </Button>
          </>
        }
      >
        <Field label="Full name" htmlFor="edit-staff-name">
          <Input id="edit-staff-name" value={editName} onChange={(e) => setEditName(e.target.value)} />
        </Field>
        <Field label="Role" htmlFor="edit-staff-role">
          <Select id="edit-staff-role" value={editRole} onChange={(e) => setEditRole(e.target.value as StaffRole)}>
            <option value="cashier">Cashier</option>
            <option value="manager">Manager</option>
            <option value="super_admin">Super admin</option>
          </Select>
        </Field>
        <Field label="Status" htmlFor="edit-staff-status">
          <Select id="edit-staff-status" value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </Select>
        </Field>
        {editRole !== 'super_admin' ? (
          <div className="space-y-2">
            <p className="field-label">Assigned branches</p>
            {branches.map((b) => (
              <label key={b.id} className="flex items-center gap-2 text-sm text-coffee-900">
                <input
                  type="checkbox"
                  checked={editBranchIds.includes(b.id)}
                  onChange={() => setEditBranchIds((prev) => toggle(prev, b.id))}
                  className="h-4 w-4 rounded border-coffee-300"
                />
                {b.branch_name} <span className="font-mono text-xs text-muted-foreground">({b.branch_code})</span>
              </label>
            ))}
          </div>
        ) : null}
        {editErr ? <Alert tone="error">{editErr}</Alert> : null}
      </Modal>
    </div>
  )
}
