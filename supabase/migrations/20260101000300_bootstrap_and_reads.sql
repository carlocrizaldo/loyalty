-- ===========================================================================
-- Digital Loyalty System - 0004 bootstrap + staff/admin read models
-- ---------------------------------------------------------------------------
-- First-run owner claim, staff portal context, and the read RPCs the
-- Administration portal needs (staff list, branch list, customer lookup,
-- voucher register, audit trail). Everything is SECURITY DEFINER and
-- re-checks the caller's role, exactly like 0002_functions.sql.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- First-run bootstrap: the very first staff member claims super_admin.
-- Allowed only while public.users is empty, and only while the auth email is
-- confirmed (auth.users.email_confirmed_at is not null).
-- ---------------------------------------------------------------------------
create or replace function public.claim_super_admin(p_full_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed timestamptz;
  v_existing public.users;
  v_user public.users;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_existing from public.users where auth_user_id = v_uid;
  if v_existing.id is not null then
    return jsonb_build_object(
      'id', v_existing.id, 'full_name', v_existing.full_name,
      'email', v_existing.email, 'role', v_existing.role,
      'already_claimed', true
    );
  end if;

  if exists (select 1 from public.users) then
    raise exception 'BOOTSTRAP_ALREADY_COMPLETED';
  end if;

  select u.email, u.email_confirmed_at into v_email, v_confirmed
    from auth.users u where u.id = v_uid;
  if v_email is null then
    raise exception 'EMAIL_REQUIRED';
  end if;
  if v_confirmed is null then
    raise exception 'EMAIL_NOT_CONFIRMED';
  end if;

  insert into public.users (auth_user_id, full_name, email, role, status)
  values (v_uid, coalesce(nullif(trim(p_full_name), ''), split_part(v_email, '@', 1)),
          lower(v_email), 'super_admin', 'ACTIVE')
  returning * into v_user;

  perform public.write_audit('staff', v_user.id, null, 'BOOTSTRAP_SUPER_ADMIN',
    'user', v_user.id, jsonb_build_object('email', v_user.email));

  return jsonb_build_object(
    'id', v_user.id, 'full_name', v_user.full_name, 'email', v_user.email,
    'role', v_user.role, 'already_claimed', false
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Portal context for a signed-in staff member: role + assigned branches.
-- Returns nulls when the auth user is not a staff member (customer portal).
-- ---------------------------------------------------------------------------
create or replace function public.get_staff_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user public.users;
  v_branches jsonb;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  select * into v_user from public.users
    where auth_user_id = auth.uid() and status = 'ACTIVE'
    limit 1;
  if not found then
    return jsonb_build_object('is_staff', false, 'staff', null, 'branches', '[]'::jsonb,
                              'bootstrap_available', not exists (select 1 from public.users));
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id, 'branch_code', b.branch_code, 'branch_name', b.branch_name,
           'status', b.status
         ) order by b.branch_name), '[]'::jsonb)
    into v_branches
    from public.branches b
    where b.status = 'ACTIVE'
      and (
        v_user.role = 'super_admin'
        or exists (select 1 from public.user_branches ub
                   where ub.user_id = v_user.id and ub.branch_id = b.id)
      );

  return jsonb_build_object(
    'is_staff', true,
    'staff', jsonb_build_object(
      'id', v_user.id, 'full_name', v_user.full_name, 'email', v_user.email,
      'username', v_user.username, 'role', v_user.role, 'status', v_user.status
    ),
    'branches', v_branches,
    'bootstrap_available', false
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff branch list for the cashier portal.
-- ---------------------------------------------------------------------------
create or replace function public.staff_list_branches()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_branches jsonb;
begin
  v_staff := public.rpc_staff(null, array['cashier', 'manager', 'super_admin']);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id, 'branch_code', b.branch_code, 'branch_name', b.branch_name,
           'address', b.address, 'contact_number', b.contact_number
         ) order by b.branch_name), '[]'::jsonb)
    into v_branches
    from public.branches b
    where b.status = 'ACTIVE'
      and (
        v_staff.role = 'super_admin'
        or exists (select 1 from public.user_branches ub
                   where ub.user_id = v_staff.id and ub.branch_id = b.id)
      );
  return v_branches;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: staff register
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_staff()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_result jsonb;
begin
  v_staff := public.rpc_staff(null, array['super_admin', 'manager']);

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', u.id, 'full_name', u.full_name, 'email', u.email,
           'username', u.username, 'role', u.role, 'status', u.status,
           'auth_linked', u.auth_user_id is not null,
           'created_at', u.created_at,
           'branches', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', b.id, 'branch_code', b.branch_code, 'branch_name', b.branch_name))
               from public.user_branches ub
               join public.branches b on b.id = ub.branch_id
               where ub.user_id = u.id
           ), '[]'::jsonb)
         ) order by u.full_name), '[]'::jsonb)
    into v_result
    from public.users u
    where v_staff.role = 'super_admin'
       or exists (select 1 from public.user_branches ub
                  where ub.user_id = u.id
                    and public.has_branch_access(ub.branch_id));
  return v_result;
