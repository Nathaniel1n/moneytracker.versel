import type { SupabaseClient } from '@supabase/supabase-js';

import { DEFAULT_CURRENCY_CODE } from '@/constants/app';
import { parseThemePreference } from '@/theme';
import type { ProfileUpdateInput, UserProfile } from '@/types/auth';

interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  preferred_currency: string | null;
  theme_preference: string | null;
  created_at: string;
  updated_at: string;
}

function mapProfileRow(row: ProfileRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name ?? '',
    avatarUrl: row.avatar_url,
    preferredCurrency: (row.preferred_currency ?? DEFAULT_CURRENCY_CODE).trim(),
    themePreference: parseThemePreference(row.theme_preference),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Fetches the signed-in user's profile row from `public.profiles`.
 * Falls back to creating a minimal row if the auth trigger has not yet populated one.
 */
export async function fetchUserProfile(
  client: SupabaseClient,
  userId: string,
  fallbackEmail: string,
): Promise<UserProfile> {
  const { data, error } = await client
    .from('profiles')
    .select(
      'id, email, full_name, avatar_url, preferred_currency, theme_preference, created_at, updated_at',
    )
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (data) {
    return mapProfileRow(data as ProfileRow);
  }

  const { data: created, error: insertError } = await client
    .from('profiles')
    .upsert(
      {
        id: userId,
        email: fallbackEmail,
        full_name: '',
        preferred_currency: DEFAULT_CURRENCY_CODE,
        theme_preference: 'system',
      },
      { onConflict: 'id' },
    )
    .select(
      'id, email, full_name, avatar_url, preferred_currency, theme_preference, created_at, updated_at',
    )
    .single();

  if (insertError) {
    throw insertError;
  }

  return mapProfileRow(created as ProfileRow);
}

/**
 * Updates editable profile fields for the authenticated user.
 */
export async function updateUserProfile(
  client: SupabaseClient,
  userId: string,
  input: ProfileUpdateInput,
): Promise<UserProfile> {
  const payload: Record<string, string | null> = {};

  if (input.fullName !== undefined) {
    payload.full_name = input.fullName.trim();
  }
  if (input.avatarUrl !== undefined) {
    payload.avatar_url = input.avatarUrl;
  }
  if (input.preferredCurrency !== undefined) {
    payload.preferred_currency = input.preferredCurrency.trim().toUpperCase();
  }
  if (input.themePreference !== undefined) {
    payload.theme_preference = input.themePreference;
  }

  const { data, error } = await client
    .from('profiles')
    .update(payload)
    .eq('id', userId)
    .select(
      'id, email, full_name, avatar_url, preferred_currency, theme_preference, created_at, updated_at',
    )
    .single();

  if (error) {
    throw error;
  }

  return mapProfileRow(data as ProfileRow);
}
