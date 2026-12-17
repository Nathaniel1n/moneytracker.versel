import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Radii, Spacing, useAppTheme } from '@/theme';

export interface EmptyStateProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  actionLabel?: string;
  actionIcon?: keyof typeof Ionicons.glyphMap;
  onAction?: () => void;
  actionDisabled?: boolean;
}

/**
 * Consistent empty state shown when a user has no records or a section is awaiting data.
 */
export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionIcon,
  onAction,
  actionDisabled = false,
}: EmptyStateProps) {
  const { colors } = useAppTheme();

  return (
    <Card style={styles.container} padding="xl">
      <View style={[styles.iconCircle, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>

      <AppText variant="heading" style={styles.title}>
        {title}
      </AppText>

      <AppText variant="body" color="textSecondary" style={styles.description}>
        {description}
      </AppText>

      {actionLabel && onAction ? (
        <View style={styles.actionWrap}>
          <Button
            label={actionLabel}
            icon={actionIcon}
            onPress={onAction}
            disabled={actionDisabled}
          />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  title: {
    textAlign: 'center',
  },
  description: {
    textAlign: 'center',
    maxWidth: 340,
  },
  actionWrap: {
    marginTop: Spacing.sm,
  },
});
