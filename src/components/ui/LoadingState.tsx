import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Spacing, useAppTheme } from '@/theme';

export interface LoadingStateProps {
  message?: string;
}

/**
 * Centered loading indicator with descriptive status text.
 */
export function LoadingState({ message = 'Loading financial data...' }: LoadingStateProps) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.container} accessibilityRole="progressbar" accessibilityLabel={message}>
      <ActivityIndicator size="large" color={colors.primary} />
      <AppText variant="caption" color="textSecondary">
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: Spacing.xxl,
    paddingHorizontal: Spacing.base,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
  },
});
