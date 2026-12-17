-- MoneyTrack Row Level Security (RLS) Policies
-- Enforces strict user ownership and non-recursive role-based group isolation.

-- ---------------------------------------------------------------------------
-- Non-recursive SECURITY DEFINER helpers for group membership & roles
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_group_member(target_group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members gm
    WHERE gm.group_id = target_group_id
      AND gm.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.has_group_role(target_group_id uuid, allowed_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members gm
    WHERE gm.group_id = target_group_id
      AND gm.user_id = auth.uid()
      AND gm.role = ANY(allowed_roles)
  );
$$;

REVOKE ALL ON FUNCTION public.is_group_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_group_member(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.has_group_role(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_group_role(uuid, text[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS on every financial and user table
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_metadata ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Profiles: users can only read & update their own profile
-- ---------------------------------------------------------------------------
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid());

CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid());

CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- ---------------------------------------------------------------------------
-- Groups & Membership
-- ---------------------------------------------------------------------------
CREATE POLICY "groups_select_member"
  ON public.groups FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid() OR public.is_group_member(id));

CREATE POLICY "groups_insert_owner"
  ON public.groups FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "groups_update_owner"
  ON public.groups FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "groups_delete_owner"
  ON public.groups FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

CREATE POLICY "group_members_select_member"
  ON public.group_members FOR SELECT
  TO authenticated
  USING (public.is_group_member(group_id));

CREATE POLICY "group_members_insert_admin"
  ON public.group_members FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_group_role(group_id, ARRAY['owner', 'admin'])
    AND (
      role <> 'owner'
      OR public.has_group_role(group_id, ARRAY['owner'])
    )
  );

CREATE POLICY "group_members_update_owner"
  ON public.group_members FOR UPDATE
  TO authenticated
  USING (public.has_group_role(group_id, ARRAY['owner']))
  WITH CHECK (public.has_group_role(group_id, ARRAY['owner']));

CREATE POLICY "group_members_delete_owner_or_self"
  ON public.group_members FOR DELETE
  TO authenticated
  USING (
    public.has_group_role(group_id, ARRAY['owner'])
    OR (user_id = auth.uid() AND role <> 'owner')
  );

CREATE POLICY "invitations_select_authorized"
  ON public.invitations FOR SELECT
  TO authenticated
  USING (
    public.has_group_role(group_id, ARRAY['owner', 'admin'])
    OR lower(invitee_email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
  );

CREATE POLICY "invitations_insert_admin"
  ON public.invitations FOR INSERT
  TO authenticated
  WITH CHECK (
    invited_by = auth.uid()
    AND public.has_group_role(group_id, ARRAY['owner', 'admin'])
  );

CREATE POLICY "invitations_update_admin_or_invitee"
  ON public.invitations FOR UPDATE
  TO authenticated
  USING (
    public.has_group_role(group_id, ARRAY['owner', 'admin'])
    OR lower(invitee_email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
  )
  WITH CHECK (
    public.has_group_role(group_id, ARRAY['owner', 'admin'])
    OR lower(invitee_email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
  );

CREATE POLICY "invitations_delete_admin"
  ON public.invitations FOR DELETE
  TO authenticated
  USING (public.has_group_role(group_id, ARRAY['owner', 'admin']));

-- ---------------------------------------------------------------------------
-- Private User-Owned Tables (Accounts, Categories, Budgets, Savings, Recurring, Sync)
-- ---------------------------------------------------------------------------
CREATE POLICY "accounts_own_all"
  ON public.accounts FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "categories_own_all"
  ON public.categories FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "budgets_own_all"
  ON public.budgets FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "savings_goals_own_all"
  ON public.savings_goals FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "savings_contributions_own_all"
  ON public.savings_contributions FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "recurring_transactions_own_all"
  ON public.recurring_transactions FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "sync_metadata_own_all"
  ON public.sync_metadata FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Transactions: strict privacy for personal records; role-checked for shared groups
-- ---------------------------------------------------------------------------
CREATE POLICY "transactions_select_own_or_group"
  ON public.transactions FOR SELECT
  TO authenticated
  USING (
    (group_id IS NULL AND user_id = auth.uid())
    OR (group_id IS NOT NULL AND public.is_group_member(group_id))
  );

CREATE POLICY "transactions_insert_own_or_group"
  ON public.transactions FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.accounts a
      WHERE a.id = account_id AND a.user_id = auth.uid()
    )
    AND (
      group_id IS NULL
      OR public.is_group_member(group_id)
    )
  );

CREATE POLICY "transactions_update_own_or_group_admin"
  ON public.transactions FOR UPDATE
  TO authenticated
  USING (
    (group_id IS NULL AND user_id = auth.uid())
    OR (
      group_id IS NOT NULL
      AND (
        (user_id = auth.uid() AND public.is_group_member(group_id))
        OR public.has_group_role(group_id, ARRAY['owner', 'admin'])
      )
    )
  )
  WITH CHECK (
    (group_id IS NULL AND user_id = auth.uid())
    OR (
      group_id IS NOT NULL
      AND (
        (user_id = auth.uid() AND public.is_group_member(group_id))
        OR public.has_group_role(group_id, ARRAY['owner', 'admin'])
      )
    )
  );

CREATE POLICY "transactions_delete_own_or_group_admin"
  ON public.transactions FOR DELETE
  TO authenticated
  USING (
    (group_id IS NULL AND user_id = auth.uid())
    OR (
      group_id IS NOT NULL
      AND (
        (user_id = auth.uid() AND public.is_group_member(group_id))
        OR public.has_group_role(group_id, ARRAY['owner', 'admin'])
      )
    )
  );
