import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Radii, Spacing, useAppTheme } from '@/theme';

export type BadgeTone = 'neutral' | 'primary' | 'income' | 'expense' | 'transfer' | 'warning';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
}

/**
 * Compact semantic status pill used for categories, sync status, and phase indicators.
 */
export function Badge({ label, tone = 'neutral', icon, style }: BadgeProps) {
  const { colors } = useAppTheme();

  const palette = (() => {
    switch (tone) {
      case 'primary':
        return { bg: colors.primarySoft, fg: colors.primary };
      case 'income':
        return { bg: colors.incomeSoft, fg: colors.income };
      case 'expense':
        return { bg: colors.expenseSoft, fg: colors.expense };
      case 'transfer':
        return { bg: colors.transferSoft, fg: colors.transfer };
      case 'warning':
        return { bg: colors.warningSoft, fg: colors.warning };
      case 'neutral':
      default:
        return { bg: colors.surfaceMuted, fg: colors.textSecondary };
    }
  })();

  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }, style]}>
      {icon ? <Ionicons name={icon} size={13} color={palette.fg} /> : null}
      <AppText variant="label" style={{ color: palette.fg }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs,
    borderRadius: Radii.pill,
  },
});
