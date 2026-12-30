import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { evaluateSupabaseConfig } from '@/services/supabase/config';
import { mapSupabaseError } from '@/services/supabase/errors';
import { secureStorageAdapter } from '@/services/supabase/secureStorage';
import {
  extractAuthCallbackError,
  extractAuthCallbackParams,
  isRecoveryCallbackUrl,
} from '@/utils/authRedirect';

const mockStore = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockStore.delete(key);
  }),
}));

describe('Supabase Configuration & Error Mapping', () => {
  it('rejects missing, placeholder, and insecure non-HTTPS URLs', () => {
    expect(evaluateSupabaseConfig(undefined, undefined).isConfigured).toBe(false);
    expect(
      evaluateSupabaseConfig(
        'https://your-project-ref.supabase.co',
        'your-supabase-public-anon-key',
      ).isConfigured,
    ).toBe(false);
    expect(evaluateSupabaseConfig('http://example.com', 'anon-key').isConfigured).toBe(false);
  });

  it('accepts valid HTTPS and localhost Supabase URLs', () => {
    expect(
      evaluateSupabaseConfig('https://abcxyz.supabase.co', 'sb_publishable_123').isConfigured,
    ).toBe(true);
    expect(
      evaluateSupabaseConfig('http://127.0.0.1:54321', 'local-anon-key').isConfigured,
    ).toBe(true);
  });

  it('maps common Supabase errors to user-friendly messages', () => {
    expect(mapSupabaseError({ message: 'Invalid login credentials' }, 'Fallback')).toContain(
      'Incorrect email or password',
    );
    expect(mapSupabaseError({ message: 'Email not confirmed' }, 'Fallback')).toContain(
      'confirm your email',
    );
    expect(mapSupabaseError({ message: 'User already registered' }, 'Fallback')).toContain(
      'already exists',
    );
    expect(mapSupabaseError({ message: 'Network request failed' }, 'Fallback')).toContain(
      'internet connection',
    );
    expect(
      mapSupabaseError({ message: 'Email link is invalid or has expired' }, 'Fallback'),
    ).toContain('expired or was already used');
    expect(
      mapSupabaseError(
        { message: 'For security purposes, you can only request this after 42 seconds.' },
        'Fallback',
      ),
    ).toContain('Too many reset requests');
  });
});

describe('Auth Recovery Callback URL Parsing', () => {
  it('parses implicit recovery tokens from hash fragments', () => {
    const url =
      'https://moneytracker-coral.vercel.app/reset-password#access_token=tok123&refresh_token=ref456&type=recovery';
    const params = extractAuthCallbackParams(url);
    expect(params.access_token).toBe('tok123');
    expect(params.refresh_token).toBe('ref456');
    expect(params.type).toBe('recovery');
    expect(isRecoveryCallbackUrl(url, params)).toBe(true);
    expect(extractAuthCallbackError(params)).toBeNull();
  });

  it('parses PKCE code and token_hash query parameters', () => {
    const codeUrl = 'https://moneytracker-coral.vercel.app/reset-password?code=pkce_abc&type=recovery';
    const codeParams = extractAuthCallbackParams(codeUrl);
    expect(codeParams.code).toBe('pkce_abc');
    expect(isRecoveryCallbackUrl(codeUrl, codeParams)).toBe(true);

    const hashUrl = 'moneytrack://reset-password?token_hash=th_999&type=recovery';
    const hashParams = extractAuthCallbackParams(hashUrl);
    expect(hashParams.token_hash).toBe('th_999');
    expect(isRecoveryCallbackUrl(hashUrl, hashParams)).toBe(true);
  });

  it('decodes + spaces in Supabase expired link error fragments', () => {
    const expiredUrl =
      'https://moneytracker-coral.vercel.app/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
    const params = extractAuthCallbackParams(expiredUrl);
    expect(params.error_code).toBe('otp_expired');
    expect(params.error_description).toBe('Email link is invalid or has expired');
    expect(extractAuthCallbackError(params)).toContain('expired or was already used');
  });

  it('does not misclassify normal login URLs as password recovery', () => {
    const loginUrl = 'https://moneytracker-coral.vercel.app/login';
    const params = extractAuthCallbackParams(loginUrl);
    expect(isRecoveryCallbackUrl(loginUrl, params)).toBe(false);
  });
});

describe('SecureStore Chunked Storage Adapter', () => {
  beforeEach(() => {
    mockStore.clear();
  });

  it('stores and retrieves small values directly', async () => {
    await secureStorageAdapter.setItem('session', 'short-token');
    expect(await secureStorageAdapter.getItem('session')).toBe('short-token');
    await secureStorageAdapter.removeItem('session');
    expect(await secureStorageAdapter.getItem('session')).toBeNull();
  });

  it('chunks large JWT payloads exceeding 1800 chars and cleans up on removal', async () => {
    const largePayload = 'A'.repeat(4200);
    await secureStorageAdapter.setItem('sb-auth-token', largePayload);

    expect(mockStore.get('sb-auth-token.__chunks')).toBe('3');
    expect(await secureStorageAdapter.getItem('sb-auth-token')).toBe(largePayload);

    await secureStorageAdapter.removeItem('sb-auth-token');
    expect(await secureStorageAdapter.getItem('sb-auth-token')).toBeNull();
    expect(mockStore.size).toBe(0);
  });
});
