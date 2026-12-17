-- Phase 4: Cross-Currency Transfer Support & Exact Balance Trigger Update

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS destination_amount_minor bigint
    CHECK (destination_amount_minor IS NULL OR destination_amount_minor > 0),
  ADD COLUMN IF NOT EXISTS destination_currency char(3),
  ADD COLUMN IF NOT EXISTS transfer_exchange_rate numeric(18, 8)
    CHECK (transfer_exchange_rate IS NULL OR transfer_exchange_rate > 0);

-- Update balance recomputation so incoming cross-currency transfers credit destination_amount_minor
CREATE OR REPLACE FUNCTION public.recalculate_account_balance(target_account_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_opening bigint;
  v_net_delta bigint;
BEGIN
  IF target_account_id IS NULL THEN
    RETURN;
  END IF;

  SELECT opening_balance_minor
  INTO v_opening
  FROM public.accounts
  WHERE id = target_account_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COALESCE(
    SUM(
      CASE
        WHEN deleted_at IS NOT NULL THEN 0
        WHEN account_id = target_account_id AND transaction_type = 'income' THEN amount_minor
        WHEN account_id = target_account_id AND transaction_type = 'expense' THEN -amount_minor
        WHEN account_id = target_account_id AND transaction_type = 'transfer' THEN -amount_minor
        WHEN transfer_account_id = target_account_id AND transaction_type = 'transfer'
          THEN COALESCE(destination_amount_minor, amount_minor)
        ELSE 0
      END
    ),
    0
  )
  INTO v_net_delta
  FROM public.transactions
  WHERE account_id = target_account_id OR transfer_account_id = target_account_id;

  UPDATE public.accounts
  SET current_balance_minor = v_opening + v_net_delta
  WHERE id = target_account_id;
END;
$$;
