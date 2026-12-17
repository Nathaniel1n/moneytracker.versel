import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  CreateSavingsContributionInput,
  SaveSavingsGoalInput,
  SavingsContribution,
  SavingsGoal,
} from '@/types/finance';

interface SavingsGoalRow {
  id: string;
  user_id: string;
  name: string;
  target_minor: number;
  currency: string;
  target_date: string | null;
  created_at: string;
  updated_at: string;
}

interface SavingsContributionRow {
  id: string;
  user_id: string;
  goal_id: string;
  account_id: string | null;
  transaction_id: string | null;
  amount_minor: number;
  currency: string;
  contributed_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

const GOAL_COLUMNS =
  'id, user_id, name, target_minor, currency, target_date, created_at, updated_at';

const CONTRIBUTION_COLUMNS =
  'id, user_id, goal_id, account_id, transaction_id, amount_minor, currency, contributed_at, notes, created_at, updated_at';

function mapGoalRow(row: SavingsGoalRow): SavingsGoal {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    targetMinor: Number(row.target_minor),
    currency: row.currency.trim(),
    targetDate: row.target_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapContributionRow(row: SavingsContributionRow): SavingsContribution {
  return {
    id: row.id,
    userId: row.user_id,
    goalId: row.goal_id,
    accountId: row.account_id,
    transactionId: row.transaction_id,
    amountMinor: Number(row.amount_minor),
    currency: row.currency.trim(),
    contributedAt: row.contributed_at,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listSavingsGoals(
  client: SupabaseClient,
  userId: string,
): Promise<SavingsGoal[]> {
  const { data, error } = await client
    .from('savings_goals')
    .select(GOAL_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data as SavingsGoalRow[]).map(mapGoalRow);
}

export async function createSavingsGoal(
  client: SupabaseClient,
  userId: string,
  input: SaveSavingsGoalInput,
): Promise<SavingsGoal> {
  const { data, error } = await client
    .from('savings_goals')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      target_minor: input.targetMinor,
      currency: input.currency.trim().toUpperCase(),
      target_date: input.targetDate ?? null,
    })
    .select(GOAL_COLUMNS)
    .single();

  if (error) throw error;
  return mapGoalRow(data as SavingsGoalRow);
}

export async function updateSavingsGoal(
  client: SupabaseClient,
  userId: string,
  goalId: string,
  input: SaveSavingsGoalInput,
): Promise<SavingsGoal> {
  const { data, error } = await client
    .from('savings_goals')
    .update({
      name: input.name.trim(),
      target_minor: input.targetMinor,
      currency: input.currency.trim().toUpperCase(),
      target_date: input.targetDate ?? null,
    })
    .eq('id', goalId)
    .eq('user_id', userId)
    .select(GOAL_COLUMNS)
    .single();

  if (error) throw error;
  return mapGoalRow(data as SavingsGoalRow);
}

export async function deleteSavingsGoal(
  client: SupabaseClient,
  userId: string,
  goalId: string,
): Promise<void> {
  const { error } = await client
    .from('savings_goals')
    .delete()
    .eq('id', goalId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function listSavingsContributions(
  client: SupabaseClient,
  userId: string,
): Promise<SavingsContribution[]> {
  const { data, error } = await client
    .from('savings_contributions')
    .select(CONTRIBUTION_COLUMNS)
    .eq('user_id', userId)
    .order('contributed_at', { ascending: false });

  if (error) throw error;
  return (data as SavingsContributionRow[]).map(mapContributionRow);
}

export async function createSavingsContribution(
  client: SupabaseClient,
  userId: string,
  input: CreateSavingsContributionInput,
): Promise<SavingsContribution> {
  const { data, error } = await client
    .from('savings_contributions')
    .insert({
      user_id: userId,
      goal_id: input.goalId,
      account_id: input.accountId ?? null,
      transaction_id: input.transactionId ?? null,
      amount_minor: input.amountMinor,
      currency: input.currency.trim().toUpperCase(),
      contributed_at: input.contributedAt,
      notes: input.notes?.trim() || null,
    })
    .select(CONTRIBUTION_COLUMNS)
    .single();

  if (error) throw error;
  return mapContributionRow(data as SavingsContributionRow);
}
