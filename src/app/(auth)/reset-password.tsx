import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  AppTextInput,
  Button,
  Card,
  ErrorBanner,
  LoadingState,
  ScreenContainer,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { Radii, Spacing, useAppTheme } from '@/theme';
import {
  validateEmail,
  validatePassword,
  validatePasswordConfirmation,
} from '@/utils/authValidation';

/**
 * Password reset screen reached after opening a Supabase recovery email link
 * or verifying a 6-digit recovery code.
 */
export default function ResetPasswordScreen() {
  const { colors } = useAppTheme();
  const {
    updatePassword,
    verifyRecoveryCode,
    clearRecoveryMode,
    clearRecoveryError,
    status,
    verifyingRecovery,
    recoveryError,
  } = useAuth();
  const router = useRouter();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [confirmError, setConfirmError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [codeError, setCodeError] = useState<string | undefined>();
  const [verifyingCode, setVerifyingCode] = useState(false);

  async function handleUpdatePassword() {
    setFormError(undefined);
    const passwordResult = validatePassword(password);
    const confirmResult = validatePasswordConfirmation(password, confirmPassword);

    setPasswordError(passwordResult.error);
    setConfirmError(confirmResult.error);

    if (!passwordResult.valid || !confirmResult.valid) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await updatePassword(password);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      router.replace('/(tabs)');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyManualCode() {
    setFormError(undefined);
    clearRecoveryError();

    const emailResult = validateEmail(email);
    setEmailError(emailResult.error);
    const trimmedCode = code.trim();
    setCodeError(trimmedCode.length < 6 ? 'Enter the recovery code from your email.' : undefined);

    if (!emailResult.valid || trimmedCode.length < 6) {
      return;
    }

    setVerifyingCode(true);
    try {
      const result = await verifyRecoveryCode(email, trimmedCode);
      if (!result.ok) {
        setFormError(result.error);
      }
    } finally {
      setVerifyingCode(false);
    }
  }

  if (verifyingRecovery) {
    return (
      <ScreenContainer bottomPadding={Spacing.xxl}>
        <LoadingState message="Verifying your password reset link..." />
      </ScreenContainer>
    );
  }

  const hasVerifiedSession = status === 'authenticated';

  return (
    <ScreenContainer bottomPadding={Spacing.xxl}>
      <View style={styles.headerText}>
        <AppText variant="title">Set New Password</AppText>
        <AppText variant="caption" color="textSecondary">
          Choose a strong password for your MoneyTrack account
        </AppText>
      </View>

      <Card padding="lg">
        <View style={styles.form}>
          {formError ? <ErrorBanner title="Reset failed" message={formError} /> : null}
          {!formError && recoveryError ? (
            <ErrorBanner title="Reset link issue" message={recoveryError} />
          ) : null}

          {hasVerifiedSession ? (
            <>
              <View
                style={[
                  styles.verifiedBox,
                  { backgroundColor: colors.successSoft, borderColor: colors.success },
                ]}>
                <Ionicons name="checkmark-circle-outline" size={20} color={colors.success} />
                <AppText variant="caption" style={styles.verifiedText}>
                  Recovery session verified. Enter your new password below.
                </AppText>
              </View>

              <AppTextInput
                label="New Password"
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  if (passwordError) setPasswordError(undefined);
                }}
                error={passwordError}
                helperText="At least 8 characters including a letter and a number."
                placeholder="Enter new password"
                isPassword
                autoCapitalize="none"
                leftIcon="lock-closed-outline"
                editable={!submitting}
              />

              <AppTextInput
                label="Confirm New Password"
                value={confirmPassword}
                onChangeText={(value) => {
                  setConfirmPassword(value);
                  if (confirmError) setConfirmError(undefined);
                }}
                error={confirmError}
                placeholder="Re-enter new password"
                isPassword
                autoCapitalize="none"
                leftIcon="shield-checkmark-outline"
                editable={!submitting}
              />

              <Button
                label="Save New Password"
                onPress={() => {
                  void handleUpdatePassword();
                }}
                loading={submitting}
                fullWidth
                size="lg"
              />
            </>
          ) : (
            <>
              {!recoveryError ? (
                <ErrorBanner
                  title="Recovery session required"
                  message="Open the password reset link from your email, or verify using your email and recovery code below."
                />
              ) : null}

              <Button
                label="Request a New Reset Link"
                icon="mail-outline"
                onPress={() => {
                  clearRecoveryMode();
                  router.replace('/(auth)/forgot-password');
                }}
                fullWidth
                size="lg"
              />

              <View
                style={[
                  styles.codeBox,
                  { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                ]}>
                <AppText variant="label" color="text">
                  Or enter a recovery code
                </AppText>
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
                  leftIcon="mail-outline"
                  editable={!verifyingCode}
                />
                <AppTextInput
                  label="Recovery Code"
                  value={code}
                  onChangeText={(value) => {
                    setCode(value);
                    if (codeError) setCodeError(undefined);
                  }}
                  error={codeError}
                  placeholder="Enter code from email"
                  autoCapitalize="none"
                  leftIcon="key-outline"
                  editable={!verifyingCode}
                />
                <Button
                  label="Verify Code"
                  variant="secondary"
                  onPress={() => {
                    void handleVerifyManualCode();
                  }}
                  loading={verifyingCode}
                  fullWidth
                />
              </View>
            </>
          )}

          <Button
            label="Back to Sign In"
            variant="ghost"
            onPress={() => {
              clearRecoveryMode();
              router.replace('/(auth)/login');
            }}
            fullWidth
          />
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerText: {
    gap: 4,
    paddingTop: Spacing.sm,
  },
  form: {
    gap: Spacing.base,
  },
  verifiedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  verifiedText: {
    flex: 1,
  },
  codeBox: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
});
