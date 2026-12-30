import AsyncStorage from '@react-native-async-storage/async-storage';
import { type EmailOtpType, type Session, type User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform } from 'react-native';

import { getSupabaseClient } from '@/services/supabase/client';
import { getBackendConfig } from '@/services/supabase/config';
import { mapSupabaseError } from '@/services/supabase/errors';
import { fetchUserProfile, updateUserProfile } from '@/services/supabase/profileService';
import { useAppTheme } from '@/theme';
import type { AuthActionResult, AuthStatus, ProfileUpdateInput, UserProfile } from '@/types/auth';
import {
  extractAuthCallbackError,
  extractAuthCallbackParams,
  isRecoveryCallbackUrl,
  resolveAuthRedirectUrl,
} from '@/utils/authRedirect';

export interface AuthContextValue {
  status: AuthStatus;
  isConfigured: boolean;
  configReason?: string;
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  isRecoveryMode: boolean;
  verifyingRecovery: boolean;
  recoveryError: string | null;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (fullName: string, email: string, password: string) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  verifyRecoveryCode: (email: string, code: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  updateProfile: (input: ProfileUpdateInput) => Promise<AuthActionResult>;
  refreshProfile: () => Promise<void>;
  clearRecoveryMode: () => void;
  clearRecoveryError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function cleanBrowserCallbackUrl(targetPath: string): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.history?.replaceState) {
    return;
  }
  try {
    window.history.replaceState({}, document.title, targetPath);
  } catch {
    // Ignore history API restrictions
  }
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
  const [verifyingRecovery, setVerifyingRecovery] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const recoveryPendingRef = useRef(false);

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
      const params = extractAuthCallbackParams(url);
      const isRecovery = isRecoveryCallbackUrl(url, params);

      const callbackError = extractAuthCallbackError(params);
      if (callbackError) {
        recoveryPendingRef.current = false;
        setVerifyingRecovery(false);
        setRecoveryError(callbackError);
        if (isRecovery || params.error_code === 'otp_expired') {
          setIsRecoveryMode(true);
          cleanBrowserCallbackUrl('/reset-password');
        }
        return;
      }

      const hasTokenHash = Boolean(params.token_hash && params.type);
      const hasCode = Boolean(params.code);
      const hasSessionTokens = Boolean(params.access_token && params.refresh_token);

      if (!hasTokenHash && !hasCode && !hasSessionTokens) {
        return;
      }

      // Mark recovery mode BEFORE calling Supabase auth methods so onAuthStateChange('SIGNED_IN')
      // never races ahead and redirects the user away from /reset-password.
      if (isRecovery) {
        recoveryPendingRef.current = true;
        setIsRecoveryMode(true);
        setVerifyingRecovery(true);
        setRecoveryError(null);
      }