end;
$$;

create or replace function public.admin_list_branches()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_result jsonb;
begin
  v_staff := public.rpc_staff(null, array['super_admin', 'manager']);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id, 'branch_code', b.branch_code, 'branch_name', b.branch_name,
           'address', b.address, 'contact_number', b.contact_number,
           'status', b.status, 'created_at', b.created_at,
           'staff_count', (select count(*) from public.user_branches ub where ub.branch_id = b.id),
           'transactions_30d', (select count(*) from public.transactions t
                                where t.branch_id = b.id and t.created_at > now() - interval '30 days'),
           'redemptions_30d', (select count(*) from public.redemptions rd
                               where rd.branch_id = b.id and rd.redeemed_at > now() - interval '30 days')
         ) order by b.branch_name), '[]'::jsonb)
    into v_result
    from public.branches b
    where v_staff.role = 'super_admin' or public.has_branch_access(b.id);
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: customer search + full customer record (profile, loyalty, ledger,
-- vouchers, transactions, redemptions)
-- ---------------------------------------------------------------------------
create or replace function public.admin_search_customers(
  p_query text default null,
  p_limit integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_q text := lower(trim(coalesce(p_query, '')));
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
begin
  v_staff := public.rpc_staff(null, array['super_admin', 'manager']);

  select count(*) into v_total
    from public.customers c
    where (
      v_q = ''
      or lower(coalesce(c.customer_code, '')) like '%' || v_q || '%'
      or lower(coalesce(c.full_name, '')) like '%' || v_q || '%'
      or lower(coalesce(c.email, '')) like '%' || v_q || '%'
      or coalesce(c.phone, '') like '%' || v_q || '%'
    );

  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_rows
    from (
      select jsonb_build_object(
        'id', c.id, 'customer_code', c.customer_code, 'full_name', c.full_name,
        'email', c.email, 'phone', c.phone, 'status', c.status,
        'created_at', c.created_at,
        'stamp_balance', coalesce(cl.current_stamp_balance, 0),
        'cycle_number', coalesce(cl.current_cycle_number, 0),
        'stamps_required', coalesce(lpv.stamps_required, 0),
        'active_vouchers', (select count(*) from public.vouchers v
                             where v.customer_id = c.id and v.status = 'ISSUED' and v.expires_at > now()),
        'transactions', (select count(*) from public.transactions t where t.customer_id = c.id)
      ) as x
      from public.customers c
      left join public.customer_loyalty cl on cl.customer_id = c.id
      left join public.loyalty_program_versions lpv on lpv.id = cl.current_program_version_id
      where (
        v_q = ''
        or lower(coalesce(c.customer_code, '')) like '%' || v_q || '%'
        or lower(coalesce(c.full_name, '')) like '%' || v_q || '%'
        or lower(coalesce(c.email, '')) like '%' || v_q || '%'
        or coalesce(c.phone, '') like '%' || v_q || '%'
      )
      order by c.created_at desc
      limit v_limit offset v_offset
    ) s;

  return jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'rows', v_rows);
end;
$$;

