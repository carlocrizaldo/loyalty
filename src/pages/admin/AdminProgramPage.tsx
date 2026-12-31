import * as React from 'react'
import { Gift, Save, Stamp } from 'lucide-react'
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
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  LoadingBlock,
  Select,
  Textarea,
} from '@/components/ui'
import type { AdminBranchRow, ProgramPayload } from '@/lib/types'

interface FormState {
  id: string | null
  name: string
  description: string
  eligibility: string
  stampsRequired: string
  rewardName: string
  rewardDescription: string
  validityDays: string
  startDate: string
  endDate: string
  status: string
  branchIds: string[]
}

const BLANK: FormState = {
  id: null,
  name: '',
  description: '',
  eligibility: '',
  stampsRequired: '10',
  rewardName: '',
  rewardDescription: '',
  validityDays: '30',
  startDate: '',
  endDate: '',
  status: 'ACTIVE',
  branchIds: [],
}

function toForm(payload: ProgramPayload): FormState {
  const p = payload.program
  if (!p) return { ...BLANK }
  return {
    id: p.id,
    name: p.program_name ?? '',
    description: p.description ?? '',
    eligibility: p.eligibility_rules ?? '',
    stampsRequired: String(payload.version?.stamps_required ?? 10),
    rewardName: payload.reward?.reward_name ?? '',
    rewardDescription: payload.reward?.reward_description ?? '',
    validityDays: String(payload.reward?.voucher_validity_days ?? 30),
    startDate: p.start_date ?? '',
    endDate: p.end_date ?? '',
    status: p.status ?? 'ACTIVE',
    branchIds: payload.branch_ids ?? [],
  }
}

