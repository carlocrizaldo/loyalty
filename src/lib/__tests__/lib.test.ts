import { describe, expect, it } from 'vitest'
import { cn, daysLeft, formatNumber, initials, statusLabel, newIdempotencyKey } from '@/lib/utils'
import { AppError, errorCode, friendlyError } from '@/lib/errors'
import { canManage, homePath, isSuperAdmin, roleLabel } from '@/lib/routing'
import { isIosNeedsInstall, pushSupported } from '@/lib/push'

describe('utils', () => {
  it('merges tailwind classes', () => {
    const hidden: boolean = false
    expect(cn('px-2', hidden && 'hidden', 'px-4')).toBe('px-4')
  })

  it('builds initials from up to two names', () => {
    expect(initials('Jane Mary Doe')).toBe('JM')
    expect(initials('  ')).toBe('?')
    expect(initials(null)).toBe('?')
  })

  it('labels snake_case statuses', () => {
    expect(statusLabel('SUPER_ADMIN')).toBe('Super Admin')
    expect(statusLabel('ACTIVE')).toBe('Active')
  })

  it('formats numbers', () => {
    expect(formatNumber(1234)).toBe('1,234')
    expect(formatNumber(null)).toBe('0')
  })

  it('counts whole days remaining', () => {
    const inTwoDays = new Date(Date.now() + 2 * 86_400_000 + 60_000).toISOString()
    expect(daysLeft(inTwoDays)).toBe(3)
    const past = new Date(Date.now() - 5 * 86_400_000).toISOString()
    expect(daysLeft(past)).toBeLessThan(0)
  })

  it('creates unique idempotency keys', () => {
    const a = newIdempotencyKey('stamp')
    const b = newIdempotencyKey('stamp')
    expect(a).not.toBe(b)
    expect(a.startsWith('stamp-')).toBe(true)
  })
})

describe('errors', () => {
  it('extracts machine codes from raised database errors', () => {
    expect(errorCode(new Error('VOUCHER_EXPIRED: voucher expired on 2026-01-01'))).toBe('VOUCHER_EXPIRED')
    expect(errorCode(new AppError('BRANCH_NOT_ASSIGNED', 'x'))).toBe('BRANCH_NOT_ASSIGNED')
    expect(errorCode(null)).toBe('')
  })

  it('maps known codes to friendly copy', () => {
    expect(friendlyError(new Error('QUERY_TOO_SHORT'))).toBe('Enter at least 2 characters to search.')
    expect(friendlyError(new Error('DUPLICATE_RECEIPT: dup'))).toBe(
      'This receipt reference has already been used at this branch.',
    )
    expect(friendlyError(new Error('INVALID_STAMPS_REQUIRED'))).toBe('Stamps required must be between 1 and 100.')
    expect(friendlyError(new Error('INVALID_VALIDITY_DAYS'))).toBe('Validity days must be between 1 and 365.')
    expect(friendlyError(new Error('INVALID_DATE_RANGE'))).toBe('End date must be after start date.')
  })

  it('maps common auth and network failures', () => {
    expect(friendlyError(new Error('Invalid login credentials'))).toBe('Incorrect email or password.')
    expect(friendlyError(new Error('Failed to fetch'))).toBe('Cannot reach the server. Check your connection and try again.')
    expect(friendlyError(new Error('User already registered'))).toBe('An account with that email already exists.')
    expect(friendlyError(null)).toBe('Something went wrong. Please try again.')
  })

  it('passes through unknown messages', () => {
    expect(friendlyError(new Error('SOMETHING_ELSE happened'))).toBe('SOMETHING_ELSE happened')
  })
})

describe('routing rules', () => {
  it('routes each auth status to its home', () => {
    expect(homePath('staff', 'cashier')).toBe('/cashier')
    expect(homePath('staff', 'manager')).toBe('/admin')
    expect(homePath('staff', 'super_admin')).toBe('/admin')
    expect(homePath('customer', null)).toBe('/customer/dashboard')
    expect(homePath('needs_profile', null)).toBe('/setup')
    expect(homePath('unauthenticated', null)).toBe('/login')
    expect(homePath('loading', null)).toBe('/')
  })

  it('keeps admin portals away from cashiers', () => {
    expect(canManage('cashier')).toBe(false)
    expect(canManage('manager')).toBe(true)
    expect(canManage('super_admin')).toBe(true)
    expect(canManage(null)).toBe(false)
  })

  it('only treats super_admin as super admin', () => {
    expect(isSuperAdmin('super_admin')).toBe(true)
    expect(isSuperAdmin('manager')).toBe(false)
    expect(isSuperAdmin('cashier')).toBe(false)
  })

  it('labels roles', () => {
    expect(roleLabel('super_admin')).toBe('Super Admin')
    expect(roleLabel('manager')).toBe('Manager')
    expect(roleLabel('cashier')).toBe('Cashier')
    expect(roleLabel(null)).toBe('Staff')
  })
})

describe('push helpers', () => {
  it('reports unsupported in a plain node environment', () => {
    expect(pushSupported()).toBe(false)
  })

  it('does not flag iOS install outside iOS', () => {
    expect(isIosNeedsInstall()).toBe(false)
  })
})
