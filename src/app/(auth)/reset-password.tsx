import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  AppTextInput,
  Button,
  Card,
  ErrorBanner,
  ScreenContainer,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { Spacing } from '@/theme';
import { validatePassword, validatePasswordConfirmation } from '@/utils/authValidation';

/**
 * Password reset screen reached after opening a Supabase recovery deep link.
 */
export default function ResetPasswordScreen() {
  const { updatePassword, clearRecoveryMode, status } = useAuth();
  const router = useRouter();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [confirmError, setConfirmError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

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

          {status !== 'authenticated' ? (
            <ErrorBanner
              title="Recovery session required"
              message="Open the password reset link from your email to verify this session."
            />
          ) : null}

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
            editable={status === 'authenticated' && !submitting}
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
            editable={status === 'authenticated' && !submitting}
          />

          <Button
            label="Save New Password"
            onPress={() => {
              void handleUpdatePassword();
            }}
            loading={submitting}
            disabled={status !== 'authenticated'}
            fullWidth
            size="lg"
          />

          <Button
            label="Cancel"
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
});
