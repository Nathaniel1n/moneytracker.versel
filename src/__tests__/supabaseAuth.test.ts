import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { evaluateSupabaseConfig } from '@/services/supabase/config';
import { mapSupabaseError } from '@/services/supabase/errors';
import { secureStorageAdapter } from '@/services/supabase/secureStorage';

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
