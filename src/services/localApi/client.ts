import type { AuthChangeEvent, Session, SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { secureStorageAdapter } from '@/services/supabase/secureStorage';

const SESSION_STORAGE_KEY = 'moneytrack.local_sql_session';

export interface LocalApiConfigOptions {
  baseUrl?: string;
}

/**
 * Resolves the reachable local SQL API base URL for Web, Android Emulator, and Expo Go devices.
 */
export function getLocalApiBaseUrl(): string {
  const configured = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
  if (configured) {
    return configured;
  }

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.hostname) {
      const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
      return `${protocol}//${window.location.hostname}:4000`;
    }
    return 'http://localhost:4000';
  }

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const hostname = hostUri.split(':')[0];
    if (hostname && hostname !== 'localhost' && hostname !== '127.0.0.1') {
      return `http://${hostname}:4000`;
    }
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000';
  }

  return 'http://localhost:4000';
}

interface FilterSpec {
  type: 'eq' | 'isNull' | 'or';
  column?: string;
  value?: unknown;
  expr?: string;
}

interface OrderSpec {
  column: string;
  ascending: boolean;
}

interface QueryResult<T = unknown> {
  data: T | null;
  error: { message: string } | null;
  count?: number | null;
}

type AuthListener = (event: AuthChangeEvent, session: Session | null) => void;

class LocalQueryBuilder<T = unknown> implements PromiseLike<QueryResult<T>> {
  private action: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
  private selectCols = '*';
  private head = false;
  private countMode: 'exact' | null = null;
  private payload: unknown = null;
  private onConflict?: string;
  private ignoreDuplicates = false;
  private returning = false;
  private singleRow = false;
  private maybeSingleRow = false;
  private filters: FilterSpec[] = [];
  private orders: OrderSpec[] = [];

  constructor(
    private readonly table: string,
    private readonly requestFn: <R>(path: string, body?: unknown, method?: string) => Promise<QueryResult<R>>,
  ) {}

  select(columns = '*', options?: { count?: 'exact'; head?: boolean }): this {
    if (this.action === 'insert' || this.action === 'upsert' || this.action === 'update') {
      this.returning = true;
    } else {
      this.action = 'select';
      this.returning = true;
    }
    this.selectCols = columns;
    if (options?.count === 'exact') this.countMode = 'exact';
    if (options?.head) this.head = true;
    return this;
  }

  insert(values: unknown): this {
    this.action = 'insert';
    this.payload = values;
    return this;
  }

  upsert(values: unknown, options?: { onConflict?: string; ignoreDuplicates?: boolean }): this {
    this.action = 'upsert';
    this.payload = values;
    this.onConflict = options?.onConflict;
    this.ignoreDuplicates = Boolean(options?.ignoreDuplicates);
    return this;
  }

  update(values: unknown): this {
    this.action = 'update';
    this.payload = values;
    return this;
  }

