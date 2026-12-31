-- ===========================================================================
-- Digital Loyalty System - 0002 backend functions (RPC) [20260101000100]
-- ---------------------------------------------------------------------------
-- Every privileged mutation is a SECURITY DEFINER function defined here.
-- The browser never writes to tables directly; it only calls these RPCs with
-- the publishable anon key. Errors are raised as short machine-readable codes
-- (e.g. 'CUSTOMER_NOT_ACTIVE') that the frontend maps to friendly text.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

-- Append-only audit helper.
create or replace function public.write_audit(
  p_actor_type text,
  p_user_id uuid,
  p_customer_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_details jsonb default '{}'::jsonb
) returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.audit_logs(actor_type, actor_user_id, actor_customer_id, action, entity_type, entity_id, details)
  values (p_actor_type, p_user_id, p_customer_id, p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

-- Queue an asynchronous notification. Honours customer preferences.
create or replace function public.queue_notification(
  p_customer_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_url text default null,
  p_entity_type text default null,
  p_entity_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_loyalty boolean;
  v_promo boolean;
  v_status text := 'PENDING';
begin
  select loyalty_notifications_enabled, promotional_notifications_enabled
    into v_loyalty, v_promo
    from public.notification_preferences where customer_id = p_customer_id;
  if not found then
    v_loyalty := true;
    v_promo := true;
  end if;
  if p_type = 'PROMOTIONAL' and not v_promo then
    v_status := 'SKIPPED';
  elsif p_type <> 'PROMOTIONAL' and not v_loyalty then
    v_status := 'SKIPPED';
  end if;
  insert into public.notification_events(customer_id, event_type, title, body, url, related_entity_type, related_entity_id, status)
  values (p_customer_id, p_type, p_title, p_body, p_url, p_entity_type, p_entity_id, v_status)
  returning id into v_id;
  return v_id;
end;
$$;

-- Validate the calling staff member. Optionally requires one of p_roles and
-- access to p_branch. Returns the staff row.
create or replace function public.rpc_staff(
  p_branch uuid default null,
  p_roles text[] default null
) returns public.users
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user public.users;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  select * into v_user from public.users
    where auth_user_id = auth.uid() and status = 'ACTIVE';
  if not found then
    raise exception 'STAFF_NOT_AUTHORIZED';
  end if;
  if p_roles is not null and not (v_user.role = any(p_roles)) then
    raise exception 'ROLE_NOT_ALLOWED';
  end if;
  if p_branch is not null and v_user.role <> 'super_admin' then
    if not exists (
      select 1 from public.user_branches ub
      where ub.user_id = v_user.id and ub.branch_id = p_branch
    ) then
      raise exception 'BRANCH_NOT_ASSIGNED';
    end if;
  end if;
  return v_user;
end;
$$;

-- Does the current auth user have access to the given branch?
create or replace function public.has_branch_access(p_branch uuid)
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
      and (
        u.role = 'super_admin'
        or exists (
          select 1 from public.user_branches ub
          where ub.user_id = u.id and ub.branch_id = p_branch
        )
      )
  );
$$;

-- Does the current auth user work for any branch of this loyalty programme?
create or replace function public.has_program_access(p_program uuid)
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
      and (
        u.role = 'super_admin'
        or exists (
          select 1 from public.loyalty_program_branches lpb
          join public.user_branches ub on ub.branch_id = lpb.branch_id
          where lpb.loyalty_program_id = p_program and ub.user_id = u.id
        )
        or not exists (
          select 1 from public.loyalty_program_branches lpb
          where lpb.loyalty_program_id = p_program
        )
      )
  );
$$;

-- The customer linked to the calling auth user (or null).
create or replace function public.current_customer_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select ai.customer_id
  from public.auth_identities ai
  join public.customers c on c.id = ai.customer_id
  where ai.provider = 'supabase'
    and ai.provider_subject = auth.uid()::text
    and c.status = 'ACTIVE'
  limit 1;
$$;

-- Create the customer_loyalty row for the active programme if missing.
create or replace function public.ensure_customer_loyalty(p_customer uuid)
returns public.customer_loyalty
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_program public.loyalty_programs;
  v_version public.loyalty_program_versions;
  v_row public.customer_loyalty;
begin
  select * into v_program
  from public.loyalty_programs lp
  where lp.status = 'ACTIVE'
    and (lp.start_date is null or lp.start_date <= current_date)
    and (lp.end_date is null or lp.end_date >= current_date)
  order by lp.created_at asc
  limit 1;
  if v_program.id is null then
    raise exception 'NO_ACTIVE_PROGRAM';
  end if;
  select * into v_version
  from public.loyalty_program_versions v
  where v.loyalty_program_id = v_program.id
    and v.effective_from <= now()
    and (v.effective_until is null or v.effective_until > now())
  order by v.version_number desc
  limit 1;
  insert into public.customer_loyalty(customer_id, loyalty_program_id, current_program_version_id)
  values (p_customer, v_program.id, v_version.id)
  on conflict (customer_id, loyalty_program_id) do nothing;
  select * into v_row from public.customer_loyalty
    where customer_id = p_customer and loyalty_program_id = v_program.id;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Customer self-service RPCs
-- ---------------------------------------------------------------------------