      try {
        let verifiedSession: Session | null = null;
        let authError: unknown = null;

        if (hasTokenHash) {
          const { data, error } = await client.auth.verifyOtp({
            token_hash: params.token_hash,
            type: params.type as EmailOtpType,
          });
          verifiedSession = data.session ?? null;
          authError = error;
        } else if (hasCode) {
          const { data, error } = await client.auth.exchangeCodeForSession(params.code);
          verifiedSession = data.session ?? null;
          authError = error;
        } else if (hasSessionTokens) {
          const { data, error } = await client.auth.setSession({
            access_token: params.access_token,
            refresh_token: params.refresh_token,
          });
          verifiedSession = data.session ?? null;
          authError = error;
        }

        if (authError || !verifiedSession) {
          recoveryPendingRef.current = false;
          setVerifyingRecovery(false);
          if (isRecovery) {
            setRecoveryError(
              mapSupabaseError(
                authError,
                'This password reset link is invalid or has expired. Request a new link below.',
              ),
            );
            cleanBrowserCallbackUrl('/reset-password');
          }
          return;
        }

        setSession(verifiedSession);
        setStatus('authenticated');
        setVerifyingRecovery(false);
        setRecoveryError(null);
        if (isRecovery) {
          setIsRecoveryMode(true);
          cleanBrowserCallbackUrl('/reset-password');
        } else {
          cleanBrowserCallbackUrl('/');
        }
      } catch (error) {
        recoveryPendingRef.current = false;
        setVerifyingRecovery(false);
        if (isRecovery) {
          setRecoveryError(
            mapSupabaseError(
              error,
              'This password reset link is invalid or has expired. Request a new link below.',
            ),
          );
          cleanBrowserCallbackUrl('/reset-password');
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
        const initialUrl =
          Platform.OS === 'web' && typeof window !== 'undefined'
            ? window.location.href
            : await Linking.getInitialURL();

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

      if (event === 'PASSWORD_RECOVERY' || recoveryPendingRef.current) {
        setIsRecoveryMode(true);
      }

      if (!nextSession) {
        recoveryPendingRef.current = false;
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

    const handleHashChange = () => {
      if (typeof window !== 'undefined') {
        void handleDeepLinkUrl(window.location.href);
      }
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('hashchange', handleHashChange);
    }

    return () => {
      isMounted = false;
      authListener.subscription.unsubscribe();
      urlSubscription.remove();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.removeEventListener('hashchange', handleHashChange);
      }
    };
  }, [client, handleDeepLinkUrl, loadProfileForUser]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      if (!client) {
        return { ok: false, error: config.reason ?? 'Supabase is not configured.' };
      }
      recoveryPendingRef.current = false;
      setIsRecoveryMode(false);
      setRecoveryError(null);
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
      const redirectTo = resolveAuthRedirectUrl('login');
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
    recoveryPendingRef.current = false;
    setIsRecoveryMode(false);
    setVerifyingRecovery(false);
    setRecoveryError(null);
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
      setRecoveryError(null);
      const redirectTo = resolveAuthRedirectUrl('reset-password');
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
            : 'If an account exists for that email, a reset email has been sent. Check your Inbox and Spam/Junk folder and open the link once.',
      };
    },
    [client, config.reason, config.mode],
  );

  const verifyRecoveryCode = useCallback(
    async (email: string, code: string): Promise<AuthActionResult> => {
      if (!client) {
        return { ok: false, error: config.reason ?? 'Supabase is not configured.' };
      }

      const trimmedCode = code.trim();
      const trimmedEmail = email.trim();
      if (!trimmedCode) {
        return { ok: false, error: 'Please enter your recovery code.' };
      }

      recoveryPendingRef.current = true;
      setIsRecoveryMode(true);
      setVerifyingRecovery(true);
      setRecoveryError(null);

      try {
        const { data, error } = await client.auth.verifyOtp({
          email: trimmedEmail,
          token: trimmedCode,
          type: 'recovery',
        });

        if (error || !data.session) {
          recoveryPendingRef.current = false;
          setVerifyingRecovery(false);
          return {
            ok: false,
            error: mapSupabaseError(
              error,
              'That recovery code is invalid or expired. Request a new reset email and try again.',
            ),
          };
        }

        setSession(data.session);
        setStatus('authenticated');
        setVerifyingRecovery(false);
        setRecoveryError(null);
        return { ok: true, message: 'Recovery verified. Choose your new password.' };
      } catch (error) {
        recoveryPendingRef.current = false;
        setVerifyingRecovery(false);
        return {
          ok: false,
          error: mapSupabaseError(
            error,
            'That recovery code is invalid or expired. Request a new reset email and try again.',
          ),
        };
      }
    },
    [client, config.reason],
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
      recoveryPendingRef.current = false;
      setIsRecoveryMode(false);
      setVerifyingRecovery(false);
      setRecoveryError(null);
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
    recoveryPendingRef.current = false;
    setIsRecoveryMode(false);
    setVerifyingRecovery(false);
    setRecoveryError(null);
  }, []);

  const clearRecoveryError = useCallback(() => {
    setRecoveryError(null);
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
      verifyingRecovery,
      recoveryError,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      verifyRecoveryCode,
      updatePassword,
      updateProfile,
      refreshProfile,
      clearRecoveryMode,
      clearRecoveryError,
    }),
    [
      status,
      config.isConfigured,
      config.reason,
      session,
      profile,
      isRecoveryMode,
      verifyingRecovery,
      recoveryError,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      verifyRecoveryCode,
      updatePassword,
      updateProfile,
      refreshProfile,
      clearRecoveryMode,
      clearRecoveryError,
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
