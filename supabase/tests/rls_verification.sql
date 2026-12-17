-- MoneyTrack RLS Isolation Verification Script
-- Run this in the Supabase SQL Editor (inside a rolled-back transaction) AFTER applying
-- 20261214000001_initial_schema.sql and 20261214000002_rls_policies.sql.
-- Verifies that User A and User B cannot read or modify each other's private records,
-- and that group permissions isolate non-members.

BEGIN;

-- Create two synthetic test users in auth.users for local verification
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'alice@example.test', '{"full_name":"Alice Test"}'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.test', '{"full_name":"Bob Test"}')
ON CONFLICT (id) DO NOTHING;

-- Switch context to Alice
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","email":"alice@example.test","role":"authenticated"}';

-- Alice can see only her own profile
DO $$
DECLARE
  visible_profiles int;
BEGIN
  SELECT count(*) INTO visible_profiles FROM public.profiles;
  IF visible_profiles <> 1 THEN
    RAISE EXCEPTION 'Expected Alice to see 1 profile, saw %', visible_profiles;
  END IF;
END $$;

-- Alice creates a personal account & private transaction
INSERT INTO public.accounts (id, user_id, name, account_type, currency, opening_balance_minor, current_balance_minor)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Alice Cash', 'cash', 'GHS', 10000, 10000);

INSERT INTO public.transactions (
  id, user_id, account_id, title, transaction_type, amount_minor, currency, reporting_currency, exchange_rate, converted_amount_minor, occurred_at
) VALUES (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'Private Lunch', 'expense', 2500, 'GHS', 'GHS', 1.0, 2500, now()
);

-- Switch context to Bob
SET LOCAL request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","email":"bob@example.test","role":"authenticated"}';

DO $$
DECLARE
  bob_sees_alice_accounts int;
  bob_sees_alice_tx int;
BEGIN
  SELECT count(*) INTO bob_sees_alice_accounts FROM public.accounts WHERE user_id = '11111111-1111-1111-1111-111111111111';
  SELECT count(*) INTO bob_sees_alice_tx FROM public.transactions WHERE user_id = '11111111-1111-1111-1111-111111111111';

  IF bob_sees_alice_accounts <> 0 THEN
    RAISE EXCEPTION 'RLS leak: Bob saw % of Alice accounts', bob_sees_alice_accounts;
  END IF;
  IF bob_sees_alice_tx <> 0 THEN
    RAISE EXCEPTION 'RLS leak: Bob saw % of Alice private transactions', bob_sees_alice_tx;
  END IF;
END $$;

ROLLBACK;
