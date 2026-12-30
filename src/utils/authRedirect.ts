import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

/**
 * Extracts query (?) and fragment (#) parameters from an auth callback URL.
 * Decodes `+` characters as spaces to match standard application/x-www-form-urlencoded values
 * returned by Supabase Auth (e.g. `error_description=Email+link+is+invalid`).
 */
export function extractAuthCallbackParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const queryIndex = url.indexOf('?');
  const hashIndex = url.indexOf('#');

  const queryPart =
    queryIndex !== -1
      ? url.slice(queryIndex + 1, hashIndex !== -1 && hashIndex > queryIndex ? hashIndex : undefined)
      : '';
  const hashPart = hashIndex !== -1 ? url.slice(hashIndex + 1) : '';

  for (const segment of [queryPart, hashPart]) {
    if (!segment) continue;
    for (const pair of segment.split('&')) {
      if (!pair) continue;
      const eqIndex = pair.indexOf('=');
      if (eqIndex === -1) continue;
      const rawKey = pair.slice(0, eqIndex);
      const rawVal = pair.slice(eqIndex + 1);
      if (!rawKey) continue;
      try {
        const key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
        const val = decodeURIComponent(rawVal.replace(/\+/g, ' '));
        params[key] = val;
      } catch {
        params[rawKey] = rawVal;
      }
    }
  }

  return params;
}

/**
 * Determines whether an incoming URL represents a password recovery callback.
 */
export function isRecoveryCallbackUrl(url: string, params: Record<string, string>): boolean {
  if (params.type === 'recovery') {
    return true;
  }
  const lower = url.toLowerCase();
  return lower.includes('/reset-password') || lower.includes('://reset-password');
}

/**
 * Extracts a human-readable auth callback error if the provider redirected with an error fragment/query.
 */
export function extractAuthCallbackError(params: Record<string, string>): string | null {
  const description = (params.error_description ?? '').trim();
  const code = (params.error_code ?? '').trim().toLowerCase();
  const err = (params.error ?? '').trim().toLowerCase();

  if (!description && !code && !err) {
    return null;
  }

  if (
    code === 'otp_expired' ||
    description.toLowerCase().includes('expired') ||
    description.toLowerCase().includes('invalid')
  ) {
    return 'This password reset link has expired or was already used. Request a fresh reset link below.';
  }

  return description || 'Unable to verify your password reset link. Please request a new one.';
}

/**
 * Builds the exact redirect URL for Supabase email links on both Web and Native.
 */
export function resolveAuthRedirectUrl(path: 'login' | 'reset-password'): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin.replace(/\/+$/, '')}/${path}`;
  }
  return Linking.createURL(path);
}
