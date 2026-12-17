import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Spacing } from '@/theme';

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
}

/**
 * Consistent top header across MoneyTrack screens.
 */
export function ScreenHeader({ title, subtitle, rightSlot }: ScreenHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={styles.titleBlock}>
        <AppText variant="title">{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" color="textSecondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {rightSlot ? <View style={styles.rightSlot}>{rightSlot}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingTop: Spacing.xs,
  },
  titleBlock: {
    flex: 1,
    gap: Spacing.xxs,
  },
  rightSlot: {
    flexShrink: 0,
  },
});
