import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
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

/**
 * Forgot password screen triggering Supabase's password reset email flow.
 */
export default function ForgotPasswordScreen() {
  const { colors } = useAppTheme();
  const { isConfigured, requestPasswordReset } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [sentMessage, setSentMessage] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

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
    } finally {
      setSubmitting(false);
    }
  }

  return (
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
          <AppText variant="title">Forgot Password</AppText>
          <AppText variant="caption" color="textSecondary">
            We will send a secure reset link to your email
          </AppText>
        </View>
      </View>

      <Card padding="lg">
        <View style={styles.form}>
          {formError ? <ErrorBanner title="Request failed" message={formError} /> : null}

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
            editable={isConfigured && !submitting}
          />

          <Button
            label="Send Reset Link"
            onPress={() => {
              void handleResetRequest();
            }}
            loading={submitting}
            disabled={!isConfigured}
            fullWidth
            size="lg"
          />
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
});
