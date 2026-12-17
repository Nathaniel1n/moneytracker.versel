import 'react-native-url-polyfill/auto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { createLocalSqlClient } from '@/services/localApi/client';
import { getBackendConfig, getSupabaseConfig } from '@/services/supabase/config';
import { secureStorageAdapter } from '@/services/supabase/secureStorage';

let cachedSupabaseClient: SupabaseClient | null = null;
let cachedLocalSqlClient: SupabaseClient | null = null;
let appStateSubscribed = false;

/**
 * Returns the active backend client:
 * - Supabase client when real Supabase credentials are configured
 * - Local Node + SQLite SQL API client otherwise
 * Uses Expo SecureStore for session persistence.
 */
export function getSupabaseClient(): SupabaseClient | null {
  const backend = getBackendConfig();

  if (backend.mode === 'supabase') {
    const config = getSupabaseConfig();
    if (!config.isConfigured) {
      return null;
    }

    if (!cachedSupabaseClient) {
      cachedSupabaseClient = createClient(config.url, config.anonKey, {
        auth: {
          storage: secureStorageAdapter,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
        },
      });
    }

    if (!appStateSubscribed && Platform.OS !== 'web') {
      appStateSubscribed = true;
      AppState.addEventListener('change', (nextState) => {
        if (!cachedSupabaseClient) {
          return;
        }
        if (nextState === 'active') {
          void cachedSupabaseClient.auth.startAutoRefresh();
        } else {
          void cachedSupabaseClient.auth.stopAutoRefresh();
        }
      });
    }

    return cachedSupabaseClient;
  }

  if (!cachedLocalSqlClient) {
    cachedLocalSqlClient = createLocalSqlClient();
  }
  return cachedLocalSqlClient;
}
