import type { SupabaseClient } from '@supabase/supabase-js';

import { ALL_DEFAULT_CATEGORIES } from '@/constants/categories';
import type {
  Category,
  CategoryType,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '@/types/finance';

interface CategoryRow {
  id: string;
  user_id: string;
  name: string;
  category_type: CategoryType;
  icon: string;
  color: string | null;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

const CATEGORY_COLUMNS =
  'id, user_id, name, category_type, icon, color, is_default, created_at, updated_at';

function mapCategoryRow(row: CategoryRow): Category {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    categoryType: row.category_type,
    icon: row.icon,
    color: row.color,
    isDefault: row.is_default,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Lists user categories and seeds default income/expense categories if none exist yet.
 */
export async function listAndEnsureCategories(
  client: SupabaseClient,
  userId: string,
): Promise<Category[]> {
  const { data, error } = await client
    .from('categories')
    .select(CATEGORY_COLUMNS)
    .eq('user_id', userId)
    .order('category_type', { ascending: true })
    .order('is_default', { ascending: false })
    .order('name', { ascending: true });

  if (error) throw error;

  if (data && data.length > 0) {
    return (data as CategoryRow[]).map(mapCategoryRow);
  }

  const seedRows = ALL_DEFAULT_CATEGORIES.map((seed) => ({
    user_id: userId,
    name: seed.name,
    category_type: seed.categoryType,
    icon: seed.icon,
    color: seed.color,
    is_default: true,
  }));

  const { error: seedError } = await client
    .from('categories')
    .upsert(seedRows, { onConflict: 'user_id,category_type,name', ignoreDuplicates: true });

  if (seedError) throw seedError;

  const { data: seededData, error: reloadError } = await client
    .from('categories')
    .select(CATEGORY_COLUMNS)
    .eq('user_id', userId)
    .order('category_type', { ascending: true })
    .order('is_default', { ascending: false })
    .order('name', { ascending: true });

  if (reloadError) throw reloadError;
  return (seededData as CategoryRow[]).map(mapCategoryRow);
}

export async function createCategory(
  client: SupabaseClient,
  userId: string,
  input: CreateCategoryInput,
): Promise<Category> {
  const { data, error } = await client
    .from('categories')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      category_type: input.categoryType,
      icon: input.icon,
      color: input.color ?? null,
      is_default: false,
    })
    .select(CATEGORY_COLUMNS)
    .single();

  if (error) throw error;
  return mapCategoryRow(data as CategoryRow);
}

export async function updateCategory(
  client: SupabaseClient,
  userId: string,
  categoryId: string,
  input: UpdateCategoryInput,
): Promise<Category> {
  const payload: Record<string, string | null> = {};
  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.icon !== undefined) payload.icon = input.icon;
  if (input.color !== undefined) payload.color = input.color;

  const { data, error } = await client
    .from('categories')
    .update(payload)
    .eq('id', categoryId)
    .eq('user_id', userId)
    .select(CATEGORY_COLUMNS)
    .single();

  if (error) throw error;
  return mapCategoryRow(data as CategoryRow);
}

export async function countCategoryTransactions(
  client: SupabaseClient,
  userId: string,
  categoryId: string,
): Promise<number> {
  const { count, error } = await client
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('category_id', categoryId)
    .is('deleted_at', null);

  if (error) throw error;
  return count ?? 0;
}

/**
 * Deletes a category safely. If transactions still reference it, requires a
 * `replacementCategoryId` to atomically reassign them before deletion.
 */
export async function deleteCategorySafely(
  client: SupabaseClient,
  userId: string,
  categoryId: string,
  replacementCategoryId?: string,
): Promise<void> {
  const usageCount = await countCategoryTransactions(client, userId, categoryId);

  if (usageCount > 0) {
    if (!replacementCategoryId) {
      throw new Error(
        `This category is used by ${usageCount} transaction(s). Select a replacement category first.`,
      );
    }

    const { error: rpcError } = await client.rpc('reassign_and_delete_category', {
      target_category_id: categoryId,
      replacement_category_id: replacementCategoryId,
    });

    if (rpcError) throw rpcError;
    return;
  }

  const { error } = await client
    .from('categories')
    .delete()
    .eq('id', categoryId)
    .eq('user_id', userId);

  if (error) throw error;
}
