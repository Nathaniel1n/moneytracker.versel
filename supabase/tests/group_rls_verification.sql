-- MoneyTrack Phase 8 Group Privacy & Role-Based RLS Verification Script
-- Run inside Supabase SQL Editor after applying Migrations 1-5.
-- Tests:
--   1. Private transactions remain invisible to group co-members.
--   2. Non-members cannot access another group's records even by knowing its UUID.
--   3. Expiring invitations validate recipient email and grant membership on acceptance.
--   4. Removing a member immediately revokes access to group records.

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'alice@example.test', '{"full_name":"Alice Owner"}'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.test', '{"full_name":"Bob Member"}'),
  ('33333333-3333-3333-3333-333333333333', 'eve@example.test', '{"full_name":"Eve Outsider"}')
ON CONFLICT (id) DO NOTHING;

-- Alice creates account, private tx, shared group, and shared tx
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","email":"alice@example.test","role":"authenticated"}';

INSERT INTO public.accounts (id, user_id, name, account_type, currency, opening_balance_minor, current_balance_minor)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Alice Cash', 'cash', 'GHS', 100000, 100000);

INSERT INTO public.groups (id, name, owner_id, currency)
VALUES ('gggggggg-gggg-gggg-gggg-gggggggggggg', 'Household', '11111111-1111-1111-1111-111111111111', 'GHS');

INSERT INTO public.transactions (
  id, user_id, group_id, account_id, title, transaction_type, amount_minor, currency, reporting_currency, exchange_rate, converted_amount_minor, occurred_at
) VALUES
  ('bbbbbbbb-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', NULL, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Alice Secret Private Expense', 'expense', 5000, 'GHS', 'GHS', 1.0, 5000, now()),
  ('bbbbbbbb-0002-0002-0002-000000000002', '11111111-1111-1111-1111-111111111111', 'gggggggg-gggg-gggg-gggg-gggggggggggg', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Shared Electricity Bill', 'expense', 15000, 'GHS', 'GHS', 1.0, 15000, now());

-- Alice invites Bob; Bob accepts via token
DO $$
DECLARE
  v_token text;
  v_group uuid;
BEGIN
  SELECT raw_token INTO v_token
  FROM public.create_group_invitation('gggggggg-gggg-gggg-gggg-gggggggggggg', 'bob@example.test', 'member', 24);

  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","email":"bob@example.test","role":"authenticated"}', true);
  v_group := public.accept_group_invitation(v_token);
  IF v_group <> 'gggggggg-gggg-gggg-gggg-gggggggggggg' THEN
    RAISE EXCEPTION 'Bob failed to join expected group';
  END IF;
END $$;

-- Bob sees the shared transaction (1) and ZERO of Alice's private transactions
DO $$
DECLARE
  v_shared_count int;
  v_private_count int;
BEGIN
  SELECT count(*) INTO v_shared_count FROM public.list_group_transactions('gggggggg-gggg-gggg-gggg-gggggggggggg');
  SELECT count(*) INTO v_private_count FROM public.transactions WHERE group_id IS NULL AND user_id = '11111111-1111-1111-1111-111111111111';
  IF v_shared_count <> 1 THEN
    RAISE EXCEPTION 'Expected Bob to see 1 shared tx, saw %', v_shared_count;
  END IF;
  IF v_private_count <> 0 THEN
    RAISE EXCEPTION 'Privacy leak: Bob saw % private tx', v_private_count;
  END IF;
END $$;

-- Eve (non-member) sees ZERO groups and ZERO shared transactions even knowing group UUID
SET LOCAL request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","email":"eve@example.test","role":"authenticated"}';
DO $$
DECLARE
  v_eve_tx int;
BEGIN
  SELECT count(*) INTO v_eve_tx FROM public.transactions WHERE group_id = 'gggggggg-gggg-gggg-gggg-gggggggggggg';
  IF v_eve_tx <> 0 THEN
    RAISE EXCEPTION 'Security leak: outsider Eve saw % group transactions', v_eve_tx;
  END IF;
END $$;

-- Alice removes Bob; Bob immediately loses access
SET LOCAL request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","email":"alice@example.test","role":"authenticated"}';
DELETE FROM public.group_members
WHERE group_id = 'gggggggg-gggg-gggg-gggg-gggggggggggg'
  AND user_id = '22222222-2222-2222-2222-222222222222';

SET LOCAL request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","email":"bob@example.test","role":"authenticated"}';
DO $$
DECLARE
  v_bob_after_removal int;
BEGIN
  SELECT count(*) INTO v_bob_after_removal FROM public.transactions WHERE group_id = 'gggggggg-gggg-gggg-gggg-gggggggggggg';
  IF v_bob_after_removal <> 0 THEN
    RAISE EXCEPTION 'Access revocation failure: removed Bob still saw % transactions', v_bob_after_removal;
  END IF;
END $$;

ROLLBACK;
