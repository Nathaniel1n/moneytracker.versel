import { Ionicons } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  AppTextInput,
  Button,
  Card,
  ErrorBanner,
  ScreenContainer,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import {
  validateEmail,
  validateFullName,
  validatePassword,
  validatePasswordConfirmation,
} from '@/utils/authValidation';

/**
 * Registration screen for creating a new Supabase user account.
 */
export default function RegisterScreen() {
  const { colors } = useAppTheme();
  const { isConfigured, signUp } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [nameError, setNameError] = useState<string | undefined>();
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [confirmError, setConfirmError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [successMessage, setSuccessMessage] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  async function handleRegister() {
    setFormError(undefined);
    setSuccessMessage(undefined);

    const nameResult = validateFullName(fullName);
    const emailResult = validateEmail(email);
    const passwordResult = validatePassword(password);
    const confirmResult = validatePasswordConfirmation(password, confirmPassword);

    setNameError(nameResult.error);
    setEmailError(emailResult.error);
    setPasswordError(passwordResult.error);
    setConfirmError(confirmResult.error);

    if (
      !nameResult.valid ||
      !emailResult.valid ||
      !passwordResult.valid ||
      !confirmResult.valid
    ) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUp(fullName, email, password);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      if (result.requiresEmailConfirmation) {
        setSuccessMessage(result.message);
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
        <View style={styles.headerRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to sign in"
            onPress={() => router.back()}
            style={[
              styles.backBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </Pressable>
          <View style={styles.headerText}>
            <AppText variant="title">Create Account</AppText>
            <AppText variant="caption" color="textSecondary">
              Start tracking your personal and household finances
            </AppText>
          </View>
        </View>

        <Card padding="lg">
          <View style={styles.form}>
            {formError ? <ErrorBanner title="Registration failed" message={formError} /> : null}

            {successMessage ? (
              <View
                style={[
                  styles.successBox,
                  { backgroundColor: colors.successSoft, borderColor: colors.success },
                ]}>
                <Ionicons name="checkmark-circle-outline" size={20} color={colors.success} />
                <View style={styles.successText}>
                  <AppText variant="bodyMedium" style={{ color: colors.success }}>
                    Verify your email
                  </AppText>
                  <AppText variant="caption">{successMessage}</AppText>
                </View>
              </View>
            ) : null}

            <AppTextInput
              label="Full Name"
              value={fullName}
              onChangeText={(value) => {
                setFullName(value);
                if (nameError) setNameError(undefined);
              }}
              error={nameError}
              placeholder="e.g. Ama Mensah"
              autoCapitalize="words"
              autoComplete="name"
              leftIcon="person-outline"
              editable={isConfigured && !submitting}
            />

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
              helperText="At least 8 characters including a letter and a number."
              placeholder="Create a strong password"
              isPassword
              autoCapitalize="none"
              autoComplete="new-password"
              leftIcon="lock-closed-outline"
              editable={isConfigured && !submitting}
            />

            <AppTextInput
              label="Confirm Password"
              value={confirmPassword}
              onChangeText={(value) => {
                setConfirmPassword(value);
                if (confirmError) setConfirmError(undefined);
              }}
              error={confirmError}
              placeholder="Re-enter your password"
              isPassword
              autoCapitalize="none"
              leftIcon="shield-checkmark-outline"
              editable={isConfigured && !submitting}
            />

            <Button
              label="Create Account"
              onPress={() => {
                void handleRegister();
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
            Already have an account?
          </AppText>
          <Link href="/(auth)/login" asChild>
            <Pressable accessibilityRole="link">
              <AppText variant="bodyMedium" style={{ color: colors.primary, fontWeight: '700' }}>
                Sign in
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingTop: Spacing.sm,
  },
  backBtn: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  form: {
    gap: Spacing.base,
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  successText: {
    flex: 1,
    gap: 2,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.xs,
  },
});
