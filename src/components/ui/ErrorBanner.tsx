import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Radii, Spacing, useAppTheme } from '@/theme';

export interface ErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

/**
 * Helpful inline error surface with optional retry action.
 */
export function ErrorBanner({
  title = 'Something went wrong',
  message,
  onRetry,
}: ErrorBannerProps) {
  const { colors } = useAppTheme();

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        {
          backgroundColor: colors.dangerSoft,
          borderColor: colors.danger,
        },
      ]}>
      <Ionicons name="alert-circle-outline" size={20} color={colors.danger} />
      <View style={styles.textWrap}>
        <AppText variant="bodyMedium" style={{ color: colors.danger }}>
          {title}
        </AppText>
        <AppText variant="caption" style={{ color: colors.text }}>
          {message}
        </AppText>
      </View>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry"
          onPress={onRetry}
          style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.7 }]}>
          <AppText variant="label" style={{ color: colors.danger }}>
            Retry
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  retryBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
});
