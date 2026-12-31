-- ===========================================================================
-- Digital Loyalty System - 0003 row level security
-- ---------------------------------------------------------------------------
-- Every public table has RLS enabled. Authenticated users may only READ rows
-- relevant to them and the branches they work for. There are NO insert /
-- update / delete policies for anon or authenticated: all writes go through
-- the SECURITY DEFINER RPCs in 0002_functions.sql (which bypass RLS because
-- they are owned by the table owner) or the service_role Edge Functions.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Policy helpers. SECURITY DEFINER so policies can inspect staff tables
-- without recursing into their own RLS.
-- ---------------------------------------------------------------------------
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.users u
    where u.auth_user_id = auth.uid() and u.status = 'ACTIVE'
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.users u
    where u.auth_user_id = auth.uid()
      and u.status = 'ACTIVE'
      and u.role = 'super_admin'
  );
$$;

create or replace function public.is_self_staff(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.users u
    where u.id = p_user and u.auth_user_id = auth.uid()
  );
$$;

-- True when p_customer has transacted at any branch the caller works for.
create or replace function public.staff_can_see_customer(p_customer uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.transactions t
    where t.customer_id = p_customer
      and public.has_branch_access(t.branch_id)
  );
$$;

revoke all on function public.is_staff() from public, anon;
revoke all on function public.is_super_admin() from public, anon;
revoke all on function public.is_self_staff(uuid) from public, anon;
revoke all on function public.staff_can_see_customer(uuid) from public, anon;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.is_self_staff(uuid) to authenticated;
grant execute on function public.staff_can_see_customer(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere and lock down default grants
-- ---------------------------------------------------------------------------
alter table public.branches enable row level security;
alter table public.users enable row level security;
alter table public.user_branches enable row level security;
alter table public.customers enable row level security;
alter table public.auth_identities enable row level security;
alter table public.loyalty_programs enable row level security;
alter table public.loyalty_program_versions enable row level security;
alter table public.rewards enable row level security;
alter table public.loyalty_program_branches enable row level security;
alter table public.customer_loyalty enable row level security;
alter table public.transactions enable row level security;
alter table public.stamp_ledger enable row level security;
alter table public.vouchers enable row level security;
alter table public.redemptions enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_events enable row level security;
alter table public.audit_logs enable row level security;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;

-- ---------------------------------------------------------------------------
-- Organisation
-- ---------------------------------------------------------------------------
create policy branches_select on public.branches
  for select to authenticated
  using (status = 'ACTIVE' or public.is_staff() or public.has_branch_access(id));

create policy users_select_self on public.users
  for select to authenticated
  using (auth_user_id = auth.uid() or public.is_super_admin());

create policy user_branches_select_self on public.user_branches
  for select to authenticated
  using (public.is_self_staff(user_id) or public.is_super_admin());

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------
create policy customers_select on public.customers
  for select to authenticated
  using (
    public.current_customer_id() = id
    or public.is_super_admin()
    or public.staff_can_see_customer(id)
  );

create policy auth_identities_select on public.auth_identities
  for select to authenticated
  using (
    customer_id = public.current_customer_id()
    or provider_subject = auth.uid()::text
    or public.is_super_admin()
  );

-- ---------------------------------------------------------------------------
-- Programme configuration (read-only reference data)
-- ---------------------------------------------------------------------------
create policy loyalty_programs_select on public.loyalty_programs
  for select to authenticated
  using (status = 'ACTIVE' or public.is_staff());

create policy loyalty_program_versions_select on public.loyalty_program_versions
  for select to authenticated
  using (
    public.is_staff()
    or exists (
      select 1 from public.loyalty_programs lp
      where lp.id = loyalty_program_versions.loyalty_program_id
        and lp.status = 'ACTIVE'
    )
  );

create policy rewards_select on public.rewards
  for select to authenticated
  using (
    public.is_staff()
    or exists (
      select 1
      from public.loyalty_program_versions v
      join public.loyalty_programs lp on lp.id = v.loyalty_program_id
      where v.id = rewards.loyalty_program_version_id
        and lp.status = 'ACTIVE'
        and v.effective_from <= now()
        and (v.effective_until is null or v.effective_until > now())
    )
  );

create policy loyalty_program_branches_select on public.loyalty_program_branches
  for select to authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- Loyalty state, transactions, ledger, vouchers, redemptions
-- ---------------------------------------------------------------------------
create policy customer_loyalty_select on public.customer_loyalty
  for select to authenticated
  using (
    customer_id = public.current_customer_id()
    or public.is_super_admin()
    or public.staff_can_see_customer(customer_id)
  );

create policy transactions_select on public.transactions
  for select to authenticated
  using (
    customer_id = public.current_customer_id()
    or public.is_super_admin()
    or public.has_branch_access(branch_id)
  );

create policy stamp_ledger_select on public.stamp_ledger
  for select to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.customer_loyalty cl
      where cl.id = stamp_ledger.customer_loyalty_id
        and (
          cl.customer_id = public.current_customer_id()
          or public.staff_can_see_customer(cl.customer_id)
        )
    )
  );

create policy vouchers_select on public.vouchers
  for select to authenticated
  using (
    customer_id = public.current_customer_id()
    or public.is_super_admin()
    or public.staff_can_see_customer(customer_id)
  );

create policy redemptions_select on public.redemptions
  for select to authenticated
  using (
    customer_id = public.current_customer_id()
    or public.is_super_admin()
    or public.has_branch_access(branch_id)
  );

-- ---------------------------------------------------------------------------
-- Notifications and audit
-- ---------------------------------------------------------------------------
create policy notification_preferences_select on public.notification_preferences
  for select to authenticated
  using (customer_id = public.current_customer_id() or public.is_super_admin());

create policy push_subscriptions_select on public.push_subscriptions
  for select to authenticated
  using (customer_id = public.current_customer_id());

create policy notification_events_select on public.notification_events
  for select to authenticated
  using (customer_id = public.current_customer_id() or public.is_super_admin());

create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (public.is_super_admin());
