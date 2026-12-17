import AsyncStorage from '@react-native-async-storage/async-storage';
import { type Session, type User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { getSupabaseClient } from '@/services/supabase/client';
import { getBackendConfig } from '@/services/supabase/config';
import { mapSupabaseError } from '@/services/supabase/errors';
import { fetchUserProfile, updateUserProfile } from '@/services/supabase/profileService';
import { useAppTheme } from '@/theme';
import type { AuthActionResult, AuthStatus, ProfileUpdateInput, UserProfile } from '@/types/auth';

export interface AuthContextValue {
  status: AuthStatus;
  isConfigured: boolean;
  configReason?: string;
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  isRecoveryMode: boolean;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (fullName: string, email: string, password: string) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  updateProfile: (input: ProfileUpdateInput) => Promise<AuthActionResult>;
  refreshProfile: () => Promise<void>;
  clearRecoveryMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function extractUrlParams(url: string): Record<string, string> {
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
      const [rawKey, rawVal] = pair.split('=');
      if (rawKey && rawVal !== undefined) {
        params[decodeURIComponent(rawKey)] = decodeURIComponent(rawVal);
      }
    }
  }

  return params;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setThemePreference } = useAppTheme();
  const config = getBackendConfig();
  const client = getSupabaseClient();

  const [status, setStatus] = useState<AuthStatus>(
    config.isConfigured ? 'loading' : 'unconfigured',
  );
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);

  const loadProfileForUser = useCallback(
    async (user: User) => {
      if (!client) return;
      const cacheKey = `moneytrack.cached_profile.${user.id}`;
      try {
        const fetched = await fetchUserProfile(client, user.id, user.email ?? '');
        setProfile(fetched);
        await AsyncStorage.setItem(cacheKey, JSON.stringify(fetched));
        await setThemePreference(fetched.themePreference);
      } catch {
        // Offline fallback: restore non-sensitive profile metadata from AsyncStorage
        try {
          const cached = await AsyncStorage.getItem(cacheKey);
          if (cached) {
            setProfile(JSON.parse(cached) as UserProfile);
          }
        } catch {
          // Ignore cache read failures
        }
      }
    },
    [client, setThemePreference],
  );

  const handleDeepLinkUrl = useCallback(
    async (url: string | null) => {
      if (!url || !client) return;
      const params = extractUrlParams(url);

      if (params.code) {
        const { data, error } = await client.auth.exchangeCodeForSession(params.code);
        if (!error && data.session) {
          setSession(data.session);
          setStatus('authenticated');
          if (params.type === 'recovery' || url.includes('reset-password')) {
            setIsRecoveryMode(true);
          }
        }
        return;
      }

      if (params.access_token && params.refresh_token) {
        const { data, error } = await client.auth.setSession({
          access_token: params.access_token,
          refresh_token: params.refresh_token,
        });
        if (!error && data.session) {
          setSession(data.session);
          setStatus('authenticated');
          if (params.type === 'recovery' || url.includes('reset-password')) {
            setIsRecoveryMode(true);
          }
        }
      }
    },
    [client],
  );

  useEffect(() => {
    if (!client) {
      return;
    }

    let isMounted = true;

    async function bootstrapSession() {
      if (!client) return;
      try {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) {
          await handleDeepLinkUrl(initialUrl);
        }

        const { data, error } = await client.auth.getSession();
        if (!isMounted) return;

        if (error || !data.session) {
          setSession(null);
          setProfile(null);
          setStatus('unauthenticated');
          return;
        }

        setSession(data.session);
        setStatus('authenticated');
        await loadProfileForUser(data.session.user);
      } catch {
        if (isMounted) {
          setSession(null);
          setProfile(null);
          setStatus('unauthenticated');
        }
      }
    }

    void bootstrapSession();

    const { data: authListener } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }

      if (!nextSession) {
        setSession(null);
        setProfile(null);
        setStatus('unauthenticated');
        return;
      }

      setSession(nextSession);
      setStatus('authenticated');
      void loadProfileForUser(nextSession.user);
    });

    const urlSubscription = Linking.addEventListener('url', ({ url }) => {
      void handleDeepLinkUrl(url);
    });

    return () => {
      isMounted = false;
      authListener.subscription.unsubscribe();
      urlSubscription.remove();
    };
  }, [client, handleDeepLinkUrl, loadProfileForUser]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      if (!client) {
        return { ok: false, error: config.reason ?? 'Supabase is not configured.' };
      }
      const { error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        return { ok: false, error: mapSupabaseError(error, 'Unable to sign in.') };
      }
      return { ok: true };
    },
    [client, config.reason],
  );

  const signUp = useCallback(
    async (fullName: string, email: string, password: string): Promise<AuthActionResult> => {
      if (!client) {
        return { ok: false, error: config.reason ?? 'Supabase is not configured.' };
      }
      const redirectTo = Linking.createURL('login');
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            full_name: fullName.trim(),
          },
        },
      });
      if (error) {
        return { ok: false, error: mapSupabaseError(error, 'Unable to create account.') };
      }
      const requiresEmailConfirmation = !data.session;
      return {
        ok: true,
        requiresEmailConfirmation,
        message: requiresEmailConfirmation
          ? 'Account created. Check your email inbox for the confirmation link before signing in.'
          : 'Account created and signed in.',
      };
    },
    [client, config.reason],
  );

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    if (!client) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    const { error } = await client.auth.signOut();
    if (error) {
      return { ok: false, error: mapSupabaseError(error, 'Unable to sign out.') };
    }
    setIsRecoveryMode(false);
    setProfile(null);
    setSession(null);
    setStatus('unauthenticated');
    return { ok: true };
  }, [client]);

  const requestPasswordReset = useCallback(
    async (email: string): Promise<AuthActionResult> => {
      if (!client) {
        return { ok: false, error: config.reason ?? 'Supabase is not configured.' };
      }
      const redirectTo = Linking.createURL('reset-password');
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo,
      });
      if (error) {
        return {
          ok: false,
          error: mapSupabaseError(error, 'Unable to send password reset email.'),
        };
      }
      return {
        ok: true,
        message:
          config.mode === 'local-sql'
            ? 'If an account exists for that email, a password reset link was printed in your "npm run server" terminal.'
            : 'If an account exists for that email, a password reset link has been sent.',
      };
    },
    [client, config.reason, config.mode],
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<AuthActionResult> => {
      if (!client) {
        return { ok: false, error: config.reason ?? 'Supabase is not configured.' };
      }
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) {
        return {
          ok: false,
          error: mapSupabaseError(error, 'Unable to update password.'),
        };
      }
      setIsRecoveryMode(false);
      return { ok: true, message: 'Password updated successfully.' };
    },
    [client, config.reason],
  );

  const updateProfile = useCallback(
    async (input: ProfileUpdateInput): Promise<AuthActionResult> => {
      if (!client || !session?.user) {
        return { ok: false, error: 'You must be signed in to update your profile.' };
      }
      try {
        const updated = await updateUserProfile(client, session.user.id, input);
        setProfile(updated);
        if (input.themePreference) {
          await setThemePreference(input.themePreference);
        }
        return { ok: true, message: 'Profile saved.' };
      } catch (error) {
        return { ok: false, error: mapSupabaseError(error, 'Unable to save profile.') };
      }
    },
    [client, session, setThemePreference],
  );

  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await loadProfileForUser(session.user);
    }
  }, [session, loadProfileForUser]);

  const clearRecoveryMode = useCallback(() => {
    setIsRecoveryMode(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      isConfigured: config.isConfigured,
      configReason: config.reason,
      session,
      user: session?.user ?? null,
      profile,
      isRecoveryMode,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      updatePassword,
      updateProfile,
      refreshProfile,
      clearRecoveryMode,
    }),
    [
      status,
      config.isConfigured,
      config.reason,
      session,
      profile,
      isRecoveryMode,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      updatePassword,
      updateProfile,
      refreshProfile,
      clearRecoveryMode,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Accesses authentication state, current user profile, and Supabase auth actions.
 */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
