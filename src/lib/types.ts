export type StaffRole = 'super_admin' | 'manager' | 'cashier'
export type VoucherStatus = 'ISSUED' | 'REDEEMED' | 'EXPIRED' | 'REVOKED'
export type CustomerStatus = 'ACTIVE' | 'SUSPENDED' | 'DELETED'

export interface BranchRef {
  id: string
  branch_code: string
  branch_name: string
  status?: string
}

export interface StaffContext {
  is_staff: boolean
  staff: {
    id: string
    full_name: string
    email: string | null
    username: string | null
    role: StaffRole
    status: string
  } | null
  branches: BranchRef[]
  bootstrap_available: boolean
}

export interface DashboardVoucher {
  id: string
  voucher_code: string
  qr_token: string
  reward_name: string
  reward_description: string | null
  status: VoucherStatus
  issued_at: string
  expires_at: string
  redeemed_at: string | null
  revoked_reason: string | null
}

export interface MyDashboard {
  customer: {
    id: string
    customer_code: string
    full_name: string
    email: string | null
    phone: string | null
    qr_token: string
    status: CustomerStatus
    created_at: string
  }
  program: {
    id: string
    program_name: string
    description: string | null
    eligibility_rules: string | null
  } | null
  loyalty: {
    stamp_balance: number
    stamps_required: number
    cycle_number: number
    version_number: number | null
  }
  reward: {
    id: string
    reward_name: string
    reward_description: string | null
    voucher_validity_days: number
  } | null
  vouchers: DashboardVoucher[]
  recent_transactions: Array<{
    id: string
    transaction_reference: string
    receipt_reference: string | null
    branch_name: string
    purchase_amount: number | null
    transaction_status: string
    notes: string | null
    created_at: string
  }>
  recent_redemptions: Array<{
    id: string
    redemption_reference: string
    branch_name: string
    reward_name: string
    voucher_code: string
    redeemed_at: string
  }>
  notifications: Array<{
    id: string
    event_type: string
    title: string
    body: string
    url: string | null
    created_at: string
  }>
  preferences: {
    loyalty_notifications_enabled: boolean
    promotional_notifications_enabled: boolean
    push_enabled: boolean
  }
}

export interface LoyaltyLookupRow {
  id: string
  customer_code: string
  full_name: string
  email: string | null
  phone: string | null
  status: CustomerStatus
  stamp_balance: number
  stamps_required: number
  cycle_number: number
}

export interface IssueStampResult {
  idempotent: boolean
  transaction: {
    id: string
    transaction_reference: string
    receipt_reference: string | null
    purchase_amount: number | null
    created_at: string
  }
  customer: { id: string; customer_code: string; full_name: string }
  branch: { id: string; branch_name: string }
  stamp: { earned: number; balance: number; stamps_required: number }
  voucher: { id: string; voucher_code: string; expires_at: string } | null
}

export interface VoucherValidation {
  voucher: {
    id: string
    voucher_code: string
    status: VoucherStatus
    issued_at: string
    expires_at: string
    redeemed_at: string | null
  }
  reward: { reward_name: string; reward_description: string | null }
  customer: { customer_code: string; full_name: string }
  branch_eligible: boolean
  redeemable: boolean
}

export interface RedeemResult {
  idempotent: boolean
  redemption: { id: string; redemption_reference: string; redeemed_at: string }
  voucher: { voucher_code: string; status: VoucherStatus }
  reward: { reward_name: string; reward_description: string | null }
  customer: { customer_code: string; full_name: string }
  branch: { id: string; branch_name: string }
}

export interface Paged<T> {
  total: number
  limit: number
  offset: number
  rows: T[]
}

export interface AdminCustomerRow {
  id: string
  customer_code: string
  full_name: string
  email: string | null
  phone: string | null
  status: CustomerStatus
  created_at: string
  stamp_balance: number
  cycle_number: number
  stamps_required: number
  active_vouchers: number
  transactions: number
}

export interface AdminVoucherRow {
  id: string
  voucher_code: string
  status: VoucherStatus
  cycle_number: number
  issued_at: string
  expires_at: string
  redeemed_at: string | null
  revoked_at: string | null
  revoked_reason: string | null
  reward_name: string
  customer_id: string
  customer_name: string
  customer_code: string
  redeemed_branch: string | null
}

export interface AdminStaffRow {
  id: string
  full_name: string
  email: string | null
  username: string | null
  role: StaffRole
  status: string
  auth_linked: boolean
  created_at: string
  branches: BranchRef[]
}

export interface AdminBranchRow {
  id: string
  branch_code: string
  branch_name: string
  address: string | null
  contact_number: string | null
  status: string
  created_at: string
  staff_count: number
}

export interface AuditRow {
  id: string
  actor_type: string
  action: string
  entity_type: string | null
  entity_id: string | null
  details: Record<string, unknown>
  created_at: string
  actor_name: string
}

export interface AdminDashboard {
  range: { from: string; to: string }
  totals: {
    transactions: number
    revenue: number
    redemptions: number
    vouchers_issued: number
    active_customers: number
    active_vouchers: number
  }
  by_branch: Array<{
    branch_id: string
    branch_name: string
    branch_code: string
    stamps: number
    revenue: number
    redemptions: number
  }>
  daily: Array<{ day: string; stamps: number; redemptions: number }>
  recent_transactions: Array<{
    id: string
    transaction_reference: string
    receipt_reference: string | null
    customer_name: string
    customer_code: string
    branch_name: string
    cashier_name: string | null
    purchase_amount: number | null
    transaction_status: string
    created_at: string
  }>
}

export interface ProgramPayload {
  program: {
    id: string
    program_name: string
    description: string | null
    status: string
    start_date: string | null
    end_date: string | null
    eligibility_rules: string | null
  } | null
  version: {
    id: string
    version_number: number
    stamps_required: number
  } | null
  reward: {
    id: string
    reward_name: string
    reward_description: string | null
    voucher_validity_days: number
  } | null
  branch_ids: string[]
}

export interface AdminCustomerDetail {
  customer: {
    id: string
    customer_code: string
    full_name: string
    email: string | null
    phone: string | null
    status: CustomerStatus
    created_at: string
    deleted_at: string | null
  }
  loyalty: {
    current_stamp_balance: number
    current_cycle_number: number
    stamps_required: number
    program_name: string
    program_version: number
    updated_at: string
  } | null
  vouchers: Array<{
    id: string
    voucher_code: string
    status: VoucherStatus
    cycle_number: number
    issued_at: string
    expires_at: string
    redeemed_at: string | null
    revoked_at: string | null
    issued_reason: string | null
    revoked_reason: string | null
    reward_name: string
  }>
  transactions: Array<{
    id: string
    transaction_reference: string
    receipt_reference: string | null
    purchase_amount: number | null
    transaction_status: string
    notes: string | null
    created_at: string
    reversed_at: string | null
    reversal_reason: string | null
    branch_name: string
    cashier_name: string | null
  }>
  ledger: Array<{
    id: string
    entry_type: string
    stamp_quantity: number
    balance_after: number
    description: string | null
    created_at: string
    created_by: string | null
  }>
  redemptions: Array<{
    id: string
    redemption_reference: string
    redeemed_at: string
    branch_name: string
    cashier_name: string | null
    voucher_code: string
    reward_name: string
  }>
}

export interface StaffTransactionRow {
  id: string
  transaction_reference: string
  receipt_reference: string | null
  customer_name: string
  customer_code: string
  purchase_amount: number | null
  transaction_status: string
  created_at: string
  cashier_name: string | null
}