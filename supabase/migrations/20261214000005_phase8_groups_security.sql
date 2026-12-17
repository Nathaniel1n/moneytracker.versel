-- Phase 8: Secure Shared Financial Groups, Expiring Token Invitations & Group Read RPCs

-- Ensure pgcrypto is available for gen_random_bytes / digest
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Create Expiring Invitation (stores SHA-256 token_hash only; returns raw token once)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_group_invitation(
  target_group_id uuid,
  p_invitee_email text,
  p_role text DEFAULT 'member',
  p_expires_in_hours integer DEFAULT 72
)
RETURNS TABLE (
  invitation_id uuid,
  raw_token text,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_clean_email text := lower(trim(p_invitee_email));
  v_raw_token text;
  v_token_hash text;
  v_expires timestamptz;
  v_inv_id uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_role NOT IN ('admin', 'member') THEN
    RAISE EXCEPTION 'Invalid role. Allowed roles: admin, member';
  END IF;

  IF v_clean_email = '' OR position('@' IN v_clean_email) = 0 THEN
    RAISE EXCEPTION 'Valid invitee email is required';
  END IF;

  IF p_expires_in_hours < 1 OR p_expires_in_hours > 720 THEN
    RAISE EXCEPTION 'Expiration must be between 1 and 720 hours';
  END IF;

  IF NOT public.has_group_role(target_group_id, ARRAY['owner', 'admin']) THEN
    RAISE EXCEPTION 'Only group owners or admins can send invitations';
  END IF;

  IF p_role = 'admin' AND NOT public.has_group_role(target_group_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only the group owner can invite an admin';
  END IF;

  v_raw_token := encode(gen_random_bytes(24), 'hex');
  v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');
  v_expires := timezone('utc', now()) + make_interval(hours => p_expires_in_hours);

  INSERT INTO public.invitations (
    group_id,
    invited_by,
    invitee_email,
    role,
    token_hash,
    status,
    expires_at
  )
  VALUES (
    target_group_id,
    v_caller,
    v_clean_email,
    p_role,
    v_token_hash,
    'pending',
    v_expires
  )
  RETURNING id INTO v_inv_id;

  RETURN QUERY SELECT v_inv_id, v_raw_token, v_expires;
END;
$$;

REVOKE ALL ON FUNCTION public.create_group_invitation(uuid, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_group_invitation(uuid, text, text, integer) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Accept Group Invitation (validates token hash, expiration & recipient email)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_group_invitation(p_raw_token text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_caller_email text;
  v_token_hash text;
  v_inv record;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT lower(email) INTO v_caller_email
  FROM auth.users
  WHERE id = v_caller;

  IF v_caller_email IS NULL OR v_caller_email = '' THEN
    RAISE EXCEPTION 'Authenticated user email unavailable';
  END IF;

  v_token_hash := encode(digest(trim(p_raw_token), 'sha256'), 'hex');

  SELECT * INTO v_inv
  FROM public.invitations
  WHERE token_hash = v_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation token is invalid';
  END IF;

  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'Invitation is no longer active (status: %)', v_inv.status;
  END IF;

  IF v_inv.expires_at <= timezone('utc', now()) THEN
    UPDATE public.invitations SET status = 'expired' WHERE id = v_inv.id;
    RAISE EXCEPTION 'Invitation has expired';
  END IF;

  IF lower(v_inv.invitee_email) <> v_caller_email THEN
    RAISE EXCEPTION 'This invitation was issued for a different email address';
  END IF;

  INSERT INTO public.group_members (group_id, user_id, role)
  VALUES (v_inv.group_id, v_caller, v_inv.role)
  ON CONFLICT (group_id, user_id) DO NOTHING;

  UPDATE public.invitations
  SET status = 'accepted'
  WHERE id = v_inv.id;

  RETURN v_inv.group_id;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_group_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_group_invitation(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Scoped Group Member Directory RPC (exposes display name only to group members)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_group_member_profiles(target_group_id uuid)
RETURNS TABLE (
  member_id uuid,
  group_id uuid,
  user_id uuid,
  role text,
  full_name text,
  avatar_url text,
  joined_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_group_member(target_group_id) THEN
    RAISE EXCEPTION 'Access denied: not a member of this group';
  END IF;

  RETURN QUERY
  SELECT
    gm.id AS member_id,
    gm.group_id,
    gm.user_id,
    gm.role,
    COALESCE(NULLIF(trim(p.full_name), ''), 'Group Member') AS full_name,
    p.avatar_url,
    gm.created_at AS joined_at
  FROM public.group_members gm
  LEFT JOIN public.profiles p ON p.id = gm.user_id
  WHERE gm.group_id = target_group_id
  ORDER BY
    CASE gm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
    gm.created_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_group_member_profiles(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_group_member_profiles(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Scoped Shared Group Transactions RPC (includes creator name & category name)
-- Private transactions (group_id IS NULL) are strictly excluded.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_group_transactions(target_group_id uuid)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  creator_name text,
  group_id uuid,
  account_id uuid,
  transfer_account_id uuid,
  category_id uuid,
  category_name text,
  title text,
  notes text,
  transaction_type text,
  classification text,
  amount_minor bigint,
  currency char(3),
  reporting_currency char(3),
  exchange_rate numeric(18, 8),
  converted_amount_minor bigint,
  exchange_rate_at timestamptz,
  occurred_at timestamptz,
  version integer,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_group_member(target_group_id) THEN
    RAISE EXCEPTION 'Access denied: not a member of this group';
  END IF;

  RETURN QUERY
  SELECT
    t.id,
    t.user_id,
    COALESCE(NULLIF(trim(p.full_name), ''), 'Member') AS creator_name,
    t.group_id,
    t.account_id,
    t.transfer_account_id,
    t.category_id,
    COALESCE(c.name, 'Uncategorized') AS category_name,
    t.title,
    t.notes,
    t.transaction_type,
    t.classification,
    t.amount_minor,
    t.currency,
    t.reporting_currency,
    t.exchange_rate,
    t.converted_amount_minor,
    t.exchange_rate_at,
    t.occurred_at,
    t.version,
    t.created_at,
    t.updated_at
  FROM public.transactions t
  LEFT JOIN public.profiles p ON p.id = t.user_id
  LEFT JOIN public.categories c ON c.id = t.category_id
  WHERE t.group_id = target_group_id
    AND t.deleted_at IS NULL
  ORDER BY t.occurred_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_group_transactions(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_group_transactions(uuid) TO authenticated;
