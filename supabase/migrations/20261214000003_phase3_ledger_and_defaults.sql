-- Phase 3: Ledger Balance Integrity Triggers, Default Categories & Safe Category Reassignment

-- ---------------------------------------------------------------------------
-- 1. Account Balance Recomputation Trigger
-- Guarantees accounts.current_balance_minor never drifts from active transactions.
-- ---------------------------------------------------------------------------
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
        WHEN transfer_account_id = target_account_id AND transaction_type = 'transfer' THEN amount_minor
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

CREATE OR REPLACE FUNCTION public.handle_transaction_balance_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recalculate_account_balance(OLD.account_id);
    PERFORM public.recalculate_account_balance(OLD.transfer_account_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.account_id IS DISTINCT FROM NEW.account_id THEN
      PERFORM public.recalculate_account_balance(OLD.account_id);
    END IF;
    IF OLD.transfer_account_id IS DISTINCT FROM NEW.transfer_account_id THEN
      PERFORM public.recalculate_account_balance(OLD.transfer_account_id);
    END IF;
  END IF;

  PERFORM public.recalculate_account_balance(NEW.account_id);
  PERFORM public.recalculate_account_balance(NEW.transfer_account_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_sync_account_balances ON public.transactions;
CREATE TRIGGER trg_transactions_sync_account_balances
  AFTER INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.handle_transaction_balance_sync();

CREATE OR REPLACE FUNCTION public.handle_account_opening_balance_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.opening_balance_minor IS DISTINCT FROM NEW.opening_balance_minor THEN
    NEW.current_balance_minor := NEW.current_balance_minor + (NEW.opening_balance_minor - OLD.opening_balance_minor);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_accounts_opening_balance_change ON public.accounts;
CREATE TRIGGER trg_accounts_opening_balance_change
  BEFORE UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.handle_account_opening_balance_change();

-- ---------------------------------------------------------------------------
-- 2. Default Categories Seeding
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seed_default_categories_for_user(target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.categories (user_id, name, category_type, icon, color, is_default)
  VALUES
    -- Default Income Categories
    (target_user_id, 'Salary', 'income', 'briefcase-outline', '#15803D', true),
    (target_user_id, 'Business', 'income', 'storefront-outline', '#0F766E', true),
    (target_user_id, 'Freelance', 'income', 'laptop-outline', '#0369A1', true),
    (target_user_id, 'Investments', 'income', 'trending-up-outline', '#047857', true),
    (target_user_id, 'Gifts', 'income', 'gift-outline', '#7C3AED', true),
    (target_user_id, 'Other income', 'income', 'cash-outline', '#475569', true),
    -- Default Expense Categories
    (target_user_id, 'Food', 'expense', 'restaurant-outline', '#EA580C', true),
    (target_user_id, 'Transport', 'expense', 'car-outline', '#0284C7', true),
    (target_user_id, 'Housing', 'expense', 'home-outline', '#4F46E5', true),
    (target_user_id, 'Utilities', 'expense', 'flash-outline', '#CA8A04', true),
    (target_user_id, 'Health', 'expense', 'medkit-outline', '#DC2626', true),
    (target_user_id, 'Education', 'expense', 'school-outline', '#2563EB', true),
    (target_user_id, 'Shopping', 'expense', 'bag-handle-outline', '#DB2777', true),
    (target_user_id, 'Entertainment', 'expense', 'film-outline', '#9333EA', true),
    (target_user_id, 'Subscriptions', 'expense', 'repeat-outline', '#0D9488', true),
    (target_user_id, 'Family', 'expense', 'people-outline', '#059669', true),
    (target_user_id, 'Travel', 'expense', 'airplane-outline', '#0369A1', true),
    (target_user_id, 'Other expenses', 'expense', 'ellipsis-horizontal-circle-outline', '#64748B', true)
  ON CONFLICT (user_id, category_type, name) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.seed_default_categories_for_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.seed_default_categories_for_user(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, preferred_currency, theme_preference)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'preferred_currency', ''), 'GHS'),
    'system'
  )
  ON CONFLICT (id) DO NOTHING;

  PERFORM public.seed_default_categories_for_user(NEW.id);
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Safe Category Reassignment + Deletion RPC
-- Prevents orphaned transactions when deleting a category that has records.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reassign_and_delete_category(
  target_category_id uuid,
  replacement_category_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_target_type text;
  v_replacement_type text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF target_category_id = replacement_category_id THEN
    RAISE EXCEPTION 'Replacement category must be different from the deleted category';
  END IF;

  SELECT category_type INTO v_target_type
  FROM public.categories
  WHERE id = target_category_id AND user_id = v_caller;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target category not found or access denied';
  END IF;

  SELECT category_type INTO v_replacement_type
  FROM public.categories
  WHERE id = replacement_category_id AND user_id = v_caller;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Replacement category not found or access denied';
  END IF;

  IF v_target_type <> v_replacement_type THEN
    RAISE EXCEPTION 'Replacement category must have the same type (%).', v_target_type;
  END IF;

  UPDATE public.transactions
  SET category_id = replacement_category_id
  WHERE user_id = v_caller AND category_id = target_category_id;

  UPDATE public.budgets
  SET category_id = replacement_category_id
  WHERE user_id = v_caller AND category_id = target_category_id;

  UPDATE public.recurring_transactions
  SET category_id = replacement_category_id
  WHERE user_id = v_caller AND category_id = target_category_id;

  DELETE FROM public.categories
  WHERE id = target_category_id AND user_id = v_caller;
END;
$$;

REVOKE ALL ON FUNCTION public.reassign_and_delete_category(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reassign_and_delete_category(uuid, uuid) TO authenticated;
