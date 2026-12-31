const MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: 'Please sign in to continue.',
  STAFF_NOT_AUTHORIZED: 'Your staff account is not authorised for this action.',
  ROLE_NOT_ALLOWED: 'Your role does not allow this action.',
  BRANCH_NOT_ASSIGNED: 'You are not assigned to that branch.',
  BRANCH_NOT_ACTIVE: 'That branch is not active.',
  BRANCH_NOT_ELIGIBLE: 'This reward cannot be redeemed at that branch.',
  BRANCH_NOT_FOUND: 'Branch not found.',
  BRANCH_CODE_REQUIRED: 'Branch code is required.',
  BRANCH_CODE_EXISTS: 'That branch code is already in use.',
  BRANCH_NAME_REQUIRED: 'Branch name is required.',
  CUSTOMER_NOT_ACTIVE: 'This customer account is not active.',
  CUSTOMER_NOT_FOUND: 'Customer not found.',
  CUSTOMER_PROFILE_REQUIRED: 'Complete your customer profile to continue.',
  EMAIL_ALREADY_REGISTERED: 'An account with that email already exists.',
  EMAIL_NOT_CONFIRMED: 'Confirm your email address first.',
  EMAIL_REQUIRED: 'Email address is required.',
  FULL_NAME_REQUIRED: 'Full name is required.',
  QUERY_TOO_SHORT: 'Enter at least 2 characters to search.',
  NO_ACTIVE_PROGRAM: 'No loyalty programme is currently active.',
  NO_ACTIVE_PROGRAM_VERSION: 'The loyalty programme has no active version.',
  PROGRAM_ENDED: 'This loyalty programme has ended.',
  PROGRAM_NAME_REQUIRED: 'Programme name is required.',
  PROGRAM_NOT_FOUND: 'Loyalty programme not found.',
  REWARD_NAME_REQUIRED: 'Reward name is required.',
  REWARD_NOT_FOUND: 'Reward not found.',
  REWARD_ALREADY_REDEEMED: 'This reward has already been redeemed.',
  INVALID_STAMPS_REQUIRED: 'Stamps required must be between 1 and 100.',
  INVALID_VALIDITY_DAYS: 'Validity days must be between 1 and 365.',
  INVALID_PURCHASE_AMOUNT: 'Purchase amount must be zero or more.',
  INVALID_ROLE: 'Unknown staff role.',
  INVALID_STATUS: 'Unknown status value.',
  INVALID_DATE_RANGE: 'End date must be after start date.',
  INVALID_ADJUSTMENT: 'Adjustment must be a non-zero whole number.',
  RECEIPT_REFERENCE_REQUIRED: 'Receipt reference is required.',
  RECEIPT_REFERENCE_TOO_LONG: 'Receipt reference is too long (max 80 characters).',
  DUPLICATE_RECEIPT: 'This receipt reference has already been used at this branch.',
  REVERSAL_REASON_REQUIRED: 'A reason is required to reverse a transaction.',
  REVOKE_REASON_REQUIRED: 'A reason is required to revoke a voucher.',
  TRANSACTION_ALREADY_REVERSED: 'This transaction was already reversed.',
  TRANSACTION_NOT_FOUND: 'Transaction not found.',
  VOUCHER_ALREADY_REDEEMED: 'This voucher has already been redeemed.',
  VOUCHER_CODE_REQUIRED: 'Enter a voucher code.',
  VOUCHER_EXPIRED: 'This voucher has expired.',
  VOUCHER_NOT_ACTIVE: 'This voucher is no longer active.',
  VOUCHER_NOT_FOUND: 'Voucher not found.',
  VOUCHER_NOT_REDEEMABLE: 'This voucher cannot be redeemed at this branch.',
  VOUCHER_REVOKED: 'This voucher was revoked.',
  BOOTSTRAP_ALREADY_COMPLETED: 'An administrator already exists. Ask them to create your staff account.',
  CANNOT_MODIFY_SELF: 'You cannot change your own role or status.',
  STAFF_NOT_FOUND: 'Staff account not found.',
  ADJUSTMENT_DESCRIPTION_REQUIRED: 'Describe why the stamps are being adjusted.',
  NEGATIVE_BALANCE: 'That adjustment would make the stamp balance negative.',
  INVALID_PUSH_SUBSCRIPTION: 'The push subscription was rejected.',
  SUBSEQUENT_ACTIVITY_EXISTS: 'This customer has later activity; reverse those transactions first.',
  LEDGER_ENTRY_NOT_FOUND: 'Ledger entry not found.',
}

export class AppError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export function errorCode(error: unknown): string {
  const rec = error as { code?: unknown; message?: unknown } | null
  // PostgREST returns the raised text as the message; it can carry a detail suffix.
  const raw = typeof rec?.message === 'string' ? rec.message : ''
  const token = raw.split(/[\s:]/)[0].replace(/[^A-Z0-9_]/g, '')
  if (/^[A-Z][A-Z0-9_]+$/.test(token)) return token
  // AppError (and Postgres SQLSTATE) carry the code in a separate field.
  const code = typeof rec?.code === 'string' ? rec.code : ''
  return /^[A-Z][A-Z0-9_]+$/.test(code) ? code : token
}

export function friendlyError(error: unknown): string {
  const code = errorCode(error)
  if (code && MESSAGES[code]) return MESSAGES[code]
  const raw = (error as { message?: string } | null)?.message
  if (!raw) return 'Something went wrong. Please try again.'
  if (/failed to fetch|networkerror|load failed/i.test(raw)) {
    return 'Cannot reach the server. Check your connection and try again.'
  }
  if (/invalid login credentials/i.test(raw)) return 'Incorrect email or password.'
  if (/email not confirmed/i.test(raw)) return 'Confirm your email address first (check your inbox).'
  if (/user already registered/i.test(raw)) return 'An account with that email already exists.'
  if (/rate limit|too many/i.test(raw)) return 'Too many attempts. Wait a moment and try again.'
  if (/password should be at least/i.test(raw)) return 'Password must be at least 6 characters.'
  return raw
}