export function AdminProgramPage() {
  const { role } = useAuth()
  const canEdit = isSuperAdmin(role)

  const [form, setForm] = React.useState<FormState | null>(null)
  const [branches, setBranches] = React.useState<AdminBranchRow[]>([])
  const [loading, setLoading] = React.useState(true)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [version, setVersion] = React.useState<number | null>(null)

  const load = React.useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [payload, branchRows] = await Promise.all([api.adminGetProgram(), api.adminListBranches()])
      setForm(toForm(payload))
      setVersion(payload.version?.version_number ?? null)
      setBranches(branchRows)
    } catch (err) {
      setLoadError(friendlyError(err))
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void load()
  }, [load])

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => (f ? { ...f, [key]: value } : f))
  }

  const toggleBranch = (id: string, checked: boolean) => {
    setForm((f) => {
      if (!f) return f
      const set = new Set(f.branchIds)
      if (checked) set.add(id)
      else set.delete(id)
      return { ...f, branchIds: Array.from(set) }
    })
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!form) return
    setError(null)
    setNotice(null)
    const stamps = Number(form.stampsRequired)
    const validity = Number(form.validityDays)
    if (form.name.trim().length < 2) {
      setError('Enter a programme name.')
      return
    }
    if (!Number.isInteger(stamps) || stamps < 1 || stamps > 100) {
      setError('Stamps required must be a whole number between 1 and 100.')
      return
    }
    if (!Number.isInteger(validity) || validity < 1 || validity > 365) {
      setError('Voucher validity must be between 1 and 365 days.')
      return
    }
    if (form.rewardName.trim().length < 2) {
      setError('Enter the reward name.')
      return
    }
    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      setError('The end date cannot be before the start date.')
      return
    }
    setBusy(true)
    try {
      const payload = await api.adminSaveProgram({
        p_id: form.id,
        p_name: form.name.trim(),
        p_description: form.description.trim() || null,
        p_stamps_required: stamps,
        p_reward_name: form.rewardName.trim(),
        p_reward_description: form.rewardDescription.trim() || null,
        p_validity_days: validity,
        p_start_date: form.startDate || null,
        p_end_date: form.endDate || null,
        p_eligibility: form.eligibility.trim() || null,
        p_status: form.status,
        p_branch_ids: form.branchIds,
      })
      setForm(toForm(payload))
      setVersion(payload.version?.version_number ?? null)
      setNotice(
        form.id
          ? 'Loyalty programme saved. Changes to the stamp requirement create a new programme version.'
          : 'Loyalty programme created.',
      )
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <LoadingBlock label="Loading loyalty programme…" />

  if (loadError) {
    return (
      <div className="space-y-5">
        <PageHeading title="Loyalty programme" description="Stamp threshold and reward configuration." />
        <Alert tone="error">{loadError}</Alert>
        <Button variant="outline" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    )
  }

  if (!form) return null

  return (
    <div className="space-y-5">
      <PageHeading
        title="Loyalty programme"
        description="Configure how many stamps earn a reward and how long vouchers stay valid."
        actions={
          form.id ? (
            <Badge tone="info">Version {version ?? 1}</Badge>
          ) : (
            <Badge tone="warning">Not configured</Badge>
          )
        }
      />

      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {!canEdit ? (
        <Alert tone="warning">
          Your role can review the programme but only a super admin can change it.
        </Alert>
      ) : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      <form onSubmit={submit} className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Stamp className="h-4 w-4 text-coffee-600" />
              Programme details
            </CardTitle>
            <CardDescription>Shown to customers in their app and on their rewards page.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Programme name" htmlFor="program-name">
                <Input
                  id="program-name"
                  value={form.name}
                  onChange={(e) => update('name', e.target.value)}
                  placeholder="Coffee Rewards"
                  maxLength={120}
                  disabled={!canEdit}
                  required
                />
              </Field>
              <Field label="Status" htmlFor="program-status">
                <Select
                  id="program-status"
                  value={form.status}
                  onChange={(e) => update('status', e.target.value)}
                  disabled={!canEdit}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </Select>
              </Field>
            </div>
            <Field label="Description" htmlFor="program-description">
              <Textarea
                id="program-description"
                rows={3}
                value={form.description}
                onChange={(e) => update('description', e.target.value)}
                placeholder="Buy any drink, collect a stamp, and enjoy a free reward."
                maxLength={600}
                disabled={!canEdit}
              />
            </Field>
            <Field label="Eligibility rules (optional)" htmlFor="program-eligibility">
              <Textarea
                id="program-eligibility"
                rows={2}
                value={form.eligibility}
                onChange={(e) => update('eligibility', e.target.value)}
                placeholder="One stamp per receipt. Minimum purchase applies."
                maxLength={600}
                disabled={!canEdit}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Start date (optional)" htmlFor="program-start">
                <Input
                  id="program-start"
                  type="date"
                  value={form.startDate}
                  onChange={(e) => update('startDate', e.target.value)}
                  disabled={!canEdit}
                />
              </Field>
              <Field label="End date (optional)" htmlFor="program-end">
                <Input
                  id="program-end"
                  type="date"
                  value={form.endDate}
                  onChange={(e) => update('endDate', e.target.value)}
                  disabled={!canEdit}
                />
              </Field>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gift className="h-4 w-4 text-coffee-600" />
              Stamp threshold &amp; reward
            </CardTitle>
            <CardDescription>
              Changing the stamp requirement starts a new programme version; existing stamps stay with customers.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Stamps required for a reward" htmlFor="program-stamps">
                <Input
                  id="program-stamps"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100}
                  value={form.stampsRequired}
                  onChange={(e) => update('stampsRequired', e.target.value)}
                  disabled={!canEdit}
                  required
                />
              </Field>
              <Field label="Voucher validity (days)" htmlFor="program-validity">
                <Input
                  id="program-validity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={365}
                  value={form.validityDays}
                  onChange={(e) => update('validityDays', e.target.value)}
                  disabled={!canEdit}
                  required
                />
              </Field>
            </div>
            <Field label="Reward name" htmlFor="program-reward-name">
              <Input
                id="program-reward-name"
                value={form.rewardName}
                onChange={(e) => update('rewardName', e.target.value)}
                placeholder="Free drink of choice"
                maxLength={120}
                disabled={!canEdit}
                required
              />
            </Field>
            <Field label="Reward description" htmlFor="program-reward-description">
              <Textarea
                id="program-reward-description"
                rows={2}
                value={form.rewardDescription}
                onChange={(e) => update('rewardDescription', e.target.value)}
                placeholder="Valid for any regular-sized beverage."
                maxLength={600}
                disabled={!canEdit}
              />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Participating branches</CardTitle>
            <CardDescription>
              Customers can only earn and redeem stamps at branches selected here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {branches.length === 0 ? (
              <p className="text-sm text-coffee-600">No branches exist yet.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {branches.map((branch) => {
                  const checked = form.branchIds.includes(branch.id)
                  return (
                    <label
                      key={branch.id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border border-coffee-100 px-3 py-2 text-sm hover:bg-coffee-50"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-coffee-700"
                        checked={checked}
                        onChange={(e) => toggleBranch(branch.id, e.target.checked)}
                        disabled={!canEdit}
                      />
                      <span className="font-mono text-xs font-semibold text-coffee-600">{branch.branch_code}</span>
                      <span className="text-coffee-900">{branch.branch_name}</span>
                      {branch.status !== 'ACTIVE' ? <Badge tone="neutral">{branch.status}</Badge> : null}
                    </label>
                  )
                })}
              </div>
            )}
            <p className="mt-3 text-xs text-coffee-500">
              Leave every box unchecked to allow all active branches.
            </p>
          </CardContent>
        </Card>

        {canEdit ? (
          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              <Save className="h-4 w-4" />
              {busy ? 'Saving…' : form.id ? 'Save programme' : 'Create programme'}
            </Button>
          </div>
        ) : null}
      </form>
    </div>
  )
}