  delete(): this {
    this.action = 'delete';
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ type: 'eq', column, value });
    return this;
  }

  is(column: string, value: null): this {
    if (value === null) {
      this.filters.push({ type: 'isNull', column });
    }
    return this;
  }

  or(expr: string): this {
    this.filters.push({ type: 'or', expr });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }): this {
    this.orders.push({ column, ascending: options?.ascending ?? true });
    return this;
  }

  single(): this {
    this.singleRow = true;
    this.returning = true;
    return this;
  }

  maybeSingle(): this {
    this.maybeSingleRow = true;
    this.returning = true;
    return this;
  }

  private async execute(): Promise<QueryResult<T>> {
    return this.requestFn<T>('/api/query', {
      table: this.table,
      action: this.action,
      select: this.selectCols,
      head: this.head,
      count: this.countMode,
      payload: this.payload,
      onConflict: this.onConflict,
      ignoreDuplicates: this.ignoreDuplicates,
      returning: this.returning,
      single: this.singleRow,
      maybeSingle: this.maybeSingleRow,
      filters: this.filters,
      orders: this.orders,
    });
  }

  then<TResult1 = QueryResult<T>, TResult2 = never>(
    onfulfilled?: ((value: QueryResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

/**
 * Creates a client implementing MoneyTrack's auth, SQL query, and RPC interface
 * backed by the local Node.js + SQLite SQL REST server.
 */
export function createLocalSqlClient(options: LocalApiConfigOptions = {}): SupabaseClient {
  const resolveUrl = () => (options.baseUrl ?? getLocalApiBaseUrl()).replace(/\/+$/, '');
  const listeners = new Set<AuthListener>();
  let memoryToken: string | null = null;

  async function readStoredSession(): Promise<Session | null> {
    if (Platform.OS === 'web' && typeof window === 'undefined') {
      return null;
    }
    try {
      const raw = await secureStorageAdapter.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Session;
      memoryToken = parsed?.access_token ?? null;
      return parsed;
    } catch {
      return null;
    }
  }

  async function writeStoredSession(session: Session | null): Promise<void> {
    memoryToken = session?.access_token ?? null;
    if (Platform.OS === 'web' && typeof window === 'undefined') {
      return;
    }
    if (!session) {
      await secureStorageAdapter.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    await secureStorageAdapter.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  }

  function emitAuth(event: AuthChangeEvent, session: Session | null): void {
    for (const listener of listeners) {
      listener(event, session);
    }
  }

  async function httpJson<T>(
    path: string,
    body?: unknown,
    method = 'POST',
    explicitToken?: string | null,
  ): Promise<QueryResult<T> & { raw?: Record<string, unknown> }> {
    const baseUrl = resolveUrl();
    const token = explicitToken ?? memoryToken ?? (await readStoredSession())?.access_token ?? null;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: method === 'GET' || body === undefined ? undefined : JSON.stringify(body),
      });

      const json = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        const errObj = json.error as { message?: string } | undefined;
        return {
          data: null,
          error: { message: errObj?.message || `Server returned status ${response.status}` },
        };
      }

      return {
        data: (json.data as T) ?? null,
        error: null,
        count: typeof json.count === 'number' ? json.count : null,
        raw: json,
      };
    } catch {
      return {
        data: null,
        error: {
          message: `Cannot reach the MoneyTrack SQL server at ${baseUrl}. Run "npm run server" in your project folder and try again.`,
        },
      };
    }
  }

  const auth = {
    async getSession(): Promise<{ data: { session: Session | null }; error: { message: string } | null }> {
      if (Platform.OS === 'web' && typeof window === 'undefined') {
        return { data: { session: null }, error: null };
      }

      const stored = await readStoredSession();
      if (!stored?.access_token) {
        return { data: { session: null }, error: null };
      }

      const res = await httpJson<unknown>('/api/auth/session', undefined, 'GET', stored.access_token);
      if (res.error) {
        // Offline tolerance: keep cached local session when server is unreachable so offline SQLite still loads
        if (res.error.message.includes('Cannot reach')) {
          return { data: { session: stored }, error: null };
        }
        await writeStoredSession(null);
        return { data: { session: null }, error: res.error };
      }

      const nextSession = (res.raw?.session as Session | null) ?? null;
      await writeStoredSession(nextSession);
      return { data: { session: nextSession }, error: null };
    },

    onAuthStateChange(callback: AuthListener) {
      listeners.add(callback);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              listeners.delete(callback);
            },
          },
        },
      };
    },

    async signInWithPassword(credentials: { email: string; password: string }) {
      const res = await httpJson<unknown>('/api/auth/login', {
        email: credentials.email,
        password: credentials.password,
      });
      if (res.error || !res.raw?.session) {
        return { data: { user: null, session: null }, error: res.error ?? { message: 'Unable to sign in.' } };
      }
      const session = res.raw.session as Session;
      await writeStoredSession(session);
      emitAuth('SIGNED_IN', session);
      return { data: { user: session.user, session }, error: null };
    },

    async signUp(params: {
      email: string;
      password: string;
      options?: { data?: Record<string, unknown> };
    }) {
      const res = await httpJson<unknown>('/api/auth/register', {
        email: params.email,
        password: params.password,
        fullName: params.options?.data?.full_name ?? '',
        preferredCurrency: params.options?.data?.preferred_currency ?? 'GHS',
      });
      if (res.error || !res.raw?.session) {
        return { data: { user: null, session: null }, error: res.error ?? { message: 'Unable to create account.' } };
      }
      const session = res.raw.session as Session;
      await writeStoredSession(session);
      emitAuth('SIGNED_IN', session);
      return { data: { user: session.user, session }, error: null };
    },

    async signOut() {
      await httpJson('/api/auth/logout', {});
      await writeStoredSession(null);
      emitAuth('SIGNED_OUT', null);
      return { error: null };
    },

    async resetPasswordForEmail(email: string) {
      const res = await httpJson('/api/auth/forgot-password', { email });
      return { data: {}, error: res.error };
    },

    async exchangeCodeForSession(code: string) {
      const res = await httpJson<unknown>('/api/auth/exchange-code', { code });
      if (res.error || !res.raw?.session) {
        return { data: { user: null, session: null }, error: res.error ?? { message: 'Invalid reset link.' } };
      }
      const session = res.raw.session as Session;
      await writeStoredSession(session);
      emitAuth('PASSWORD_RECOVERY', session);
      return { data: { user: session.user, session }, error: null };
    },

    async verifyOtp(params: { email?: string; token?: string; token_hash?: string; type: string }) {
      const code = (params.token ?? params.token_hash ?? '').trim();
      const res = await httpJson<unknown>('/api/auth/exchange-code', { code });
      if (res.error || !res.raw?.session) {
        return { data: { user: null, session: null }, error: res.error ?? { message: 'Invalid or expired recovery code.' } };
      }
      const session = res.raw.session as Session;
      await writeStoredSession(session);
      emitAuth('PASSWORD_RECOVERY', session);
      return { data: { user: session.user, session }, error: null };
    },

    async setSession(tokens: { access_token: string; refresh_token: string }) {
      const res = await httpJson<unknown>('/api/auth/session', undefined, 'GET', tokens.access_token);
      if (res.error || !res.raw?.session) {
        return { data: { user: null, session: null }, error: res.error ?? { message: 'Invalid session.' } };
      }
      const session = res.raw.session as Session;
      await writeStoredSession(session);
      emitAuth('SIGNED_IN', session);
      return { data: { user: session.user, session }, error: null };
    },

    async updateUser(attributes: { password?: string }) {
      const res = await httpJson('/api/auth/update-password', {
        password: attributes.password ?? '',
      });
      if (res.error) {
        return { data: { user: null }, error: res.error };
      }
      return { data: { user: res.raw?.user ?? null }, error: null };
    },

    async startAutoRefresh() {},
    async stopAutoRefresh() {},
  };

  const clientLike = {
    auth,
    from: (table: string) =>
      new LocalQueryBuilder(table, (path, body, method) => httpJson(path, body, method)),
    rpc: async <T = unknown>(fnName: string, args?: Record<string, unknown>): Promise<QueryResult<T>> => {
      const res = await httpJson<T>(`/api/rpc/${fnName}`, args ?? {});
      return { data: res.data, error: res.error };
    },
  };

  return clientLike as unknown as SupabaseClient;
}