create or replace function public.admin_get_customer(p_customer uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_customer public.customers;
  v_result jsonb;
begin
  v_staff := public.rpc_staff(null, array['super_admin', 'manager', 'cashier']);
  select * into v_customer from public.customers where id = p_customer;
  if v_customer.id is null then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;

  select jsonb_build_object(
    'customer', jsonb_build_object(
      'id', v_customer.id, 'customer_code', v_customer.customer_code,
      'full_name', v_customer.full_name, 'email', v_customer.email,
      'phone', v_customer.phone, 'status', v_customer.status,
      'created_at', v_customer.created_at, 'deleted_at', v_customer.deleted_at
    ),
    'loyalty', coalesce((
      select jsonb_build_object(
        'current_stamp_balance', cl.current_stamp_balance,
        'current_cycle_number', cl.current_cycle_number,
        'stamps_required', lpv.stamps_required,
        'program_name', lp.program_name,
        'program_version', lpv.version_number,
        'updated_at', cl.updated_at
      )
      from public.customer_loyalty cl
      left join public.loyalty_program_versions lpv on lpv.id = cl.current_program_version_id
      left join public.loyalty_programs lp on lp.id = cl.loyalty_program_id
      where cl.customer_id = v_customer.id
      order by cl.updated_at desc limit 1
    ), '{}'::jsonb),
    'vouchers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'voucher_code', v.voucher_code, 'status', v.status,
        'cycle_number', v.cycle_number, 'issued_at', v.issued_at,
        'expires_at', v.expires_at, 'redeemed_at', v.redeemed_at,
        'revoked_at', v.revoked_at, 'issued_reason', v.issued_reason,
        'revoked_reason', v.revoked_reason,
        'reward_name', rw.reward_name
      ) order by v.issued_at desc)
      from public.vouchers v
      join public.rewards rw on rw.id = v.reward_id
      where v.customer_id = v_customer.id
    ), '[]'::jsonb),
    'transactions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'transaction_reference', t.transaction_reference,
        'receipt_reference', t.receipt_reference, 'purchase_amount', t.purchase_amount,
        'transaction_status', t.transaction_status, 'notes', t.notes,
        'created_at', t.created_at, 'reversed_at', t.reversed_at,
        'reversal_reason', t.reversal_reason,
        'branch_name', b.branch_name, 'cashier_name', u.full_name
      ) order by t.created_at desc)
      from (
        select * from public.transactions
        where customer_id = v_customer.id
        order by created_at desc limit 100
      ) t
      join public.branches b on b.id = t.branch_id
      left join public.users u on u.id = t.cashier_id
    ), '[]'::jsonb),
    'ledger', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sl.id, 'entry_type', sl.entry_type, 'stamp_quantity', sl.stamp_quantity,
        'balance_after', sl.balance_after, 'description', sl.description,
        'created_at', sl.created_at, 'created_by', u.full_name
      ) order by sl.created_at desc)
      from (
        select sl.* from public.stamp_ledger sl
        join public.customer_loyalty cl on cl.id = sl.customer_loyalty_id
        where cl.customer_id = v_customer.id
        order by sl.created_at desc limit 100
      ) sl
      left join public.users u on u.id = sl.created_by
    ), '[]'::jsonb),
    'redemptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', rd.id, 'redemption_reference', rd.redemption_reference,
        'redeemed_at', rd.redeemed_at, 'branch_name', b.branch_name,
        'cashier_name', u.full_name, 'voucher_code', v.voucher_code,
        'reward_name', rw.reward_name
      ) order by rd.redeemed_at desc)
      from public.redemptions rd
      join public.branches b on b.id = rd.branch_id
      join public.vouchers v on v.id = rd.voucher_id
      join public.rewards rw on rw.id = v.reward_id
      left join public.users u on u.id = rd.cashier_id
      where rd.customer_id = v_customer.id
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: voucher register
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_vouchers(
  p_status text default null,
  p_query text default null,
  p_limit integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_q text := lower(trim(coalesce(p_query, '')));
  v_status text := nullif(upper(trim(coalesce(p_status, ''))), '');
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
begin
  v_staff := public.rpc_staff(null, array['super_admin', 'manager']);

  select count(*) into v_total
    from public.vouchers v
    join public.customers c on c.id = v.customer_id
    where (v_status is null or v.status = v_status)
      and (
        v_q = ''
        or lower(v.voucher_code) like '%' || v_q || '%'
        or lower(coalesce(c.full_name, '')) like '%' || v_q || '%'
        or lower(coalesce(c.customer_code, '')) like '%' || v_q || '%'
      );

  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_rows
    from (
      select jsonb_build_object(
        'id', v.id, 'voucher_code', v.voucher_code, 'status', v.status,
        'cycle_number', v.cycle_number, 'issued_at', v.issued_at,
        'expires_at', v.expires_at, 'redeemed_at', v.redeemed_at,
        'revoked_at', v.revoked_at, 'revoked_reason', v.revoked_reason,
        'reward_name', rw.reward_name,
        'customer_id', c.id, 'customer_name', c.full_name, 'customer_code', c.customer_code,
        'redeemed_branch', (select b.branch_name from public.redemptions rd
                            join public.branches b on b.id = rd.branch_id
                            where rd.voucher_id = v.id limit 1)
      ) as x
      from public.vouchers v
      join public.customers c on c.id = v.customer_id
      join public.rewards rw on rw.id = v.reward_id
      where (v_status is null or v.status = v_status)
        and (
          v_q = ''
          or lower(v.voucher_code) like '%' || v_q || '%'
          or lower(coalesce(c.full_name, '')) like '%' || v_q || '%'
          or lower(coalesce(c.customer_code, '')) like '%' || v_q || '%'
        )
      order by v.issued_at desc
      limit v_limit offset v_offset
    ) s;

  return jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'rows', v_rows);
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: audit trail (super_admin only)
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_audit(
  p_limit integer default 50,
  p_offset integer default 0,
  p_action text default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
begin
  v_staff := public.rpc_staff(null, array['super_admin']);

  select count(*) into v_total from public.audit_logs a
    where p_action is null or a.action = p_action;

  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_rows
    from (
      select jsonb_build_object(
        'id', a.id, 'actor_type', a.actor_type, 'action', a.action,
        'entity_type', a.entity_type, 'entity_id', a.entity_id,
        'details', a.details, 'created_at', a.created_at,
        'actor_name', coalesce(u.full_name, c.full_name, a.actor_type)
      ) as x
      from public.audit_logs a
      left join public.users u on u.id = a.actor_user_id
      left join public.customers c on c.id = a.actor_customer_id
      where p_action is null or a.action = p_action
      order by a.created_at desc
      limit v_limit offset v_offset
    ) s;

  return jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'rows', v_rows);
