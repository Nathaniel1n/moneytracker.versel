import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  Account,
  AccountType,
  CreateAccountInput,
  UpdateAccountInput,
} from '@/types/finance';

interface AccountRow {
  id: string;
  user_id: string;
  name: string;
  account_type: AccountType;
  currency: string;
  opening_balance_minor: number;
  current_balance_minor: number;
  is_archived: boolean;
  institution_code?: string | null;
  institution_name?: string | null;
  logo_url?: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

const ACCOUNT_COLUMNS =
  'id, user_id, name, account_type, currency, opening_balance_minor, current_balance_minor, is_archived, institution_code, institution_name, logo_url, version, created_at, updated_at';

function mapAccountRow(row: AccountRow): Account {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    accountType: row.account_type,
    currency: row.currency.trim(),
    openingBalanceMinor: Number(row.opening_balance_minor),
    currentBalanceMinor: Number(row.current_balance_minor),
    isArchived: row.is_archived,
    institutionCode: row.institution_code ?? null,
    institutionName: row.institution_name ?? null,
    logoUrl: row.logo_url ?? null,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listAccounts(
  client: SupabaseClient,
  userId: string,
): Promise<Account[]> {
  const { data, error } = await client
    .from('accounts')
    .select(ACCOUNT_COLUMNS)
    .eq('user_id', userId)
    .order('is_archived', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data as AccountRow[]).map(mapAccountRow);
}

export async function createAccount(
  client: SupabaseClient,
  userId: string,
  input: CreateAccountInput,
): Promise<Account> {
  const { data, error } = await client
    .from('accounts')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      account_type: input.accountType,
      currency: input.currency.trim().toUpperCase(),
      opening_balance_minor: input.openingBalanceMinor,
      current_balance_minor: input.openingBalanceMinor,
      institution_code: input.institutionCode ?? null,
      institution_name: input.institutionName ?? null,
      logo_url: input.logoUrl ?? null,
    })
    .select(ACCOUNT_COLUMNS)
    .single();

  if (error) throw error;
  return mapAccountRow(data as AccountRow);
}

export async function updateAccount(
  client: SupabaseClient,
  userId: string,
  accountId: string,
  input: UpdateAccountInput,
): Promise<Account> {
  const payload: Record<string, string | number | boolean | null> = {};

  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.accountType !== undefined) payload.account_type = input.accountType;
  if (input.currency !== undefined) payload.currency = input.currency.trim().toUpperCase();
  if (input.openingBalanceMinor !== undefined) {
    payload.opening_balance_minor = input.openingBalanceMinor;
  }
  if (input.isArchived !== undefined) payload.is_archived = input.isArchived;
  if (input.institutionCode !== undefined) payload.institution_code = input.institutionCode;
  if (input.institutionName !== undefined) payload.institution_name = input.institutionName;
  if (input.logoUrl !== undefined) payload.logo_url = input.logoUrl;

  const { data, error } = await client
    .from('accounts')
    .update(payload)
    .eq('id', accountId)
    .eq('user_id', userId)
    .select(ACCOUNT_COLUMNS)
    .single();

  if (error) throw error;
  return mapAccountRow(data as AccountRow);
}

export async function countAccountTransactions(
  client: SupabaseClient,
  userId: string,
  accountId: string,
): Promise<number> {
  const { count, error } = await client
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('deleted_at', null)
    .or(`account_id.eq.${accountId},transfer_account_id.eq.${accountId}`);

  if (error) throw error;
  return count ?? 0;
}

export async function deleteAccount(
  client: SupabaseClient,
  userId: string,
  accountId: string,
): Promise<void> {
  const usageCount = await countAccountTransactions(client, userId, accountId);
  if (usageCount > 0) {
    throw new Error(
      `This account has ${usageCount} transaction(s). Archive it instead of deleting so your ledger stays accurate.`,
    );
  }

  const { error } = await client
    .from('accounts')
    .delete()
    .eq('id', accountId)
    .eq('user_id', userId);

  if (error) throw error;
}
