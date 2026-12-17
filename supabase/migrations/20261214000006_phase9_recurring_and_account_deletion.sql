-- Phase 9: Idempotent Recurring Transactions & Secure Account Deletion RPC

-- ---------------------------------------------------------------------------
-- 1. Idempotency columns & unique occurrence constraint on transactions
-- Prevents duplicate generated transactions across restarts and multi-device syncs.
-- ---------------------------------------------------------------------------
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS recurring_rule_id uuid
    REFERENCES public.recurring_transactions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recurring_occurrence_date date;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_unique_recurring_occurrence
  ON public.transactions(user_id, recurring_rule_id, recurring_occurrence_date)
  WHERE recurring_rule_id IS NOT NULL AND recurring_occurrence_date IS NOT NULL AND deleted_at IS NULL;

-- Ensure recurring_transactions supports optional notes & classification
ALTER TABLE public.recurring_transactions
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS classification text NOT NULL DEFAULT 'standard'
    CHECK (classification IN ('standard', 'loan_repayment', 'savings_transfer'));

-- ---------------------------------------------------------------------------
-- 2. Secure Self-Service Account Deletion RPC
-- Deletes child records in dependency order to respect ON DELETE RESTRICT constraints,
-- then removes the auth.users row so the user can never access deleted data again.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  DELETE FROM public.savings_contributions WHERE user_id = v_caller;
  DELETE FROM public.savings_goals WHERE user_id = v_caller;
  DELETE FROM public.budgets WHERE user_id = v_caller;
  DELETE FROM public.transactions WHERE user_id = v_caller;
  DELETE FROM public.recurring_transactions WHERE user_id = v_caller;
  DELETE FROM public.categories WHERE user_id = v_caller;
  DELETE FROM public.accounts WHERE user_id = v_caller;
  DELETE FROM public.invitations WHERE invited_by = v_caller;
  DELETE FROM public.group_members WHERE user_id = v_caller;
  DELETE FROM public.groups WHERE owner_id = v_caller;
  DELETE FROM public.sync_metadata WHERE user_id = v_caller;
  DELETE FROM public.profiles WHERE id = v_caller;

  DELETE FROM auth.users WHERE id = v_caller;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
