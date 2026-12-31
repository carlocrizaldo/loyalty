import type { AuthStatus } from '@/context/AuthContext'
import type { StaffRole } from '@/lib/types'

export function homePath(status: AuthStatus, role: StaffRole | null): string {
  switch (status) {
    case 'staff':
      return role === 'cashier' ? '/cashier' : '/admin'
    case 'customer':
      return '/customer/dashboard'
    case 'needs_profile':
      return '/setup'
    case 'unauthenticated':
      return '/login'
    default:
      return '/'
  }
}

export function canManage(role: StaffRole | null): boolean {
  return role === 'super_admin' || role === 'manager'
}

export function isSuperAdmin(role: StaffRole | null): boolean {
  return role === 'super_admin'
}

export function roleLabel(role: StaffRole | null): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin'
    case 'manager':
      return 'Manager'
    case 'cashier':
      return 'Cashier'
    default:
      return 'Staff'
  }
}
