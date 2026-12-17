import React from 'react';
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';

import { Radii, Spacing, useAppTheme } from '@/theme';

export interface CardProps extends ViewProps {
  variant?: 'default' | 'muted' | 'outlined';
  padding?: keyof typeof Spacing;
}

/**
 * Modern rounded surface card used across dashboards, lists, and settings.
 */
export function Card({
  style,
  variant = 'default',
  padding = 'base',
  children,
  ...rest
}: CardProps) {
  const { colors, isDark } = useAppTheme();

  const backgroundColor =
    variant === 'muted' ? colors.surfaceMuted : colors.surface;
  const borderColor = variant === 'outlined' ? colors.borderStrong : colors.border;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor,
          borderColor,
          padding: Spacing[padding],
        },
        !isDark && variant === 'default' && styles.lightShadow,
        style,
      ]}
      {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.lg,
    borderWidth: 1,
  },
  lightShadow: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.04,
      shadowRadius: 8,
    },
    android: {
      elevation: 1,
    },
    default: {},
  }),
});
