import type { SupabaseClient } from '@supabase/supabase-js';

import type { Budget, SaveBudgetInput } from '@/types/finance';

interface BudgetRow {
  id: string;
  user_id: string;
  category_id: string;
  month_key: string;
  limit_minor: number;
  currency: string;
  created_at: string;
  updated_at: string;
}

const BUDGET_COLUMNS =
  'id, user_id, category_id, month_key, limit_minor, currency, created_at, updated_at';

function mapBudgetRow(row: BudgetRow): Budget {
  return {
    id: row.id,
    userId: row.user_id,
    categoryId: row.category_id,
    monthKey: row.month_key,
    limitMinor: Number(row.limit_minor),
    currency: row.currency.trim(),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listBudgets(
  client: SupabaseClient,
  userId: string,
): Promise<Budget[]> {
  const { data, error } = await client
    .from('budgets')
    .select(BUDGET_COLUMNS)
    .eq('user_id', userId)
    .order('month_key', { ascending: false });

  if (error) throw error;
  return (data as BudgetRow[]).map(mapBudgetRow);
}

export async function upsertBudget(
  client: SupabaseClient,
  userId: string,
  input: SaveBudgetInput,
): Promise<Budget> {
  const { data, error } = await client
    .from('budgets')
    .upsert(
      {
        user_id: userId,
        category_id: input.categoryId,
        month_key: input.monthKey,
        limit_minor: input.limitMinor,
        currency: input.currency.trim().toUpperCase(),
      },
      { onConflict: 'user_id,category_id,month_key' },
    )
    .select(BUDGET_COLUMNS)
    .single();

  if (error) throw error;
  return mapBudgetRow(data as BudgetRow);
}

export async function updateBudget(
  client: SupabaseClient,
  userId: string,
  budgetId: string,
  limitMinor: number,
  currency: string,
): Promise<Budget> {
  const { data, error } = await client
    .from('budgets')
    .update({
      limit_minor: limitMinor,
      currency: currency.trim().toUpperCase(),
    })
    .eq('id', budgetId)
    .eq('user_id', userId)
    .select(BUDGET_COLUMNS)
    .single();

  if (error) throw error;
  return mapBudgetRow(data as BudgetRow);
}

export async function deleteBudget(
  client: SupabaseClient,
  userId: string,
  budgetId: string,
): Promise<void> {
  const { error } = await client
    .from('budgets')
    .delete()
    .eq('id', budgetId)
    .eq('user_id', userId);

  if (error) throw error;
}