create or replace function public.register_customer(
  p_full_name text,
  p_email text default null,
  p_phone text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_customer public.customers;
  v_existing_id uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  v_email := nullif(lower(trim(coalesce(p_email, auth.jwt() ->> 'email', ''))), '');
  if length(trim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'FULL_NAME_REQUIRED';
  end if;

  select ai.customer_id into v_existing_id
    from public.auth_identities ai
    where ai.provider = 'supabase' and ai.provider_subject = v_uid::text;

  if v_existing_id is null then
    -- Link an existing branch-created customer with the same email if it is
    -- not yet claimed by another auth identity.
    if v_email is not null then
      select c.id into v_existing_id
      from public.customers c
      where lower(c.email) = v_email
        and c.status <> 'DELETED'
        and not exists (
          select 1 from public.auth_identities ai
          where ai.customer_id = c.id and ai.provider = 'supabase'
        )
      limit 1;
    end if;

    if v_existing_id is null then
      begin
        insert into public.customers(full_name, email, phone)
        values (trim(p_full_name), v_email, nullif(trim(coalesce(p_phone, '')), ''))
        returning * into v_customer;
      exception when unique_violation then
        raise exception 'EMAIL_ALREADY_REGISTERED';
      end;
    else
      update public.customers
        set full_name = coalesce(nullif(trim(coalesce(p_full_name, '')), ''), full_name),
            phone = coalesce(nullif(trim(coalesce(p_phone, '')), ''), phone)
        where id = v_existing_id
        returning * into v_customer;
    end if;

    insert into public.auth_identities(customer_id, provider, provider_subject, email)
    values (v_customer.id, 'supabase', v_uid::text, v_email);
  else
    update public.customers
      set full_name = coalesce(nullif(trim(coalesce(p_full_name, '')), ''), full_name),
          phone = coalesce(nullif(trim(coalesce(p_phone, '')), ''), phone)
      where id = v_existing_id
      returning * into v_customer;
    update public.auth_identities
      set last_login_at = now(), email = coalesce(v_email, email)
      where provider = 'supabase' and provider_subject = v_uid::text;
  end if;

  insert into public.notification_preferences(customer_id)
  values (v_customer.id)
  on conflict (customer_id) do nothing;

  begin
    perform public.ensure_customer_loyalty(v_customer.id);
  exception when others then
    null; -- no active programme yet; loyalty row is created on first stamp
  end;

  perform public.write_audit('customer', null, v_customer.id, 'CUSTOMER_REGISTERED', 'customer', v_customer.id,
    jsonb_build_object('email', v_email));

  return jsonb_build_object('customer', jsonb_build_object(
    'id', v_customer.id,
    'customer_code', v_customer.customer_code,
    'full_name', v_customer.full_name,
    'email', v_customer.email,
    'phone', v_customer.phone,
    'status', v_customer.status
  ));
end;
$$;

create or replace function public.get_my_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_cid uuid := public.current_customer_id();
  v_customer public.customers;
  v_loyalty public.customer_loyalty;
  v_version public.loyalty_program_versions;
  v_program public.loyalty_programs;
  v_reward public.rewards;
  v_prefs public.notification_preferences;
begin
  if v_cid is null then
    raise exception 'CUSTOMER_PROFILE_REQUIRED';
  end if;

  select * into v_customer from public.customers where id = v_cid;
  select * into v_loyalty from public.customer_loyalty
    where customer_id = v_cid order by updated_at desc limit 1;
  if v_loyalty.id is not null then
    select * into v_program from public.loyalty_programs where id = v_loyalty.loyalty_program_id;
    if v_loyalty.current_program_version_id is not null then
      select * into v_version from public.loyalty_program_versions where id = v_loyalty.current_program_version_id;
    end if;
    if v_version.id is null then
      select v.* into v_version from public.loyalty_program_versions v
        where v.loyalty_program_id = v_loyalty.loyalty_program_id
        order by v.version_number desc limit 1;
    end if;
    if v_version.id is not null then
      select * into v_reward from public.rewards
        where loyalty_program_version_id = v_version.id and status = 'ACTIVE'
        order by created_at asc limit 1;
    end if;
  else
    select * into v_program
    from public.loyalty_programs lp
    where lp.status = 'ACTIVE'
      and (lp.start_date is null or lp.start_date <= current_date)
      and (lp.end_date is null or lp.end_date >= current_date)
    order by lp.created_at asc
    limit 1;
    if v_program.id is not null then
      select * into v_version
      from public.loyalty_program_versions v
      where v.loyalty_program_id = v_program.id
        and v.effective_from <= now()
        and (v.effective_until is null or v.effective_until > now())
      order by v.version_number desc
      limit 1;
    end if;
    if v_version.id is not null then
      select * into v_reward from public.rewards
        where loyalty_program_version_id = v_version.id and status = 'ACTIVE'
        order by created_at asc limit 1;
    end if;
  end if;

  select * into v_prefs from public.notification_preferences where customer_id = v_cid;

  return jsonb_build_object(
    'customer', jsonb_build_object(
      'id', v_customer.id,
      'customer_code', v_customer.customer_code,
      'full_name', v_customer.full_name,
      'email', v_customer.email,
      'phone', v_customer.phone,
      'qr_token', v_customer.qr_token,
      'status', v_customer.status,
      'created_at', v_customer.created_at
    ),
    'program', case when v_program.id is null then null else jsonb_build_object(
      'id', v_program.id,
      'program_name', v_program.program_name,
      'description', v_program.description,
      'eligibility_rules', v_program.eligibility_rules
    ) end,
    'loyalty', jsonb_build_object(
      'stamp_balance', coalesce(v_loyalty.current_stamp_balance, 0),
      'stamps_required', coalesce(v_version.stamps_required, 0),
      'cycle_number', coalesce(v_loyalty.current_cycle_number, 0),
      'version_number', v_version.version_number
    ),
    'reward', case when v_reward.id is null then null else jsonb_build_object(
      'id', v_reward.id,
      'reward_name', v_reward.reward_name,
      'reward_description', v_reward.reward_description,
      'voucher_validity_days', v_reward.voucher_validity_days
    ) end,
    'vouchers', coalesce((
      select jsonb_agg(x order by x ->> 'issued_at' desc)
      from (
        select jsonb_build_object(
          'id', v.id,
          'voucher_code', v.voucher_code,
          'qr_token', v.qr_token,
          'reward_name', r.reward_name,
          'reward_description', r.reward_description,
          'status', case when v.status = 'ISSUED' and v.expires_at <= now() then 'EXPIRED' else v.status end,
          'issued_at', v.issued_at,
          'expires_at', v.expires_at,
          'redeemed_at', v.redeemed_at,
          'revoked_reason', v.revoked_reason
        ) as x
        from public.vouchers v
        join public.rewards r on r.id = v.reward_id
        where v.customer_id = v_cid and v.status in ('ISSUED', 'REDEEMED')
        order by v.issued_at desc
        limit 20
      ) s
    ), '[]'::jsonb),
    'recent_transactions', coalesce((
      select jsonb_agg(x order by x ->> 'created_at' desc)
      from (
        select jsonb_build_object(
          'id', t.id,
          'transaction_reference', t.transaction_reference,
          'receipt_reference', t.receipt_reference,
          'branch_name', b.branch_name,
          'purchase_amount', t.purchase_amount,
          'transaction_status', t.transaction_status,
          'notes', t.notes,
          'created_at', t.created_at
        ) as x
        from public.transactions t
        join public.branches b on b.id = t.branch_id
        where t.customer_id = v_cid
        order by t.created_at desc
        limit 10
      ) s
    ), '[]'::jsonb),
    'recent_redemptions', coalesce((
      select jsonb_agg(x order by x ->> 'redeemed_at' desc)
      from (
        select jsonb_build_object(
          'id', rd.id,
          'redemption_reference', rd.redemption_reference,
          'branch_name', b.branch_name,
          'reward_name', rw.reward_name,
          'voucher_code', vv.voucher_code,
          'redeemed_at', rd.redeemed_at
        ) as x
        from public.redemptions rd
        join public.branches b on b.id = rd.branch_id
        join public.vouchers vv on vv.id = rd.voucher_id
        join public.rewards rw on rw.id = vv.reward_id
        where rd.customer_id = v_cid
        order by rd.redeemed_at desc
        limit 10
      ) s
    ), '[]'::jsonb),
    'notifications', coalesce((
      select jsonb_agg(x order by x ->> 'created_at' desc)
      from (
        select jsonb_build_object(
          'id', n.id,
          'event_type', n.event_type,
          'title', n.title,
          'body', n.body,
          'url', n.url,
          'created_at', n.created_at
        ) as x
        from public.notification_events n
        where n.customer_id = v_cid and n.status in ('PENDING', 'SENT')
        order by n.created_at desc
        limit 15
      ) s
    ), '[]'::jsonb),
    'preferences', jsonb_build_object(
      'loyalty_notifications_enabled', coalesce(v_prefs.loyalty_notifications_enabled, true),
      'promotional_notifications_enabled', coalesce(v_prefs.promotional_notifications_enabled, true),
      'push_enabled', exists (
        select 1 from public.push_subscriptions ps
        where ps.customer_id = v_cid and ps.status = 'ACTIVE'
      )
    )
  );
end;
$$;

create or replace function public.update_my_profile(
  p_full_name text,
  p_phone text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cid uuid := public.current_customer_id();
  v_customer public.customers;
begin
  if v_cid is null then
    raise exception 'CUSTOMER_PROFILE_REQUIRED';
  end if;
  if length(trim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'FULL_NAME_REQUIRED';
  end if;
  update public.customers
    set full_name = trim(p_full_name),
        phone = nullif(trim(coalesce(p_phone, '')), '')
    where id = v_cid
    returning * into v_customer;

  perform public.write_audit('customer', null, v_cid, 'PROFILE_UPDATED', 'customer', v_cid,
    jsonb_build_object('full_name', v_customer.full_name, 'phone', v_customer.phone));

  return jsonb_build_object('customer', jsonb_build_object(
    'id', v_customer.id,
    'customer_code', v_customer.customer_code,
    'full_name', v_customer.full_name,
    'email', v_customer.email,
    'phone', v_customer.phone
  ));
end;
$$;

create or replace function public.regenerate_my_qr_token()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cid uuid := public.current_customer_id();
  v_token text;
begin
  if v_cid is null then
    raise exception 'CUSTOMER_PROFILE_REQUIRED';
  end if;
  update public.customers
    set qr_token = replace(gen_random_uuid()::text, '-', '')
    where id = v_cid
    returning qr_token into v_token;
  perform public.write_audit('customer', null, v_cid, 'QR_TOKEN_REGENERATED', 'customer', v_cid, '{}'::jsonb);
  return jsonb_build_object('qr_token', v_token);
end;
$$;

create or replace function public.update_notification_preferences(
  p_loyalty_enabled boolean default true,
  p_promotional_enabled boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cid uuid := public.current_customer_id();
  v_prefs public.notification_preferences;
begin
  if v_cid is null then
    raise exception 'CUSTOMER_PROFILE_REQUIRED';
  end if;
  insert into public.notification_preferences(customer_id, loyalty_notifications_enabled, promotional_notifications_enabled)
  values (v_cid, coalesce(p_loyalty_enabled, true), coalesce(p_promotional_enabled, true))
  on conflict (customer_id) do update
    set loyalty_notifications_enabled = excluded.loyalty_notifications_enabled,
        promotional_notifications_enabled = excluded.promotional_notifications_enabled,
        updated_at = now()
  returning * into v_prefs;

  perform public.write_audit('customer', null, v_cid, 'NOTIFICATION_PREFERENCES_UPDATED', 'customer', v_cid,
    to_jsonb(v_prefs));

  return jsonb_build_object(
    'loyalty_notifications_enabled', v_prefs.loyalty_notifications_enabled,
    'promotional_notifications_enabled', v_prefs.promotional_notifications_enabled
  );
end;
$$;

create or replace function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cid uuid := public.current_customer_id();
  v_id uuid;
begin
  if v_cid is null then
    raise exception 'CUSTOMER_PROFILE_REQUIRED';
  end if;
  if length(trim(coalesce(p_endpoint, ''))) < 10 or length(trim(coalesce(p_p256dh, ''))) < 10
     or length(trim(coalesce(p_auth, ''))) < 5 then
    raise exception 'INVALID_PUSH_SUBSCRIPTION';
  end if;
  insert into public.push_subscriptions(customer_id, endpoint, p256dh, auth, user_agent, status)
  values (v_cid, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 500), 'ACTIVE')
  on conflict (endpoint) do update
    set customer_id = excluded.customer_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        status = 'ACTIVE',
        updated_at = now(),
        last_used_at = now()
  returning id into v_id;

  return jsonb_build_object('subscription_id', v_id, 'status', 'ACTIVE');
end;
$$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cid uuid := public.current_customer_id();
  v_count integer;
begin
  if v_cid is null then
    raise exception 'CUSTOMER_PROFILE_REQUIRED';
  end if;
  delete from public.push_subscriptions where customer_id = v_cid and endpoint = p_endpoint;
  get diagnostics v_count = row_count;
  return jsonb_build_object('removed', v_count);
end;
$$;

create or replace function public.delete_my_account()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cid uuid := public.current_customer_id();
begin
  if v_cid is null then
    raise exception 'CUSTOMER_PROFILE_REQUIRED';
  end if;
  -- Anonymise the customer record; financial/loyalty history is retained
  -- under the opaque customer id (spec 12.3).
  update public.customers
    set full_name = 'Deleted customer',
        email = null,
        phone = null,
        status = 'DELETED',
        deleted_at = now()
    where id = v_cid;
  update public.vouchers
    set status = 'REVOKED', revoked_at = now(), revoked_reason = 'Account deleted'
    where customer_id = v_cid and status = 'ISSUED';
  delete from public.push_subscriptions where customer_id = v_cid;
  update public.auth_identities set email = null where customer_id = v_cid;
  perform public.write_audit('customer', null, v_cid, 'ACCOUNT_DELETED', 'customer', v_cid, '{}'::jsonb);
  return jsonb_build_object('deleted', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff RPCs - customer lookup and stamp issuance
-- ---------------------------------------------------------------------------

create or replace function public.staff_lookup_customer(
  p_query text,
  p_branch_id uuid default null,
  p_limit integer default 10
) returns table (
  id uuid,
  customer_code text,
  full_name text,
  email text,
  phone text,
  status text,
  stamp_balance integer,
  stamps_required integer,
  cycle_number integer
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_q text := trim(coalesce(p_query, ''));
begin
  v_staff := public.rpc_staff(p_branch_id, array['cashier', 'manager', 'super_admin']);
  if length(v_q) < 2 then
    raise exception 'QUERY_TOO_SHORT';
  end if;

  return query
  select c.id,
         c.customer_code,
         c.full_name,
         c.email,
         c.phone,
         c.status,
         coalesce(cl.current_stamp_balance, 0),
         coalesce(lpv.stamps_required, 0),
         coalesce(cl.current_cycle_number, 0)
  from public.customers c
  left join public.customer_loyalty cl on cl.customer_id = c.id
  left join public.loyalty_program_versions lpv on lpv.id = cl.current_program_version_id
  where c.status <> 'DELETED'
    and (
      upper(c.customer_code) = upper(v_q)
      or c.qr_token = v_q
      or regexp_replace(coalesce(c.phone, ''), '[^0-9+]', '', 'g') = regexp_replace(v_q, '[^0-9+]', '', 'g')
      or lower(coalesce(c.email, '')) = lower(v_q)
      or lower(coalesce(c.full_name, '')) like '%' || lower(v_q) || '%'
    )
  order by
    case when upper(c.customer_code) = upper(v_q) or c.qr_token = v_q then 0 else 1 end,
    c.full_name
  limit least(greatest(coalesce(p_limit, 10), 1), 25);
end;
$$;

create or replace function public.issue_stamp(
  p_customer_id uuid,
  p_branch_id uuid,
  p_receipt_reference text,
  p_purchase_amount numeric default null,
  p_notes text default null,
  p_idempotency_key text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_customer public.customers;
  v_branch public.branches;
  v_program public.loyalty_programs;
  v_loyalty public.customer_loyalty;
  v_version public.loyalty_program_versions;
  v_next_version public.loyalty_program_versions;
  v_reward public.rewards;
  v_txn public.transactions;
  v_existing_txn public.transactions;
  v_voucher public.vouchers;
  v_receipt text := nullif(trim(coalesce(p_receipt_reference, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_balance integer;
  v_required integer;
  v_msg_balance integer;
begin
  v_staff := public.rpc_staff(p_branch_id, array['cashier', 'manager', 'super_admin']);

  select * into v_branch from public.branches where id = p_branch_id;
  if not found or v_branch.status <> 'ACTIVE' then
    raise exception 'BRANCH_NOT_ACTIVE';
  end if;

  if p_purchase_amount is not null and p_purchase_amount < 0 then
    raise exception 'INVALID_PURCHASE_AMOUNT';
  end if;

  -- Idempotency: a retried call returns the original result unchanged.
  if v_idem is not null then
    select * into v_existing_txn from public.transactions where idempotency_key = v_idem;
    if found then
      select * into v_voucher from public.vouchers where issued_by_transaction_id = v_existing_txn.id limit 1;
      return jsonb_build_object(
        'idempotent', true,
        'transaction', to_jsonb(v_existing_txn),
        'voucher', case when v_voucher.id is null then null else to_jsonb(v_voucher) end,
        'stamp', jsonb_build_object(
          'earned', 1,
          'balance', (select current_stamp_balance from public.customer_loyalty
                      where customer_id = v_existing_txn.customer_id order by updated_at desc limit 1),
          'stamps_required', (select lpv.stamps_required
                              from public.customer_loyalty cl
                              join public.loyalty_program_versions lpv on lpv.id = cl.current_program_version_id
                              where cl.customer_id = v_existing_txn.customer_id order by cl.updated_at desc limit 1)
        )
      );
    end if;
  end if;

  select * into v_customer from public.customers where id = p_customer_id;
  if not found then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  if v_customer.status <> 'ACTIVE' then
    raise exception 'CUSTOMER_NOT_ACTIVE';
  end if;

  if v_receipt is null then
    raise exception 'RECEIPT_REFERENCE_REQUIRED';
  end if;
  if length(v_receipt) > 80 then
    raise exception 'RECEIPT_REFERENCE_TOO_LONG';
  end if;
  if exists (
    select 1 from public.transactions
    where branch_id = p_branch_id
      and lower(receipt_reference) = lower(v_receipt)
      and transaction_status = 'COMPLETED'
  ) then
    raise exception 'DUPLICATE_RECEIPT';
  end if;

  v_loyalty := public.ensure_customer_loyalty(p_customer_id);
  select * into v_loyalty from public.customer_loyalty where id = v_loyalty.id for update;

  select * into v_program from public.loyalty_programs where id = v_loyalty.loyalty_program_id;
  if not found or v_program.status <> 'ACTIVE' then
    raise exception 'NO_ACTIVE_PROGRAM';
  end if;
  if v_program.end_date is not null and v_program.end_date < current_date then
    raise exception 'PROGRAM_ENDED';
  end if;

  if exists (select 1 from public.loyalty_program_branches b where b.loyalty_program_id = v_program.id)
     and not exists (
       select 1 from public.loyalty_program_branches b
       where b.loyalty_program_id = v_program.id and b.branch_id = p_branch_id
     ) then
    raise exception 'BRANCH_NOT_ELIGIBLE';
  end if;

  if v_loyalty.current_program_version_id is not null then
    select * into v_version from public.loyalty_program_versions where id = v_loyalty.current_program_version_id;
  end if;
  if v_version.id is null then
    select v.* into v_version from public.loyalty_program_versions v
      where v.loyalty_program_id = v_loyalty.loyalty_program_id
      order by v.version_number desc limit 1;
  end if;
  if v_version.id is null then
    raise exception 'NO_ACTIVE_PROGRAM_VERSION';
  end if;
  v_required := v_version.stamps_required;

  begin
    insert into public.transactions(customer_id, branch_id, cashier_id, receipt_reference, purchase_amount, notes, idempotency_key)
    values (p_customer_id, p_branch_id, v_staff.id, v_receipt, p_purchase_amount, v_notes, v_idem)
    returning * into v_txn;
  exception when unique_violation then
    raise exception 'DUPLICATE_RECEIPT';
  end;

  v_balance := v_loyalty.current_stamp_balance + 1;

  insert into public.stamp_ledger(customer_loyalty_id, transaction_id, program_version_id, entry_type, stamp_quantity, balance_after, description, created_by)
  values (v_loyalty.id, v_txn.id, v_version.id, 'EARN', 1, v_balance, 'Purchase ' || v_txn.transaction_reference, v_staff.id);

  update public.customer_loyalty
    set current_stamp_balance = v_balance, current_program_version_id = v_version.id
    where id = v_loyalty.id;

  v_msg_balance := v_balance;

  -- Threshold reached: issue reward voucher, reset balance, advance cycle.
  if v_balance >= v_required then
    select * into v_reward from public.rewards
      where loyalty_program_version_id = v_version.id and status = 'ACTIVE'
      order by created_at asc limit 1;

    if v_reward.id is not null then
      insert into public.vouchers(customer_id, reward_id, loyalty_program_id, cycle_number, expires_at, issued_reason, issued_by_transaction_id)
      values (
        p_customer_id,
        v_reward.id,
        v_loyalty.loyalty_program_id,
        v_loyalty.current_cycle_number + 1,
        now() + make_interval(days => v_reward.voucher_validity_days),
        'Stamp threshold reached',
        v_txn.id
      )
      returning * into v_voucher;

      insert into public.stamp_ledger(customer_loyalty_id, transaction_id, program_version_id, entry_type, stamp_quantity, balance_after, description, created_by)
      values (v_loyalty.id, v_txn.id, v_version.id, 'RESET', -v_balance, 0,
              'Cycle completed - reward ' || v_voucher.voucher_code || ' issued', v_staff.id);

      select v.* into v_next_version from public.loyalty_program_versions v
        where v.loyalty_program_id = v_loyalty.loyalty_program_id
          and v.effective_from <= now()
          and (v.effective_until is null or v.effective_until > now())
        order by v.version_number desc limit 1;

      update public.customer_loyalty
        set current_stamp_balance = 0,
            current_cycle_number = current_cycle_number + 1,
            current_program_version_id = coalesce(v_next_version.id, v_version.id)
        where id = v_loyalty.id;

      perform public.queue_notification(
        p_customer_id, 'REWARD_ISSUED',
        'You earned a free reward!',
        'Congratulations! Your ' || v_reward.reward_name || ' reward is ready. Redeem it within ' || v_reward.voucher_validity_days || ' days.',
        '/customer/rewards', 'voucher', v_voucher.id);

      perform public.write_audit('system', v_staff.id, p_customer_id, 'VOUCHER_ISSUED', 'voucher', v_voucher.id,
        jsonb_build_object('voucher_code', v_voucher.voucher_code, 'reward_id', v_reward.id, 'transaction_id', v_txn.id,
                           'cycle_number', v_loyalty.current_cycle_number + 1));

      v_balance := 0;
    else
      perform public.write_audit('system', v_staff.id, p_customer_id, 'REWARD_NOT_CONFIGURED', 'loyalty_program_version', v_version.id,
        jsonb_build_object('customer_id', p_customer_id, 'stamps_required', v_required));
    end if;
  end if;

  perform public.write_audit('staff', v_staff.id, null, 'STAMP_ISSUED', 'transaction', v_txn.id,
    jsonb_build_object('customer_id', p_customer_id, 'branch_id', p_branch_id, 'receipt_reference', v_receipt,
                       'purchase_amount', p_purchase_amount, 'stamps_required', v_required, 'balance_after', v_balance));

  perform public.queue_notification(
    p_customer_id, 'STAMP_EARNED',
    'You earned a new stamp!',
    'Stamp ' || least(v_msg_balance, v_required) || ' of ' || v_required || ' collected at ' || v_branch.branch_name || '.',
    '/customer/dashboard', 'transaction', v_txn.id);

  return jsonb_build_object(
    'idempotent', false,
    'transaction', to_jsonb(v_txn),
    'customer', jsonb_build_object('id', v_customer.id, 'customer_code', v_customer.customer_code, 'full_name', v_customer.full_name),
    'branch', jsonb_build_object('id', v_branch.id, 'branch_name', v_branch.branch_name),
    'stamp', jsonb_build_object(
      'earned', 1,
      'balance', (select current_stamp_balance from public.customer_loyalty where id = v_loyalty.id),
      'stamps_required', v_required
    ),
    'voucher', case when v_voucher.id is null then null else to_jsonb(v_voucher) end
  );
end;
$$;

create or replace function public.reverse_transaction(
  p_transaction_id uuid,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_txn public.transactions;
  v_loyalty public.customer_loyalty;
  v_version public.loyalty_program_versions;
  v_voucher public.vouchers;
  v_threshold integer;
  v_new_balance integer;
  v_delta integer;
begin
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REVERSAL_REASON_REQUIRED';
  end if;

  select * into v_txn from public.transactions where id = p_transaction_id for update;
  if not found then
    raise exception 'TRANSACTION_NOT_FOUND';
  end if;

  v_staff := public.rpc_staff(v_txn.branch_id, array['manager', 'super_admin']);

  if v_txn.transaction_status <> 'COMPLETED' then
    raise exception 'TRANSACTION_ALREADY_REVERSED';
  end if;

  select * into v_loyalty from public.customer_loyalty cl
    where cl.id = (
      select sl.customer_loyalty_id from public.stamp_ledger sl
      where sl.transaction_id = v_txn.id and sl.entry_type = 'EARN'
      limit 1
    )
    for update;
  if v_loyalty.id is null then
    raise exception 'LEDGER_ENTRY_NOT_FOUND';
  end if;

  select * into v_version from public.loyalty_program_versions
    where id = (
      select sl.program_version_id from public.stamp_ledger sl
      where sl.transaction_id = v_txn.id and sl.entry_type = 'EARN'
      limit 1
    );
  v_threshold := coalesce(v_version.stamps_required, 0);

  select * into v_voucher from public.vouchers
    where issued_by_transaction_id = v_txn.id
    limit 1
    for update;

  if v_voucher.id is not null then
    if v_voucher.status = 'REDEEMED' then
      raise exception 'REWARD_ALREADY_REDEEMED';
    end if;
    if v_loyalty.current_stamp_balance > 0 then
      raise exception 'SUBSEQUENT_ACTIVITY_EXISTS';
    end if;

    if v_voucher.status = 'ISSUED' then
      update public.vouchers
        set status = 'REVOKED', revoked_at = now(),
            revoked_reason = 'Transaction ' || v_txn.transaction_reference || ' reversed: ' || trim(p_reason)
        where id = v_voucher.id;
    end if;

    v_new_balance := greatest(v_threshold - 1, 0);
    v_delta := v_new_balance - v_loyalty.current_stamp_balance;

    insert into public.stamp_ledger(customer_loyalty_id, transaction_id, program_version_id, entry_type, stamp_quantity, balance_after, description, created_by)
    values (v_loyalty.id, v_txn.id, v_version.id, 'REVERSAL', v_delta, v_new_balance,
            'Reversal of ' || v_txn.transaction_reference || ': ' || trim(p_reason), v_staff.id);

    update public.customer_loyalty
      set current_stamp_balance = v_new_balance,
          current_cycle_number = greatest(current_cycle_number - 1, 0),
          current_program_version_id = coalesce(v_version.id, current_program_version_id)
      where id = v_loyalty.id;

    perform public.queue_notification(
      v_txn.customer_id, 'TRANSACTION_REVERSED',
      'Your transaction was reversed',
      'Transaction ' || v_txn.transaction_reference || ' was reversed. The reward issued for it has been cancelled.',
      '/customer/activity', 'transaction', v_txn.id);
  else
    v_new_balance := greatest(v_loyalty.current_stamp_balance - 1, 0);
    v_delta := -1;

    insert into public.stamp_ledger(customer_loyalty_id, transaction_id, program_version_id, entry_type, stamp_quantity, balance_after, description, created_by)
    values (v_loyalty.id, v_txn.id, v_version.id, 'REVERSAL', v_delta, v_new_balance,
            'Reversal of ' || v_txn.transaction_reference || ': ' || trim(p_reason), v_staff.id);

    update public.customer_loyalty set current_stamp_balance = v_new_balance where id = v_loyalty.id;

    perform public.queue_notification(
      v_txn.customer_id, 'TRANSACTION_REVERSED',
      'Your transaction was reversed',
      'Transaction ' || v_txn.transaction_reference || ' was reversed. One stamp has been removed.',
      '/customer/activity', 'transaction', v_txn.id);
  end if;

  update public.transactions
    set transaction_status = 'REVERSED', reversed_at = now(), reversed_by = v_staff.id, reversal_reason = trim(p_reason)
    where id = v_txn.id
    returning * into v_txn;

  perform public.write_audit('staff', v_staff.id, v_txn.customer_id, 'TRANSACTION_REVERSED', 'transaction', v_txn.id,
    jsonb_build_object('reason', trim(p_reason), 'balance_after', v_new_balance));

  return jsonb_build_object(
    'transaction', to_jsonb(v_txn),
    'balance', v_new_balance,
    'voucher_revoked', v_voucher.id is not null
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Voucher validation and redemption (cross-branch)
-- ---------------------------------------------------------------------------

create or replace function public.validate_voucher(
  p_code text,
  p_branch_id uuid default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_code text := trim(coalesce(p_code, ''));
  v_voucher public.vouchers;
  v_reward public.rewards;
  v_customer public.customers;
  v_eligible boolean := true;
  v_status text;
begin
  v_staff := public.rpc_staff(p_branch_id, array['cashier', 'manager', 'super_admin']);
  if length(v_code) < 4 then
    raise exception 'VOUCHER_CODE_REQUIRED';
  end if;

  select * into v_voucher from public.vouchers
    where upper(voucher_code) = upper(v_code) or qr_token = v_code
    limit 1;
  if not found then
    raise exception 'VOUCHER_NOT_FOUND';
  end if;

  select * into v_reward from public.rewards where id = v_voucher.reward_id;
  select * into v_customer from public.customers where id = v_voucher.customer_id;

  v_status := case when v_voucher.status = 'ISSUED' and v_voucher.expires_at <= now() then 'EXPIRED' else v_voucher.status end;

  if p_branch_id is not null and exists (
    select 1 from public.loyalty_program_branches b where b.loyalty_program_id = v_voucher.loyalty_program_id
  ) and not exists (
    select 1 from public.loyalty_program_branches b
    where b.loyalty_program_id = v_voucher.loyalty_program_id and b.branch_id = p_branch_id
  ) then
    v_eligible := false;
  end if;

  return jsonb_build_object(
    'voucher', jsonb_build_object(
      'id', v_voucher.id,
      'voucher_code', v_voucher.voucher_code,
      'status', v_status,
      'issued_at', v_voucher.issued_at,
      'expires_at', v_voucher.expires_at,
      'redeemed_at', v_voucher.redeemed_at
    ),
    'reward', jsonb_build_object('reward_name', v_reward.reward_name, 'reward_description', v_reward.reward_description),
    'customer', jsonb_build_object('customer_code', v_customer.customer_code, 'full_name', v_customer.full_name),
    'branch_eligible', v_eligible,
    'redeemable', (v_status = 'ISSUED' and v_eligible)
  );
end;
$$;

create or replace function public.redeem_voucher(
  p_code text,
  p_branch_id uuid,
  p_idempotency_key text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_branch public.branches;
  v_code text := trim(coalesce(p_code, ''));
  v_voucher public.vouchers;
  v_reward public.rewards;
  v_customer public.customers;
  v_redemption public.redemptions;
  v_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
begin
  v_staff := public.rpc_staff(p_branch_id, array['cashier', 'manager', 'super_admin']);

  select * into v_branch from public.branches where id = p_branch_id;
  if not found or v_branch.status <> 'ACTIVE' then
    raise exception 'BRANCH_NOT_ACTIVE';
  end if;

  -- Idempotency: replaying the same key returns the original redemption.
  if v_idem is not null then
    select * into v_redemption from public.redemptions where idempotency_key = v_idem;
    if found then
      select * into v_voucher from public.vouchers where id = v_redemption.voucher_id;
      select * into v_reward from public.rewards where id = v_voucher.reward_id;
      return jsonb_build_object(
        'idempotent', true,
        'redemption', to_jsonb(v_redemption),
        'voucher', to_jsonb(v_voucher),
        'reward', jsonb_build_object('reward_name', v_reward.reward_name, 'reward_description', v_reward.reward_description),
        'branch', jsonb_build_object('id', v_branch.id, 'branch_name', v_branch.branch_name)
      );
    end if;
  end if;

  if length(v_code) < 4 then
    raise exception 'VOUCHER_CODE_REQUIRED';
  end if;

  select * into v_voucher from public.vouchers
    where upper(voucher_code) = upper(v_code) or qr_token = v_code
    limit 1
    for update;
  if not found then
    raise exception 'VOUCHER_NOT_FOUND';
  end if;

  if v_voucher.status = 'REDEEMED' then
    raise exception 'VOUCHER_ALREADY_REDEEMED';
  end if;
  if v_voucher.status = 'REVOKED' then
    raise exception 'VOUCHER_REVOKED';
  end if;
  if v_voucher.status = 'EXPIRED' or v_voucher.expires_at <= now() then
    if v_voucher.status = 'ISSUED' then
      update public.vouchers set status = 'EXPIRED' where id = v_voucher.id;
    end if;
    raise exception 'VOUCHER_EXPIRED';
  end if;

  if v_voucher.status <> 'ISSUED' then
    raise exception 'VOUCHER_NOT_REDEEMABLE';
  end if;

  if exists (select 1 from public.loyalty_program_branches b where b.loyalty_program_id = v_voucher.loyalty_program_id)
     and not exists (
       select 1 from public.loyalty_program_branches b
       where b.loyalty_program_id = v_voucher.loyalty_program_id and b.branch_id = p_branch_id
     ) then
    raise exception 'BRANCH_NOT_ELIGIBLE';
  end if;

  insert into public.redemptions(voucher_id, customer_id, branch_id, cashier_id, idempotency_key)
  values (v_voucher.id, v_voucher.customer_id, p_branch_id, v_staff.id, v_idem)
  returning * into v_redemption;

  update public.vouchers
    set status = 'REDEEMED', redeemed_at = now()
    where id = v_voucher.id
    returning * into v_voucher;

  select * into v_reward from public.rewards where id = v_voucher.reward_id;
  select * into v_customer from public.customers where id = v_voucher.customer_id;

  perform public.write_audit('staff', v_staff.id, v_voucher.customer_id, 'VOUCHER_REDEEMED', 'redemption', v_redemption.id,
    jsonb_build_object('voucher_code', v_voucher.voucher_code, 'branch_id', p_branch_id, 'reward_id', v_reward.id));

  perform public.queue_notification(
    v_voucher.customer_id, 'VOUCHER_REDEEMED',
    'Reward redeemed',
    'Your ' || v_reward.reward_name || ' was redeemed at ' || v_branch.branch_name || '.',
    '/customer/rewards', 'voucher', v_voucher.id);

  return jsonb_build_object(
    'idempotent', false,
    'redemption', to_jsonb(v_redemption),
    'voucher', to_jsonb(v_voucher),
    'reward', jsonb_build_object('reward_name', v_reward.reward_name, 'reward_description', v_reward.reward_description),
    'customer', jsonb_build_object('customer_code', v_customer.customer_code, 'full_name', v_customer.full_name),
    'branch', jsonb_build_object('id', v_branch.id, 'branch_name', v_branch.branch_name)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin RPCs (super_admin / manager)
-- ---------------------------------------------------------------------------

create or replace function public.admin_get_program()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_program public.loyalty_programs;
  v_version public.loyalty_program_versions;
  v_reward public.rewards;
begin
  v_staff := public.rpc_staff(null, array['super_admin', 'manager']);

  select * into v_program from public.loyalty_programs order by created_at desc limit 1;
  if not found then
    return jsonb_build_object('program', null);
  end if;

  select * into v_version from public.loyalty_program_versions
    where loyalty_program_id = v_program.id
    order by version_number desc limit 1;
  if found then
    select * into v_reward from public.rewards
      where loyalty_program_version_id = v_version.id and status = 'ACTIVE'
      order by created_at asc limit 1;
  end if;

  return jsonb_build_object(
    'program', to_jsonb(v_program),
    'version', case when v_version.id is null then null else to_jsonb(v_version) end,
    'reward', case when v_reward.id is null then null else to_jsonb(v_reward) end,
    'branch_ids', coalesce((
      select jsonb_agg(branch_id) from public.loyalty_program_branches where loyalty_program_id = v_program.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_save_program(
  p_id uuid default null,
  p_name text default null,
  p_description text default null,
  p_stamps_required integer default null,
  p_reward_name text default null,
  p_reward_description text default null,
  p_validity_days integer default 30,
  p_start_date date default null,
  p_end_date date default null,
  p_eligibility text default null,
  p_status text default 'ACTIVE',
  p_branch_ids uuid[] default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_program public.loyalty_programs;
  v_version public.loyalty_program_versions;
  v_reward public.rewards;
  v_next integer;
begin
  v_staff := public.rpc_staff(null, array['super_admin']);

  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'PROGRAM_NAME_REQUIRED';
  end if;
  if p_stamps_required is null or p_stamps_required < 1 or p_stamps_required > 100 then
    raise exception 'INVALID_STAMPS_REQUIRED';
  end if;
  if p_validity_days is null or p_validity_days < 1 or p_validity_days > 365 then
    raise exception 'INVALID_VALIDITY_DAYS';
  end if;
  if length(trim(coalesce(p_reward_name, ''))) < 2 then
    raise exception 'REWARD_NAME_REQUIRED';
  end if;
  if p_start_date is not null and p_end_date is not null and p_end_date < p_start_date then
    raise exception 'INVALID_DATE_RANGE';
  end if;
  if p_status is not null and p_status not in ('ACTIVE', 'INACTIVE') then
    raise exception 'INVALID_STATUS';
  end if;

  if p_id is null then
    insert into public.loyalty_programs(program_name, description, eligibility_rules, start_date, end_date, status)
    values (trim(p_name), nullif(trim(coalesce(p_description, '')), ''), nullif(trim(coalesce(p_eligibility, '')), ''),
            p_start_date, p_end_date, coalesce(p_status, 'ACTIVE'))
    returning * into v_program;

    insert into public.loyalty_program_versions(loyalty_program_id, version_number, stamps_required)
    values (v_program.id, 1, p_stamps_required)
    returning * into v_version;

    insert into public.rewards(loyalty_program_version_id, reward_name, reward_description, voucher_validity_days)
    values (v_version.id, trim(p_reward_name), nullif(trim(coalesce(p_reward_description, '')), ''), p_validity_days)
    returning * into v_reward;

    perform public.write_audit('staff', v_staff.id, null, 'PROGRAM_CREATED', 'loyalty_program', v_program.id,
      jsonb_build_object('program_name', v_program.program_name, 'stamps_required', p_stamps_required));
  else
    select * into v_program from public.loyalty_programs where id = p_id for update;
    if not found then
      raise exception 'PROGRAM_NOT_FOUND';
    end if;

    update public.loyalty_programs
      set program_name = trim(p_name),
          description = nullif(trim(coalesce(p_description, '')), ''),
          eligibility_rules = nullif(trim(coalesce(p_eligibility, '')), ''),
          start_date = p_start_date,
          end_date = p_end_date,
          status = coalesce(p_status, status)
      where id = p_id
      returning * into v_program;

    select * into v_version from public.loyalty_program_versions
      where loyalty_program_id = p_id
      order by version_number desc limit 1;

    if v_version.id is null or v_version.stamps_required <> p_stamps_required then
      if v_version.id is not null then
        update public.loyalty_program_versions
          set effective_until = now()
          where id = v_version.id and effective_until is null;
        update public.rewards set status = 'INACTIVE' where loyalty_program_version_id = v_version.id and status = 'ACTIVE';
      end if;

      select coalesce(max(version_number), 0) + 1 into v_next
        from public.loyalty_program_versions where loyalty_program_id = p_id;

      insert into public.loyalty_program_versions(loyalty_program_id, version_number, stamps_required)
      values (p_id, v_next, p_stamps_required)
      returning * into v_version;

      insert into public.rewards(loyalty_program_version_id, reward_name, reward_description, voucher_validity_days)
      values (v_version.id, trim(p_reward_name), nullif(trim(coalesce(p_reward_description, '')), ''), p_validity_days)
      returning * into v_reward;

      perform public.write_audit('staff', v_staff.id, null, 'PROGRAM_VERSION_CREATED', 'loyalty_program_version', v_version.id,
        jsonb_build_object('version_number', v_version.version_number, 'stamps_required', p_stamps_required));
    else
      update public.rewards
        set reward_name = trim(p_reward_name),
            reward_description = nullif(trim(coalesce(p_reward_description, '')), ''),
            voucher_validity_days = p_validity_days
        where id = (
          select id from public.rewards
          where loyalty_program_version_id = v_version.id and status = 'ACTIVE'
          order by created_at asc limit 1
        )
        returning * into v_reward;

      if v_reward.id is null then
        insert into public.rewards(loyalty_program_version_id, reward_name, reward_description, voucher_validity_days)
        values (v_version.id, trim(p_reward_name), nullif(trim(coalesce(p_reward_description, '')), ''), p_validity_days)
        returning * into v_reward;
      end if;
    end if;

    perform public.write_audit('staff', v_staff.id, null, 'PROGRAM_UPDATED', 'loyalty_program', v_program.id,
      jsonb_build_object('program_name', v_program.program_name, 'status', v_program.status, 'stamps_required', p_stamps_required));
  end if;

  if p_branch_ids is not null then
    delete from public.loyalty_program_branches where loyalty_program_id = v_program.id;
    insert into public.loyalty_program_branches(loyalty_program_id, branch_id)
    select v_program.id, b from unnest(p_branch_ids) as b
    on conflict do nothing;
    perform public.write_audit('staff', v_staff.id, null, 'PROGRAM_BRANCHES_UPDATED', 'loyalty_program', v_program.id,
      jsonb_build_object('branch_ids', p_branch_ids));
  end if;

  return public.admin_get_program();
end;
$$;

create or replace function public.admin_upsert_branch(
  p_id uuid default null,
  p_code text default null,
  p_name text default null,
  p_address text default null,
  p_contact text default null,
  p_status text default 'ACTIVE'
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_branch public.branches;
begin
  v_staff := public.rpc_staff(null, array['super_admin']);
  if length(trim(coalesce(p_code, ''))) < 2 then
    raise exception 'BRANCH_CODE_REQUIRED';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'BRANCH_NAME_REQUIRED';
  end if;
  if p_status is not null and p_status not in ('ACTIVE', 'INACTIVE') then
    raise exception 'INVALID_STATUS';
  end if;

  if p_id is null then
    begin
      insert into public.branches(branch_code, branch_name, address, contact_number, status)
      values (upper(trim(p_code)), trim(p_name), nullif(trim(coalesce(p_address, '')), ''),
              nullif(trim(coalesce(p_contact, '')), ''), coalesce(p_status, 'ACTIVE'))
      returning * into v_branch;
    exception when unique_violation then
      raise exception 'BRANCH_CODE_EXISTS';
    end;
    perform public.write_audit('staff', v_staff.id, null, 'BRANCH_CREATED', 'branch', v_branch.id, to_jsonb(v_branch));
  else
    update public.branches
      set branch_code = upper(trim(p_code)),
          branch_name = trim(p_name),
          address = nullif(trim(coalesce(p_address, '')), ''),
          contact_number = nullif(trim(coalesce(p_contact, '')), ''),
          status = coalesce(p_status, status)
      where id = p_id
      returning * into v_branch;
    if not found then
      raise exception 'BRANCH_NOT_FOUND';
    end if;
    perform public.write_audit('staff', v_staff.id, null, 'BRANCH_UPDATED', 'branch', v_branch.id, to_jsonb(v_branch));
  end if;

  return jsonb_build_object('branch', to_jsonb(v_branch));
end;
$$;

create or replace function public.admin_update_staff(
  p_user_id uuid,
  p_full_name text,
  p_role text,
  p_status text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_user public.users;
begin
  v_staff := public.rpc_staff(null, array['super_admin']);
  if length(trim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'FULL_NAME_REQUIRED';
  end if;
  if p_role not in ('super_admin', 'manager', 'cashier') then
    raise exception 'INVALID_ROLE';
  end if;
  if p_status not in ('ACTIVE', 'INACTIVE') then
    raise exception 'INVALID_STATUS';
  end if;
  if p_user_id = v_staff.id and (p_role <> 'super_admin' or p_status <> 'ACTIVE') then
    raise exception 'CANNOT_MODIFY_SELF';
  end if;

  update public.users
    set full_name = trim(p_full_name), role = p_role, status = p_status
    where id = p_user_id
    returning * into v_user;
  if not found then
    raise exception 'STAFF_NOT_FOUND';
  end if;

  perform public.write_audit('staff', v_staff.id, null, 'STAFF_UPDATED', 'user', v_user.id,
    jsonb_build_object('role', v_user.role, 'status', v_user.status));
  return jsonb_build_object('user', to_jsonb(v_user));
end;
$$;

create or replace function public.admin_set_staff_branches(
  p_user_id uuid,
  p_branch_ids uuid[]
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_user public.users;
begin
  v_staff := public.rpc_staff(null, array['super_admin']);
  select * into v_user from public.users where id = p_user_id;
  if not found then
    raise exception 'STAFF_NOT_FOUND';
  end if;

  delete from public.user_branches where user_id = p_user_id;
  insert into public.user_branches(user_id, branch_id)
  select p_user_id, b from unnest(coalesce(p_branch_ids, array[]::uuid[])) as b
  on conflict do nothing;

  perform public.write_audit('staff', v_staff.id, null, 'STAFF_BRANCHES_UPDATED', 'user', p_user_id,
    jsonb_build_object('branch_ids', p_branch_ids));

  return jsonb_build_object('user_id', p_user_id, 'branch_ids', coalesce(p_branch_ids, array[]::uuid[]));
end;
$$;

create or replace function public.admin_update_customer_status(
  p_customer_id uuid,
  p_status text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_customer public.customers;
  v_old_status text;
begin
  v_staff := public.rpc_staff(null, array['super_admin']);
  if p_status not in ('ACTIVE', 'SUSPENDED', 'DELETED') then
    raise exception 'INVALID_STATUS';
  end if;

  select * into v_customer from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  v_old_status := v_customer.status;

  if p_status = 'DELETED' then
    update public.customers
      set full_name = 'Deleted customer', email = null, phone = null,
          status = 'DELETED', deleted_at = now()
      where id = p_customer_id
      returning * into v_customer;
    update public.vouchers set status = 'REVOKED', revoked_at = now(), revoked_reason = 'Customer account deleted'
      where customer_id = p_customer_id and status = 'ISSUED';
    delete from public.push_subscriptions where customer_id = p_customer_id;
  else
    update public.customers
      set status = p_status, deleted_at = null
      where id = p_customer_id
      returning * into v_customer;
  end if;

  perform public.write_audit('staff', v_staff.id, p_customer_id, 'CUSTOMER_STATUS_UPDATED', 'customer', p_customer_id,
    jsonb_build_object('from', v_old_status, 'to', p_status));

  if p_status = 'SUSPENDED' then
    perform public.queue_notification(p_customer_id, 'ACCOUNT_UPDATE', 'Account suspended',
      'Please contact customer service regarding your loyalty account.', '/customer/profile', 'customer', p_customer_id);
  end if;

  return jsonb_build_object('customer', jsonb_build_object(
    'id', v_customer.id, 'customer_code', v_customer.customer_code, 'status', v_customer.status));
end;
$$;

create or replace function public.admin_adjust_stamps(
  p_customer_id uuid,
  p_delta integer,
  p_description text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_customer public.customers;
  v_loyalty public.customer_loyalty;
  v_new_balance integer;
begin
  v_staff := public.rpc_staff(null, array['super_admin', 'manager']);
  if p_delta is null or p_delta = 0 then
    raise exception 'INVALID_ADJUSTMENT';
  end if;
  if length(trim(coalesce(p_description, ''))) < 3 then
    raise exception 'ADJUSTMENT_DESCRIPTION_REQUIRED';
  end if;

  select * into v_customer from public.customers where id = p_customer_id;
  if not found then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  if v_customer.status <> 'ACTIVE' then
    raise exception 'CUSTOMER_NOT_ACTIVE';
  end if;

  v_loyalty := public.ensure_customer_loyalty(p_customer_id);
  select * into v_loyalty from public.customer_loyalty where id = v_loyalty.id for update;

  v_new_balance := v_loyalty.current_stamp_balance + p_delta;
  if v_new_balance < 0 then
    raise exception 'NEGATIVE_BALANCE';
  end if;

  insert into public.stamp_ledger(customer_loyalty_id, program_version_id, entry_type, stamp_quantity, balance_after, description, created_by)
  values (v_loyalty.id, v_loyalty.current_program_version_id, 'ADJUSTMENT', p_delta, v_new_balance, trim(p_description), v_staff.id);

  update public.customer_loyalty set current_stamp_balance = v_new_balance where id = v_loyalty.id;

  perform public.write_audit('staff', v_staff.id, p_customer_id, 'STAMPS_ADJUSTED', 'customer_loyalty', v_loyalty.id,
    jsonb_build_object('delta', p_delta, 'balance_after', v_new_balance, 'description', trim(p_description)));

  perform public.queue_notification(p_customer_id, 'STAMPS_ADJUSTED', 'Your stamps were updated',
    'An adjustment was applied to your loyalty card. You now have ' || v_new_balance || ' stamps.',
    '/customer/dashboard', 'customer_loyalty', v_loyalty.id);

  return jsonb_build_object('stamp_balance', v_new_balance, 'delta', p_delta);
end;
$$;

create or replace function public.admin_issue_voucher(
  p_customer_id uuid,
  p_reward_id uuid,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_customer public.customers;
  v_reward public.rewards;
  v_version public.loyalty_program_versions;
  v_loyalty public.customer_loyalty;
  v_voucher public.vouchers;
begin
  v_staff := public.rpc_staff(null, array['super_admin', 'manager']);

  select * into v_customer from public.customers where id = p_customer_id;
  if not found then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  if v_customer.status <> 'ACTIVE' then
    raise exception 'CUSTOMER_NOT_ACTIVE';
  end if;

  select * into v_reward from public.rewards where id = p_reward_id and status = 'ACTIVE';
  if not found then
    raise exception 'REWARD_NOT_FOUND';
  end if;
  select * into v_version from public.loyalty_program_versions where id = v_reward.loyalty_program_version_id;

  v_loyalty := public.ensure_customer_loyalty(p_customer_id);

  insert into public.vouchers(customer_id, reward_id, loyalty_program_id, cycle_number, expires_at, issued_reason)
  values (p_customer_id, p_reward_id, v_version.loyalty_program_id, coalesce(v_loyalty.current_cycle_number, 0) + 1,
          now() + make_interval(days => v_reward.voucher_validity_days),
          coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Manual issue by staff'))
  returning * into v_voucher;

  perform public.write_audit('staff', v_staff.id, p_customer_id, 'VOUCHER_ISSUED', 'voucher', v_voucher.id,
    jsonb_build_object('voucher_code', v_voucher.voucher_code, 'reward_id', v_reward.id, 'manual', true,
                       'reason', v_voucher.issued_reason));

  perform public.queue_notification(p_customer_id, 'REWARD_ISSUED', 'You received a reward!',
    'A ' || v_reward.reward_name || ' voucher has been added to your account.',
    '/customer/rewards', 'voucher', v_voucher.id);

  return jsonb_build_object('voucher', to_jsonb(v_voucher));
end;
$$;

create or replace function public.admin_revoke_voucher(
  p_voucher_id uuid,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_voucher public.vouchers;
begin
  v_staff := public.rpc_staff(null, array['super_admin', 'manager']);
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REVOKE_REASON_REQUIRED';
  end if;

  select * into v_voucher from public.vouchers where id = p_voucher_id for update;
  if not found then
    raise exception 'VOUCHER_NOT_FOUND';
  end if;
  if v_voucher.status <> 'ISSUED' then
    raise exception 'VOUCHER_NOT_ACTIVE';
  end if;

  update public.vouchers
    set status = 'REVOKED', revoked_at = now(), revoked_reason = trim(p_reason)
    where id = p_voucher_id
    returning * into v_voucher;

  perform public.write_audit('staff', v_staff.id, v_voucher.customer_id, 'VOUCHER_REVOKED', 'voucher', v_voucher.id,
    jsonb_build_object('reason', trim(p_reason)));

  perform public.queue_notification(v_voucher.customer_id, 'VOUCHER_REVOKED', 'A reward was cancelled',
    'Your reward voucher ' || v_voucher.voucher_code || ' was cancelled.',
    '/customer/rewards', 'voucher', v_voucher.id);

  return jsonb_build_object('voucher', to_jsonb(v_voucher));
end;
$$;

create or replace function public.admin_get_dashboard(
  p_branch_id uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff public.users;
  v_from timestamptz := coalesce(p_from, date_trunc('day', now()));
  v_to timestamptz := coalesce(p_to, now());
  v_branches uuid[];
  v_result jsonb;
begin
  v_staff := public.rpc_staff(p_branch_id, array['super_admin', 'manager']);

  if p_branch_id is not null then
    v_branches := array[p_branch_id];
  elsif v_staff.role = 'super_admin' then
    v_branches := null; -- all branches
  else
    select coalesce(array_agg(branch_id), array[]::uuid[]) into v_branches
      from public.user_branches where user_id = v_staff.id;
  end if;

  select jsonb_build_object(
    'range', jsonb_build_object('from', v_from, 'to', v_to),
    'totals', jsonb_build_object(
      'transactions', (select count(*) from public.transactions t
                       where t.created_at between v_from and v_to
                         and t.transaction_status = 'COMPLETED'
                         and (v_branches is null or t.branch_id = any(v_branches))),
      'revenue', coalesce((select sum(t.purchase_amount) from public.transactions t
                           where t.created_at between v_from and v_to
                             and t.transaction_status = 'COMPLETED'
                             and (v_branches is null or t.branch_id = any(v_branches))), 0),
      'redemptions', (select count(*) from public.redemptions rd
                      where rd.redeemed_at between v_from and v_to
                        and (v_branches is null or rd.branch_id = any(v_branches))),
      'vouchers_issued', (select count(*) from public.vouchers v
                          where v.issued_at between v_from and v_to),
      'active_customers', (select count(*) from public.customers where status = 'ACTIVE'),
      'active_vouchers', (select count(*) from public.vouchers where status = 'ISSUED' and expires_at > now())
    ),
    'by_branch', coalesce((
      select jsonb_agg(jsonb_build_object(
        'branch_id', b.id,
        'branch_name', b.branch_name,
        'branch_code', b.branch_code,
        'stamps', (select count(*) from public.transactions t
                   where t.branch_id = b.id and t.created_at between v_from and v_to
                     and t.transaction_status = 'COMPLETED'),
        'revenue', coalesce((select sum(t.purchase_amount) from public.transactions t
                             where t.branch_id = b.id and t.created_at between v_from and v_to
                               and t.transaction_status = 'COMPLETED'), 0),
        'redemptions', (select count(*) from public.redemptions rd
                        where rd.branch_id = b.id and rd.redeemed_at between v_from and v_to)
      ) order by b.branch_name)
      from public.branches b
      where v_branches is null or b.id = any(v_branches)
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d::date,
        'stamps', (select count(*) from public.transactions t
                   where t.created_at >= d and t.created_at < d + interval '1 day'
                     and t.transaction_status = 'COMPLETED'
                     and (v_branches is null or t.branch_id = any(v_branches))),
        'redemptions', (select count(*) from public.redemptions rd
                        where rd.redeemed_at >= d and rd.redeemed_at < d + interval '1 day'
                          and (v_branches is null or rd.branch_id = any(v_branches)))
      ) order by d)
      from generate_series(date_trunc('day', v_from), date_trunc('day', v_to), interval '1 day') as g(d)
    ), '[]'::jsonb),
    'recent_transactions', coalesce((
      select jsonb_agg(x order by x ->> 'created_at' desc)
      from (
        select jsonb_build_object(
          'id', t.id,
          'transaction_reference', t.transaction_reference,
          'receipt_reference', t.receipt_reference,
          'customer_name', c.full_name,
          'customer_code', c.customer_code,
          'branch_name', b.branch_name,
          'cashier_name', u.full_name,
          'purchase_amount', t.purchase_amount,
          'transaction_status', t.transaction_status,
          'created_at', t.created_at
        ) as x
        from public.transactions t
        join public.customers c on c.id = t.customer_id
        join public.branches b on b.id = t.branch_id
        left join public.users u on u.id = t.cashier_id
        where (v_branches is null or t.branch_id = any(v_branches))
        order by t.created_at desc
        limit 10
      ) s
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Scheduled maintenance (invoked by the notification-dispatch Edge Function
-- with the service_role key, or by Supabase Cron).
-- ---------------------------------------------------------------------------

create or replace function public.expire_vouchers()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  with expired as (
    update public.vouchers
      set status = 'EXPIRED'
      where status = 'ISSUED' and expires_at <= now()
      returning id, customer_id, voucher_code
  ),
  notif as (
    insert into public.notification_events(customer_id, event_type, title, body, url, related_entity_type, related_entity_id)
    select customer_id, 'VOUCHER_EXPIRED', 'Your reward has expired',
           'Voucher ' || voucher_code || ' has expired. Keep collecting stamps for your next reward.',
           '/customer/rewards', 'voucher', id
    from expired
    returning 1
  ),
  aud as (
    insert into public.audit_logs(actor_type, action, entity_type, entity_id, details)
    select 'system', 'VOUCHER_EXPIRED', 'voucher', id, jsonb_build_object('voucher_code', voucher_code)
    from expired
    returning 1
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$$;

create or replace function public.enqueue_voucher_expiry_reminders(p_days integer default 3)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  insert into public.notification_events(customer_id, event_type, title, body, url, related_entity_type, related_entity_id)
  select v.customer_id, 'VOUCHER_EXPIRING', 'Your reward is expiring soon',
         'Your reward voucher ' || v.voucher_code || ' expires on ' || to_char(v.expires_at, 'Mon DD, YYYY') || '.',
         '/customer/rewards', 'voucher', v.id
  from public.vouchers v
  where v.status = 'ISSUED'
    and v.expires_at > now()
    and v.expires_at <= now() + make_interval(days => greatest(coalesce(p_days, 3), 1))
    and not exists (
      select 1 from public.notification_events ne
      where ne.related_entity_id = v.id and ne.event_type = 'VOUCHER_EXPIRING'
    );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: browser roles may only execute the RPCs above; table access is
-- strictly governed by RLS in 0003_rls.sql.
-- ---------------------------------------------------------------------------

revoke all on function public.write_audit(text, uuid, uuid, text, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.queue_notification(uuid, text, text, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.rpc_staff(uuid, text[]) from public, anon;
revoke all on function public.ensure_customer_loyalty(uuid) from public, anon;

grant execute on function public.rpc_staff(uuid, text[]) to authenticated;
grant execute on function public.has_branch_access(uuid) to authenticated;
grant execute on function public.has_program_access(uuid) to authenticated;
grant execute on function public.current_customer_id() to authenticated;

grant execute on function public.register_customer(text, text, text) to authenticated;
grant execute on function public.get_my_dashboard() to authenticated;
grant execute on function public.update_my_profile(text, text) to authenticated;
grant execute on function public.regenerate_my_qr_token() to authenticated;
grant execute on function public.update_notification_preferences(boolean, boolean) to authenticated;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.remove_push_subscription(text) to authenticated;
grant execute on function public.delete_my_account() to authenticated;

grant execute on function public.staff_lookup_customer(text, uuid, integer) to authenticated;
grant execute on function public.issue_stamp(uuid, uuid, text, numeric, text, text) to authenticated;
grant execute on function public.reverse_transaction(uuid, text) to authenticated;
grant execute on function public.validate_voucher(text, uuid) to authenticated;
grant execute on function public.redeem_voucher(text, uuid, text) to authenticated;

grant execute on function public.admin_get_program() to authenticated;
grant execute on function public.admin_save_program(uuid, text, text, integer, text, text, integer, date, date, text, text, uuid[]) to authenticated;
grant execute on function public.admin_upsert_branch(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.admin_update_staff(uuid, text, text, text) to authenticated;
grant execute on function public.admin_set_staff_branches(uuid, uuid[]) to authenticated;
grant execute on function public.admin_update_customer_status(uuid, text) to authenticated;
grant execute on function public.admin_adjust_stamps(uuid, integer, text) to authenticated;
grant execute on function public.admin_issue_voucher(uuid, uuid, text) to authenticated;
grant execute on function public.admin_revoke_voucher(uuid, text) to authenticated;
grant execute on function public.admin_get_dashboard(uuid, timestamptz, timestamptz) to authenticated;

revoke all on function public.expire_vouchers() from public, anon, authenticated;
revoke all on function public.enqueue_voucher_expiry_reminders(integer) from public, anon, authenticated;
grant execute on function public.expire_vouchers() to service_role;
grant execute on function public.enqueue_voucher_expiry_reminders(integer) to service_role;
