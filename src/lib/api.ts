import { supabase } from './supabase'
import type {
  AdminBranchRow,
  AdminCustomerDetail,
  AdminCustomerRow,
  AdminDashboard,
  AdminStaffRow,
  AdminVoucherRow,
  AuditRow,
  IssueStampResult,
  LoyaltyLookupRow,
  MyDashboard,
  Paged,
  ProgramPayload,
  RedeemResult,
  StaffContext,
  StaffTransactionRow,
  VoucherValidation,
} from './types'

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args ?? {})
  if (error) throw error
  return data as T
}

export const api = {
  // ---- bootstrap / context -------------------------------------------------
  getStaffContext: () => rpc<StaffContext>('get_staff_context'),
  claimSuperAdmin: (fullName: string) =>
    rpc<{ id: string; role: string; already_claimed: boolean }>('claim_super_admin', {
      p_full_name: fullName,
    }),

  // ---- customer ------------------------------------------------------------
  registerCustomer: (fullName: string, email?: string | null, phone?: string | null) =>
    rpc<{ customer: { id: string; customer_code: string } }>('register_customer', {
      p_full_name: fullName,
      p_email: email ?? null,
      p_phone: phone ?? null,
    }),
  getMyDashboard: () => rpc<MyDashboard>('get_my_dashboard'),
  updateMyProfile: (fullName: string, phone: string | null) =>
    rpc<{ customer: unknown }>('update_my_profile', { p_full_name: fullName, p_phone: phone }),
  regenerateMyQrToken: () => rpc<{ qr_token: string }>('regenerate_my_qr_token'),
  updateNotificationPreferences: (loyalty: boolean, promotional: boolean) =>
    rpc<{ loyalty_notifications_enabled: boolean; promotional_notifications_enabled: boolean }>(
      'update_notification_preferences',
      { p_loyalty_enabled: loyalty, p_promotional_enabled: promotional },
    ),
  savePushSubscription: (endpoint: string, p256dh: string, auth: string, userAgent: string | null) =>
    rpc<{ subscription_id: string; status: string }>('save_push_subscription', {
      p_endpoint: endpoint,
      p_p256dh: p256dh,
      p_auth: auth,
      p_user_agent: userAgent,
    }),
  removePushSubscription: (endpoint: string) =>
    rpc<{ removed: number }>('remove_push_subscription', { p_endpoint: endpoint }),
  deleteMyAccount: () => rpc<{ deleted: boolean }>('delete_my_account'),

  // ---- cashier -------------------------------------------------------------
  lookupCustomer: (query: string, branchId: string | null, limit = 10) =>
    rpc<LoyaltyLookupRow[]>('staff_lookup_customer', {
      p_query: query,
      p_branch_id: branchId,
      p_limit: limit,
    }),
  issueStamp: (input: {
    customerId: string
    branchId: string
    receiptReference: string
    purchaseAmount: number | null
    notes: string | null
    idempotencyKey: string
  }) =>
    rpc<IssueStampResult>('issue_stamp', {
      p_customer_id: input.customerId,
      p_branch_id: input.branchId,
      p_receipt_reference: input.receiptReference,
      p_purchase_amount: input.purchaseAmount,
      p_notes: input.notes,
      p_idempotency_key: input.idempotencyKey,
    }),
  reverseTransaction: (transactionId: string, reason: string) =>
    rpc<{ balance: number; voucher_revoked: boolean }>('reverse_transaction', {
      p_transaction_id: transactionId,
      p_reason: reason,
    }),
  validateVoucher: (code: string, branchId: string) =>
    rpc<VoucherValidation>('validate_voucher', { p_code: code, p_branch_id: branchId }),
  redeemVoucher: (code: string, branchId: string, idempotencyKey: string) =>
    rpc<RedeemResult>('redeem_voucher', {
      p_code: code,
      p_branch_id: branchId,
      p_idempotency_key: idempotencyKey,
    }),
  staffListBranches: () => rpc<StaffContext['branches']>('staff_list_branches'),
  staffRecentTransactions: (branchId: string, limit = 20) =>
    rpc<StaffTransactionRow[]>('staff_recent_transactions', { p_branch_id: branchId, p_limit: limit }),

  // ---- admin: programme / branches / staff ---------------------------------
  adminGetProgram: () => rpc<ProgramPayload>('admin_get_program'),
  adminSaveProgram: (input: Record<string, unknown>) => rpc<ProgramPayload>('admin_save_program', input),
  adminListBranches: () => rpc<AdminBranchRow[]>('admin_list_branches'),
  adminUpsertBranch: (input: {
    id?: string | null
    code: string
    name: string
    address: string | null
    contact: string | null
    status?: string
  }) =>
    rpc<{ branch: AdminBranchRow }>('admin_upsert_branch', {
      p_id: input.id ?? null,
      p_code: input.code,
      p_name: input.name,
      p_address: input.address,
      p_contact: input.contact,
      p_status: input.status ?? 'ACTIVE',
    }),
  adminListStaff: () => rpc<AdminStaffRow[]>('admin_list_staff'),
  adminUpdateStaff: (userId: string, fullName: string, role: string, status: string) =>
    rpc<unknown>('admin_update_staff', {
      p_user_id: userId,
      p_full_name: fullName,
      p_role: role,
      p_status: status,
    }),
  adminSetStaffBranches: (userId: string, branchIds: string[]) =>
    rpc<unknown>('admin_set_staff_branches', { p_user_id: userId, p_branch_ids: branchIds }),

  // ---- admin: customers ----------------------------------------------------
  adminSearchCustomers: (query: string, limit = 25, offset = 0) =>
    rpc<Paged<AdminCustomerRow>>('admin_search_customers', {
      p_query: query || null,
      p_limit: limit,
      p_offset: offset,
    }),
  adminGetCustomer: (customerId: string) =>
    rpc<AdminCustomerDetail>('admin_get_customer', { p_customer: customerId }),
  adminUpdateCustomerStatus: (customerId: string, status: string) =>
    rpc<unknown>('admin_update_customer_status', { p_customer_id: customerId, p_status: status }),
  adminAdjustStamps: (customerId: string, delta: number, description: string) =>
    rpc<{ balance: number }>('admin_adjust_stamps', {
      p_customer_id: customerId,
      p_delta: delta,
      p_description: description,
    }),

  // ---- admin: vouchers -----------------------------------------------------
  adminListVouchers: (status: string | null, query: string, limit = 25, offset = 0) =>
    rpc<Paged<AdminVoucherRow>>('admin_list_vouchers', {
      p_status: status || null,
      p_query: query || null,
      p_limit: limit,
      p_offset: offset,
    }),
  adminIssueVoucher: (customerId: string, rewardId: string, reason: string) =>
    rpc<{ voucher: AdminVoucherRow }>('admin_issue_voucher', {
      p_customer_id: customerId,
      p_reward_id: rewardId,
      p_reason: reason,
    }),
  adminRevokeVoucher: (voucherId: string, reason: string) =>
    rpc<unknown>('admin_revoke_voucher', { p_voucher_id: voucherId, p_reason: reason }),

  // ---- admin: reporting ----------------------------------------------------
  adminGetDashboard: (branchId: string | null, from: string | null, to: string | null) =>
    rpc<AdminDashboard>('admin_get_dashboard', {
      p_branch_id: branchId,
      p_from: from,
      p_to: to,
    }),
  adminListAudit: (limit = 50, offset = 0, action: string | null = null) =>
    rpc<Paged<AuditRow>>('admin_list_audit', {
      p_limit: limit,
      p_offset: offset,
      p_action: action || null,
    }),
}

export type Api = typeof api
