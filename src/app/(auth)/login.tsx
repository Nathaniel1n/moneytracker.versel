import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';

import { SupabaseSetupNotice } from '@/components/features/SupabaseSetupNotice';
import {
  AppText,
  AppTextInput,
  Button,
  Card,
  ErrorBanner,
  ScreenContainer,
} from '@/components/ui';
import { APP_NAME, APP_TAGLINE } from '@/constants/app';
import { useAuth } from '@/features/auth/AuthContext';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import { validateEmail } from '@/utils/authValidation';

/**
 * Login screen backed by Supabase email/password authentication.
 */
export default function LoginScreen() {
  const { colors, isDark, toggleTheme } = useAppTheme();
  const { isConfigured, configReason, signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  async function handleLogin() {
    setFormError(undefined);
    const emailResult = validateEmail(email);
    const passwordMissing = password.length === 0;

    setEmailError(emailResult.error);
    setPasswordError(passwordMissing ? 'Password is required.' : undefined);

    if (!emailResult.valid || passwordMissing) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await signIn(email, password);
      if (!result.ok) {
        setFormError(result.error);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenContainer bottomPadding={Spacing.xxl}>
        <View style={styles.topRow}>
          <View style={styles.brandGroup}>
            <View style={[styles.logoBadge, { backgroundColor: colors.primary }]}>
              <Ionicons name="wallet-outline" size={22} color={colors.onPrimary} />
            </View>
            <View>
              <AppText variant="title">{APP_NAME}</AppText>
              <AppText variant="caption" color="textSecondary">
                {APP_TAGLINE}
              </AppText>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            onPress={() => {
              void toggleTheme();
            }}
            style={[
              styles.themeBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <Ionicons
              name={isDark ? 'sunny-outline' : 'moon-outline'}
              size={20}
              color={colors.text}
            />
          </Pressable>
        </View>

        {!isConfigured ? <SupabaseSetupNotice reason={configReason} /> : null}

        <Card padding="lg">
          <View style={styles.form}>
            <View style={styles.formHeader}>
              <AppText variant="heading">Sign in to your account</AppText>
              <AppText variant="caption" color="textSecondary">
                Access your private accounts, budgets, and shared household groups.
              </AppText>
            </View>

            {formError ? <ErrorBanner title="Sign-in failed" message={formError} /> : null}

            <AppTextInput
              label="Email Address"
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                if (emailError) setEmailError(undefined);
              }}
              error={emailError}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              leftIcon="mail-outline"
              editable={isConfigured && !submitting}
            />

            <AppTextInput
              label="Password"
              value={password}
              onChangeText={(value) => {
                setPassword(value);
                if (passwordError) setPasswordError(undefined);
              }}
              error={passwordError}
              placeholder="Enter your password"
              isPassword
              autoCapitalize="none"
              autoComplete="password"
              leftIcon="lock-closed-outline"
              editable={isConfigured && !submitting}
            />

            <View style={styles.forgotRow}>
              <Link href="/(auth)/forgot-password" asChild>
                <Pressable accessibilityRole="link" disabled={!isConfigured}>
                  <AppText
                    variant="caption"
                    style={{
                      color: isConfigured ? colors.primary : colors.textMuted,
                      fontWeight: '600',
                    }}>
                    Forgot password?
                  </AppText>
                </Pressable>
              </Link>
            </View>

            <Button
              label="Sign In"
              onPress={() => {
                void handleLogin();
              }}
              loading={submitting}
              disabled={!isConfigured}
              fullWidth
              size="lg"
            />
          </View>
        </Card>

        <View style={styles.footerRow}>
          <AppText variant="body" color="textSecondary">
            New to {APP_NAME}?
          </AppText>
          <Link href="/(auth)/register" asChild>
            <Pressable accessibilityRole="link" disabled={!isConfigured}>
              <AppText
                variant="bodyMedium"
                style={{
                  color: isConfigured ? colors.primary : colors.textMuted,
                  fontWeight: '700',
                }}>
                Create account
              </AppText>
            </Pressable>
          </Link>
        </View>
      </ScreenContainer>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.md,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  logoBadge: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeBtn: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: {
    gap: Spacing.base,
  },
  formHeader: {
    gap: Spacing.xxs,
  },
  forgotRow: {
    alignItems: 'flex-end',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingTop: Spacing.xs,
  },
});
