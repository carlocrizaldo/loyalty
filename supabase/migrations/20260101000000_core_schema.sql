
-- ===========================================================================
-- Digital Loyalty System - 0001 core schema
-- ---------------------------------------------------------------------------
-- Every table lives in `public` with RLS enabled (see 20260101000200_rls.sql).
-- All privileged writes happen through SECURITY DEFINER functions defined in
-- 20260101000100_functions.sql - never through direct table writes from the browser.
-- ===========================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create sequence public.customer_code_seq start 1 increment 1;
create sequence public.transaction_ref_seq start 1 increment 1;
create sequence public.redemption_ref_seq start 1 increment 1;

-- ---------------------------------------------------------------------------
-- Organisation
-- ---------------------------------------------------------------------------
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  branch_code text not null unique,
  branch_name text not null,
  address text,
  contact_number text,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger branches_set_updated_at before update on public.branches
  for each row execute function public.set_updated_at();

-- Staff accounts. Linked to a Supabase auth user through auth_user_id.
create table public.users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  email text not null,
  username text unique,
  role text not null check (role in ('super_admin', 'manager', 'cashier')),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index users_email_lower_uidx on public.users (lower(email));
create trigger users_set_updated_at before update on public.users
  for each row execute function public.set_updated_at();

create table public.user_branches (
  user_id uuid not null references public.users(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, branch_id)
);
create index user_branches_branch_idx on public.user_branches (branch_id);

-- ---------------------------------------------------------------------------
-- Customers and identity linking
-- ---------------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  customer_code text not null unique
    default ('CUST-' || lpad(nextval('public.customer_code_seq')::text, 6, '0')),
  full_name text,
  email text,
  phone text,
  -- Opaque, high-entropy token encoded in the customer's digital card QR code.
  -- Regenerable by the customer (invalidates previously printed/screenshot QRs).
  qr_token text not null unique
    default replace(gen_random_uuid()::text, '-', ''),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'SUSPENDED', 'DELETED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index customers_email_lower_uidx on public.customers (lower(email))
  where email is not null and status <> 'DELETED';
create index customers_full_name_lower_idx on public.customers (lower(full_name));
create index customers_phone_idx on public.customers (phone) where phone is not null;
create trigger customers_set_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

-- Links an authentication identity (Supabase auth user, future OAuth providers)
-- to a customer record. One customer can have several identities.
create table public.auth_identities (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  provider text not null default 'supabase',
  provider_subject text not null,
  email text,
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  unique (provider, provider_subject)
);
create index auth_identities_customer_idx on public.auth_identities (customer_id);

