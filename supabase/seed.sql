-- ===========================================================================
-- Seed data - reference configuration only (no credentials, no customer data)
-- ---------------------------------------------------------------------------
-- Safe to run repeatedly (every insert is keyed on a fixed UUID / unique code).
-- Staff accounts are NOT seeded here: the first staff member signs in through
-- the Administration portal and claims super_admin via the "Set up owner
-- account" screen (public.claim_super_admin), then creates other staff from
-- Administration -> Staff (Edge Function admin-create-staff).
-- ===========================================================================

do $$
declare
  v_program uuid;
  v_version uuid;
begin
  insert into public.branches (id, branch_code, branch_name, address, contact_number, status)
  values
    ('11111111-1111-4111-8111-111111111111', 'BR-001', 'Downtown Branch',
     '12 Market Street', '+63 2 5555 0101', 'ACTIVE'),
    ('22222222-2222-4222-8222-222222222222', 'BR-002', 'Riverside Branch',
     '88 Riverside Avenue', '+63 2 5555 0202', 'ACTIVE')
  on conflict (id) do update
    set branch_name = excluded.branch_name,
        address = excluded.address,
        contact_number = excluded.contact_number;

  insert into public.loyalty_programs (id, program_name, description, eligibility_rules, status)
  values ('33333333-3333-4333-8333-333333333333',
          'Coffee Rewards',
          'Collect one stamp for every qualifying purchase. A full card earns a free drink.',
          'One stamp per qualifying transaction regardless of item quantity. Purchases must be logged by a cashier at a participating branch.',
          'ACTIVE')
  on conflict (id) do update
    set program_name = excluded.program_name,
        description = excluded.description,
        eligibility_rules = excluded.eligibility_rules;

  select id into v_program from public.loyalty_programs
    where id = '33333333-3333-4333-8333-333333333333';

  insert into public.loyalty_program_versions (id, loyalty_program_id, version_number, stamps_required, effective_from)
  values ('44444444-4444-4444-8444-444444444444', v_program, 1, 8, now() - interval '1 day')
  on conflict (id) do nothing;

  select id into v_version from public.loyalty_program_versions
    where id = '44444444-4444-4444-8444-444444444444';

  insert into public.rewards (id, loyalty_program_version_id, reward_name, reward_description, voucher_validity_days, status)
  values ('55555555-5555-4555-8555-555555555555', v_version, 'Free Coffee',
          'Redeem for any regular-sized handcrafted drink at any branch.', 30, 'ACTIVE')
  on conflict (id) do update
    set reward_name = excluded.reward_name,
        reward_description = excluded.reward_description,
        voucher_validity_days = excluded.voucher_validity_days;

  -- Both branches participate in the programme.
  insert into public.loyalty_program_branches (loyalty_program_id, branch_id)
  values (v_program, '11111111-1111-4111-8111-111111111111'),
         (v_program, '22222222-2222-4222-8222-222222222222')
  on conflict do nothing;
end
$$;
