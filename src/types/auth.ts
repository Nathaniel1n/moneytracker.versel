import type { ThemePreference } from '@/types/theme';

export type AuthStatus = 'loading' | 'unconfigured' | 'authenticated' | 'unauthenticated';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  preferredCurrency: string;
  themePreference: ThemePreference;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileUpdateInput {
  fullName?: string;
  avatarUrl?: string | null;
  preferredCurrency?: string;
  themePreference?: ThemePreference;
}

export type AuthActionResult =
  | {
      ok: true;
      message?: string;
      requiresEmailConfirmation?: boolean;
    }
  | {
      ok: false;
      error: string;
    };
