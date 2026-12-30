import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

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
import { validateEmail } from '@/utils/authValidation';

const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Forgot password screen triggering Supabase's password reset email flow,
 * with clear recovery steps and optional 6-digit recovery code verification.
 */
export default function ForgotPasswordScreen() {
  const { colors } = useAppTheme();
  const { isConfigured, requestPasswordReset, verifyRecoveryCode } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [sentMessage, setSentMessage] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const [showCodeSection, setShowCodeSection] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [codeError, setCodeError] = useState<string | undefined>();
  const [verifyingCode, setVerifyingCode] = useState(false);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setTimeout(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  function handleGoBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(auth)/login');
    }
  }

  async function handleResetRequest() {
    setFormError(undefined);
    setSentMessage(undefined);

    const emailResult = validateEmail(email);
    setEmailError(emailResult.error);
    if (!emailResult.valid) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await requestPasswordReset(email);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      setSentMessage(result.message);
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyCode() {
    setFormError(undefined);
    setCodeError(undefined);

    const emailResult = validateEmail(email);
    setEmailError(emailResult.error);
    if (!emailResult.valid) {
      return;
    }

    if (recoveryCode.trim().length < 6) {
      setCodeError('Enter the recovery code from your email.');
      return;
    }

    setVerifyingCode(true);
    try {
      const result = await verifyRecoveryCode(email, recoveryCode);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      router.replace('/(auth)/reset-password');
    } finally {
      setVerifyingCode(false);
    }
  }

  return (
    <ScreenContainer bottomPadding={Spacing.xxl}>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to sign in"
          onPress={handleGoBack}
          style={[
            styles.backBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <AppText variant="title">Forgot Password</AppText>
          <AppText variant="caption" color="textSecondary">
            Recover access to your MoneyTrack account safely
          </AppText>
        </View>
      </View>

      <Card padding="lg">
        <View style={styles.form}>
          {formError ? <ErrorBanner title="Recovery issue" message={formError} /> : null}

          {sentMessage ? (
            <View
              style={[
                styles.successBox,
                { backgroundColor: colors.successSoft, borderColor: colors.success },
              ]}>
              <Ionicons name="mail-open-outline" size={20} color={colors.success} />
              <AppText variant="caption" style={styles.successText}>
                {sentMessage}
              </AppText>
            </View>
          ) : null}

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
            editable={isConfigured && !submitting && !verifyingCode}
          />

          <Button
            label={
              cooldownSeconds > 0
                ? `Resend Reset Link (${cooldownSeconds}s)`
                : sentMessage
                  ? 'Resend Reset Link'
                  : 'Send Reset Link'
            }
            onPress={() => {
              void handleResetRequest();
            }}
            loading={submitting}
            disabled={!isConfigured || cooldownSeconds > 0 || verifyingCode}
            fullWidth
            size="lg"
          />

          <View
            style={[
              styles.stepsBox,
              { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
            ]}>
            <AppText variant="label" color="text">
              How password recovery works
            </AppText>
            <AppText variant="caption" color="textSecondary">
              1. Enter the email address you registered with MoneyTrack.
            </AppText>
            <AppText variant="caption" color="textSecondary">
              2. Open the password reset email (check Spam or Junk too) and tap the link once.
            </AppText>
            <AppText variant="caption" color="textSecondary">
              3. MoneyTrack opens the Set New Password screen so you can pick a new password.
            </AppText>
          </View>

          <Button
            label={showCodeSection ? 'Hide Recovery Code Form' : 'Have a 6-digit recovery code?'}
            variant="ghost"
            onPress={() => {
              setShowCodeSection((prev) => !prev);
              setCodeError(undefined);
            }}
            fullWidth
          />

          {showCodeSection ? (
            <View
              style={[
                styles.codeBox,
                { borderColor: colors.border, backgroundColor: colors.surfaceMuted },
              ]}>
              <AppTextInput
                label="Recovery Code"
                value={recoveryCode}
                onChangeText={(value) => {
                  setRecoveryCode(value);
                  if (codeError) setCodeError(undefined);
                }}
                error={codeError}
                placeholder="Enter code from your email"
                autoCapitalize="none"
                leftIcon="key-outline"
                editable={isConfigured && !verifyingCode}
              />
              <Button
                label="Verify Code & Reset Password"
                variant="secondary"
                onPress={() => {
                  void handleVerifyCode();
                }}
                loading={verifyingCode}
                disabled={!isConfigured || submitting}
                fullWidth
              />
            </View>
          ) : null}
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
  },
  stepsBox: {
    gap: Spacing.xs,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  codeBox: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
});