-- ---------------------------------------------------------------------------
-- Loyalty programme configuration (versioned)
-- ---------------------------------------------------------------------------
create table public.loyalty_programs (
  id uuid primary key default gen_random_uuid(),
  program_name text not null,
  description text,
  eligibility_rules text,
  start_date date,
  end_date date,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger loyalty_programs_set_updated_at before update on public.loyalty_programs
  for each row execute function public.set_updated_at();

-- A version freezes the stamp threshold. Changing the threshold creates a new
-- version so that historical cycles keep the rules they were earned under.
create table public.loyalty_program_versions (
  id uuid primary key default gen_random_uuid(),
  loyalty_program_id uuid not null references public.loyalty_programs(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  stamps_required integer not null check (stamps_required between 1 and 100),
  effective_from timestamptz not null default now(),
  effective_until timestamptz,
  created_at timestamptz not null default now(),
  unique (loyalty_program_id, version_number)
);
create index loyalty_program_versions_program_idx
  on public.loyalty_program_versions (loyalty_program_id, effective_from desc);

create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  loyalty_program_version_id uuid not null
    references public.loyalty_program_versions(id) on delete cascade,
  reward_name text not null,
  reward_description text,
  voucher_validity_days integer not null default 30 check (voucher_validity_days between 1 and 365),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rewards_version_idx on public.rewards (loyalty_program_version_id);
create trigger rewards_set_updated_at before update on public.rewards
  for each row execute function public.set_updated_at();

-- Participating branches. When a programme has no rows here every active
-- branch participates.
create table public.loyalty_program_branches (
  loyalty_program_id uuid not null references public.loyalty_programs(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  primary key (loyalty_program_id, branch_id)
);

-- ---------------------------------------------------------------------------
-- Customer loyalty state (the global digital stamp card)
-- ---------------------------------------------------------------------------
create table public.customer_loyalty (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  loyalty_program_id uuid not null references public.loyalty_programs(id) on delete cascade,
  current_program_version_id uuid references public.loyalty_program_versions(id),
  current_stamp_balance integer not null default 0 check (current_stamp_balance >= 0),
  current_cycle_number integer not null default 0 check (current_cycle_number >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, loyalty_program_id)
);
create index customer_loyalty_customer_idx on public.customer_loyalty (customer_id);
create trigger customer_loyalty_set_updated_at before update on public.customer_loyalty
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Transactions and the append-only stamp ledger
-- ---------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  transaction_reference text not null unique
    default ('TXN-' || lpad(nextval('public.transaction_ref_seq')::text, 8, '0')),
  receipt_reference text,
  customer_id uuid not null references public.customers(id) on delete restrict,
  branch_id uuid not null references public.branches(id) on delete restrict,
  cashier_id uuid references public.users(id) on delete set null,
  purchase_amount numeric(12, 2) check (purchase_amount is null or purchase_amount >= 0),
  notes text,
  transaction_status text not null default 'COMPLETED'
    check (transaction_status in ('COMPLETED', 'REVERSED')),
  idempotency_key text,
  created_at timestamptz not null default now(),
  reversed_at timestamptz,
  reversed_by uuid references public.users(id) on delete set null,
  reversal_reason text
);
-- Duplicate-stamp protection: one completed transaction per receipt per branch.
create unique index transactions_receipt_uidx
  on public.transactions (branch_id, lower(receipt_reference))
  where receipt_reference is not null and transaction_status = 'COMPLETED';
create unique index transactions_idempotency_uidx
  on public.transactions (idempotency_key) where idempotency_key is not null;
create index transactions_customer_idx on public.transactions (customer_id, created_at desc);
create index transactions_branch_created_idx on public.transactions (branch_id, created_at desc);
create index transactions_created_idx on public.transactions (created_at desc);
create index transactions_cashier_idx on public.transactions (cashier_id, created_at desc);

create table public.stamp_ledger (
  id uuid primary key default gen_random_uuid(),
  customer_loyalty_id uuid not null references public.customer_loyalty(id) on delete cascade,
  transaction_id uuid references public.transactions(id) on delete set null,
  program_version_id uuid references public.loyalty_program_versions(id),
  entry_type text not null check (entry_type in ('EARN', 'ADJUSTMENT', 'REVERSAL', 'RESET')),
  stamp_quantity integer not null,
  balance_after integer not null check (balance_after >= 0),
  description text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index stamp_ledger_loyalty_created_idx on public.stamp_ledger (customer_loyalty_id, created_at desc);
create index stamp_ledger_transaction_idx on public.stamp_ledger (transaction_id);
create index stamp_ledger_created_idx on public.stamp_ledger (created_at desc);

-- ---------------------------------------------------------------------------
-- Vouchers and redemptions
-- ---------------------------------------------------------------------------
create table public.vouchers (
  id uuid primary key default gen_random_uuid(),
  voucher_code text not null unique
    default ('VC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  qr_token text not null unique
    default replace(gen_random_uuid()::text, '-', ''),
  customer_id uuid not null references public.customers(id) on delete restrict,
  reward_id uuid not null references public.rewards(id) on delete restrict,
  loyalty_program_id uuid not null references public.loyalty_programs(id) on delete restrict,
  cycle_number integer not null default 1,
  status text not null default 'ISSUED'
    check (status in ('ISSUED', 'REDEEMED', 'EXPIRED', 'REVOKED')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text,
  issued_reason text,
  -- Transaction whose stamp cycle produced this voucher (used for exact reversal)
  issued_by_transaction_id uuid references public.transactions(id) on delete set null
);
create index vouchers_issued_by_txn_idx on public.vouchers (issued_by_transaction_id);
create index vouchers_customer_status_idx on public.vouchers (customer_id, status, expires_at);
create index vouchers_status_expires_idx on public.vouchers (status, expires_at);
create index vouchers_issued_idx on public.vouchers (issued_at desc);

create table public.redemptions (
  id uuid primary key default gen_random_uuid(),
  redemption_reference text not null unique
    default ('RDM-' || lpad(nextval('public.redemption_ref_seq')::text, 8, '0')),
  voucher_id uuid not null unique references public.vouchers(id) on delete restrict,
  customer_id uuid not null references public.customers(id) on delete restrict,
  branch_id uuid not null references public.branches(id) on delete restrict,
  cashier_id uuid references public.users(id) on delete set null,
  idempotency_key text,
  redeemed_at timestamptz not null default now()
);
create index redemptions_branch_created_idx on public.redemptions (branch_id, redeemed_at desc);
create index redemptions_customer_idx on public.redemptions (customer_id, redeemed_at desc);
create unique index redemptions_idempotency_uidx on public.redemptions (idempotency_key)
  where idempotency_key is not null;

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table public.notification_preferences (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  loyalty_notifications_enabled boolean not null default true,
  promotional_notifications_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger notification_preferences_set_updated_at before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'EXPIRED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index push_subscriptions_customer_idx on public.push_subscriptions (customer_id, status);
create trigger push_subscriptions_set_updated_at before update on public.push_subscriptions
  for each row execute function public.set_updated_at();

-- Outbox processed by the notification-dispatch Edge Function. Rows are created
-- inside the same transaction as the business event so nothing is lost.
create table public.notification_events (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  event_type text not null check (event_type in (
    'STAMP_EARNED', 'REWARD_ISSUED', 'VOUCHER_REDEEMED', 'VOUCHER_EXPIRING',
    'VOUCHER_EXPIRED', 'VOUCHER_REVOKED', 'TRANSACTION_REVERSED',
    'STAMPS_ADJUSTED', 'ACCOUNT_UPDATE', 'PROMOTIONAL'
  )),
  title text not null,
  body text not null,
  url text,
  related_entity_type text,
  related_entity_id uuid,
  status text not null default 'PENDING' check (status in ('PENDING', 'SENT', 'FAILED', 'SKIPPED')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index notification_events_status_created_idx on public.notification_events (status, created_at);
create index notification_events_customer_idx on public.notification_events (customer_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Audit trail (append-only, readable by super admins only)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('staff', 'customer', 'system')),
  actor_user_id uuid references public.users(id) on delete set null,
  actor_customer_id uuid references public.customers(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_user_idx on public.audit_logs (actor_user_id);
