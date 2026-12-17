import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  CreatedInvitationResult,
  FinancialGroup,
  GroupInvitation,
  GroupMemberProfile,
  GroupRole,
  InvitationStatus,
  SharedGroupTransaction,
} from '@/types/groups';

interface GroupMemberJoinRow {
  role: GroupRole;
  groups: {
    id: string;
    name: string;
    owner_id: string;
    currency: string;
    created_at: string;
    updated_at: string;
  } | null;
}

interface MemberProfileRpcRow {
  member_id: string;
  group_id: string;
  user_id: string;
  role: GroupRole;
  full_name: string;
  avatar_url: string | null;
  joined_at: string;
}

interface InvitationRow {
  id: string;
  group_id: string;
  invited_by: string;
  invitee_email: string;
  role: 'admin' | 'member';
  status: InvitationStatus;
  expires_at: string;
  created_at: string;
}

interface SharedTxRpcRow {
  id: string;
  user_id: string;
  creator_name: string;
  group_id: string;
  account_id: string;
  transfer_account_id: string | null;
  category_id: string | null;
  category_name: string;
  title: string;
  notes: string | null;
  transaction_type: SharedGroupTransaction['transactionType'];
  classification: SharedGroupTransaction['classification'];
  amount_minor: number;
  currency: string;
  reporting_currency: string;
  exchange_rate: string | number;
  converted_amount_minor: number;
  exchange_rate_at: string;
  occurred_at: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export async function listMyGroups(
  client: SupabaseClient,
  userId: string,
): Promise<FinancialGroup[]> {
  const { data, error } = await client
    .from('group_members')
    .select('role, groups(id, name, owner_id, currency, created_at, updated_at)')
    .eq('user_id', userId);

  if (error) throw error;

  const rows = (data ?? []) as unknown as GroupMemberJoinRow[];
  const groups: FinancialGroup[] = [];
  for (const row of rows) {
    if (!row.groups) continue;
    groups.push({
      id: row.groups.id,
      name: row.groups.name,
      ownerId: row.groups.owner_id,
      currency: row.groups.currency.trim(),
      myRole: row.role,
      createdAt: row.groups.created_at,
      updatedAt: row.groups.updated_at,
    });
  }

  return groups.sort((a, b) => a.name.localeCompare(b.name));
}

export async function createGroup(
  client: SupabaseClient,
  ownerId: string,
  name: string,
  currency: string,
): Promise<FinancialGroup> {
  const { data, error } = await client
    .from('groups')
    .insert({
      name: name.trim(),
      owner_id: ownerId,
      currency: currency.trim().toUpperCase(),
    })
    .select('id, name, owner_id, currency, created_at, updated_at')
    .single();

  if (error) throw error;
  return {
    id: data.id,
    name: data.name,
    ownerId: data.owner_id,
    currency: String(data.currency).trim(),
    myRole: 'owner',
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function updateGroupSettings(
  client: SupabaseClient,
  groupId: string,
  name: string,
  currency: string,
): Promise<void> {
  const { error } = await client
    .from('groups')
    .update({
      name: name.trim(),
      currency: currency.trim().toUpperCase(),
    })
    .eq('id', groupId);

  if (error) throw error;
}

export async function deleteGroup(client: SupabaseClient, groupId: string): Promise<void> {
  const { error } = await client.from('groups').delete().eq('id', groupId);
  if (error) throw error;
}

export async function listGroupMembers(
  client: SupabaseClient,
  groupId: string,
): Promise<GroupMemberProfile[]> {
  const { data, error } = await client.rpc('list_group_member_profiles', {
    target_group_id: groupId,
  });
  if (error) throw error;

  return ((data ?? []) as MemberProfileRpcRow[]).map((r) => ({
    memberId: r.member_id,
    groupId: r.group_id,
    userId: r.user_id,
    role: r.role,
    fullName: r.full_name,
    avatarUrl: r.avatar_url,
    joinedAt: r.joined_at,
  }));
}

export async function updateGroupMemberRole(
  client: SupabaseClient,
  memberId: string,
  role: 'admin' | 'member',
): Promise<void> {
  const { error } = await client
    .from('group_members')
    .update({ role })
    .eq('id', memberId);

  if (error) throw error;
}

export async function removeGroupMember(
  client: SupabaseClient,
  memberId: string,
): Promise<void> {
  const { error } = await client.from('group_members').delete().eq('id', memberId);
  if (error) throw error;
}

export async function createGroupInvitation(
  client: SupabaseClient,
  groupId: string,
  inviteeEmail: string,
  role: 'admin' | 'member',
  expiresInHours = 72,
): Promise<CreatedInvitationResult> {
  const { data, error } = await client.rpc('create_group_invitation', {
    target_group_id: groupId,
    p_invitee_email: inviteeEmail.trim().toLowerCase(),
    p_role: role,
    p_expires_in_hours: expiresInHours,
  });

  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new Error('Invitation could not be created.');
  }
  return {
    invitationId: row.invitation_id,
    rawToken: row.raw_token,
    expiresAt: row.expires_at,
  };
}

export async function acceptGroupInvitation(
  client: SupabaseClient,
  rawToken: string,
): Promise<string> {
  const { data, error } = await client.rpc('accept_group_invitation', {
    p_raw_token: rawToken.trim(),
  });
  if (error) throw error;
  return String(data);
}

export async function listGroupInvitations(
  client: SupabaseClient,
  groupId: string,
): Promise<GroupInvitation[]> {
  const { data, error } = await client
    .from('invitations')
    .select('id, group_id, invited_by, invitee_email, role, status, expires_at, created_at')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return ((data ?? []) as InvitationRow[]).map((r) => ({
    id: r.id,
    groupId: r.group_id,
    invitedBy: r.invited_by,
    inviteeEmail: r.invitee_email,
    role: r.role,
    status: r.status,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
  }));
}

export async function revokeGroupInvitation(
  client: SupabaseClient,
  invitationId: string,
): Promise<void> {
  const { error } = await client
    .from('invitations')
    .update({ status: 'revoked' })
    .eq('id', invitationId);
  if (error) throw error;
}

export async function listGroupTransactions(
  client: SupabaseClient,
  groupId: string,
): Promise<SharedGroupTransaction[]> {
  const { data, error } = await client.rpc('list_group_transactions', {
    target_group_id: groupId,
  });
  if (error) throw error;

  return ((data ?? []) as SharedTxRpcRow[]).map((r) => ({
    id: r.id,
    userId: r.user_id,
    creatorName: r.creator_name,
    groupId: r.group_id,
    accountId: r.account_id,
    transferAccountId: r.transfer_account_id,
    categoryId: r.category_id,
    categoryName: r.category_name,
    title: r.title,
    notes: r.notes,
    transactionType: r.transaction_type,
    classification: r.classification,
    amountMinor: Number(r.amount_minor),
    currency: r.currency.trim(),
    reportingCurrency: r.reporting_currency.trim(),
    exchangeRate: String(r.exchange_rate),
    convertedAmountMinor: Number(r.converted_amount_minor),
    exchangeRateAt: r.exchange_rate_at,
    occurredAt: r.occurred_at,
    version: Number(r.version),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}
