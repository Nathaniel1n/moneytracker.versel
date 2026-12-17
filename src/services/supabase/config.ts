/**
 * Reads and validates backend configuration (Supabase cloud or local Node + SQLite SQL server).
 * Never reads or exposes privileged service-role keys.
 */

export type BackendMode = 'supabase' | 'local-sql';

export interface SupabaseConfigStatus {
  isConfigured: boolean;
  url: string;
  anonKey: string;
  reason?: string;
}

export interface BackendConfigStatus {
  mode: BackendMode;
  isConfigured: boolean;
  reason?: string;
}

const PLACEHOLDER_URL = 'https://your-project-ref.supabase.co';
const PLACEHOLDER_KEY = 'your-supabase-public-anon-key';

/**
 * Validates a Supabase URL and public anon key pair without leaking secrets.
 */
export function evaluateSupabaseConfig(
  rawUrl: string | undefined,
  rawAnonKey: string | undefined,
): SupabaseConfigStatus {
  const url = (rawUrl ?? '').trim();
  const anonKey = (rawAnonKey ?? '').trim();

  if (!url || !anonKey) {
    return {
      isConfigured: false,
      url: '',
      anonKey: '',
      reason:
        'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY in your .env file.',
    };
  }

  if (url === PLACEHOLDER_URL || anonKey === PLACEHOLDER_KEY) {
    return {
      isConfigured: false,
      url: '',
      anonKey: '',
      reason: 'Replace the placeholder values in .env with your real Supabase URL and anon key.',
    };
  }

  const isHttps = url.startsWith('https://');
  const isLocalDev =
    url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1');

  if (!isHttps && !isLocalDev) {
    return {
      isConfigured: false,
      url: '',
      anonKey: '',
      reason: 'EXPO_PUBLIC_SUPABASE_URL must use HTTPS (or localhost for local Supabase).',
    };
  }

  return {
    isConfigured: true,
    url,
    anonKey,
  };
}

export function getSupabaseConfig(): SupabaseConfigStatus {
  return evaluateSupabaseConfig(
    process.env.EXPO_PUBLIC_SUPABASE_URL,
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  );
}

function isPublicHostedWeb(): boolean {
  if (typeof window === 'undefined' || !window.location?.hostname) {
    return false;
  }
  const host = window.location.hostname.toLowerCase();
  return host !== 'localhost' && host !== '127.0.0.1' && !host.startsWith('192.168.') && !host.startsWith('10.');
}

/**
 * Pure resolver determining active backend mode from explicit env values.
 */
export function evaluateBackendConfig(
  rawMode: string | undefined,
  rawUrl: string | undefined,
  rawAnonKey: string | undefined,
  hostedWeb = false,
): BackendConfigStatus {
  const forcedMode = (rawMode ?? '').trim().toLowerCase();
  const supabaseStatus = evaluateSupabaseConfig(rawUrl, rawAnonKey);

  if (forcedMode !== 'local' && supabaseStatus.isConfigured) {
    return { mode: 'supabase', isConfigured: true };
  }

  if (hostedWeb && forcedMode !== 'local') {
    return {
      mode: 'supabase',
      isConfigured: false,
      reason:
        'Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in your Vercel Project Settings → Environment Variables, then redeploy.',
    };
  }

  return { mode: 'local-sql', isConfigured: true };
}

/**
 * Resolves the active backend mode:
 * - Uses Supabase when valid Supabase credentials are configured and EXPO_PUBLIC_BACKEND_MODE !== 'local'
 * - Requires Supabase env vars on public hosted web deployments (e.g. Vercel)
 * - Otherwise uses MoneyTrack's local Node + SQLite SQL REST server.
 */
export function getBackendConfig(): BackendConfigStatus {
  return evaluateBackendConfig(
    process.env.EXPO_PUBLIC_BACKEND_MODE,
    process.env.EXPO_PUBLIC_SUPABASE_URL,
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    isPublicHostedWeb(),
  );
}
