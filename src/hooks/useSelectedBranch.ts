import * as React from 'react'
import { useAuth } from '@/context/AuthContext'
import type { BranchRef } from '@/lib/types'

const STORAGE_KEY = 'coffee-rewards.branch'

/** Branch chooser shared by the cashier screens. Persists the last choice. */
export function useSelectedBranch() {
  const { staffContext, role } = useAuth()
  const branches = React.useMemo<BranchRef[]>(() => staffContext?.branches ?? [], [staffContext])
  const [branchId, setBranchIdState] = React.useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved) return saved
    } catch {
      // storage unavailable
    }
    return ''
  })

  React.useEffect(() => {
    if (branches.length === 0) return
    setBranchIdState((current) => {
      if (current && branches.some((b) => b.id === current)) return current
      return branches[0].id
    })
  }, [branches])

  React.useEffect(() => {
    if (!branchId) return
    try {
      window.localStorage.setItem(STORAGE_KEY, branchId)
    } catch {
      // ignore
    }
  }, [branchId])

  const branch = branches.find((b) => b.id === branchId) ?? null
  return {
    branches,
    branchId,
    branch,
    setBranchId: setBranchIdState,
    /** Super admins are not branch-bound; everyone else must pick one of theirs. */
    isCentral: role === 'super_admin' && branches.length === 0,
  }
}