end;
$$;

-- ---------------------------------------------------------------------------
-- Cashier: recent transactions at a branch (for the "today" panel)
-- ---------------------------------------------------------------------------
create or replace function public.staff_recent_transactions(
  p_branch_id uuid,
  p_limit integer default 20
) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_result jsonb;
begin
  v_staff := public.rpc_staff(p_branch_id, array['cashier', 'manager', 'super_admin']);
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_result
    from (
      select jsonb_build_object(
        'id', t.id, 'transaction_reference', t.transaction_reference,
        'receipt_reference', t.receipt_reference, 'customer_name', c.full_name,
        'customer_code', c.customer_code, 'purchase_amount', t.purchase_amount,
        'transaction_status', t.transaction_status, 'created_at', t.created_at,
        'cashier_name', u.full_name
      ) as x
      from public.transactions t
      join public.customers c on c.id = t.customer_id
      left join public.users u on u.id = t.cashier_id
      where t.branch_id = p_branch_id
      order by t.created_at desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    ) s;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function public.claim_super_admin(text) from public, anon;
revoke all on function public.get_staff_context() from public, anon;
revoke all on function public.staff_list_branches() from public, anon;
revoke all on function public.admin_list_staff() from public, anon;
revoke all on function public.admin_list_branches() from public, anon;
revoke all on function public.admin_search_customers(text, integer, integer) from public, anon;
revoke all on function public.admin_get_customer(uuid) from public, anon;
revoke all on function public.admin_list_vouchers(text, text, integer, integer) from public, anon;
revoke all on function public.admin_list_audit(integer, integer, text) from public, anon;
revoke all on function public.staff_recent_transactions(uuid, integer) from public, anon;

grant execute on function public.claim_super_admin(text) to authenticated;
grant execute on function public.get_staff_context() to authenticated;
grant execute on function public.staff_list_branches() to authenticated;
grant execute on function public.admin_list_staff() to authenticated;
grant execute on function public.admin_list_branches() to authenticated;
grant execute on function public.admin_search_customers(text, integer, integer) to authenticated;
grant execute on function public.admin_get_customer(uuid) to authenticated;
grant execute on function public.admin_list_vouchers(text, text, integer, integer) to authenticated;
grant execute on function public.admin_list_audit(integer, integer, text) to authenticated;
grant execute on function public.staff_recent_transactions(uuid, integer) to authenticated;
