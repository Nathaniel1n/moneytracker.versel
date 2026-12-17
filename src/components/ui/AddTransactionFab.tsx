import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';

export interface AddTransactionFabProps {
  onPress: () => void;
  compact?: boolean;
}

/**
 * Clearly visible primary action button for recording a new transaction.
 */
export function AddTransactionFab({ onPress, compact = false }: AddTransactionFabProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const bottomOffset = (Layout.tabBarHeight ?? 64) + insets.bottom + Spacing.base;

  return (
    <Pressable
      testID="add-transaction-fab"
      accessibilityRole="button"
      accessibilityLabel="Add new transaction"
      onPress={onPress}
      style={({ pressed }) => [
        styles.fab,
        compact ? styles.compact : styles.extended,
        {
          bottom: bottomOffset,
          backgroundColor: pressed ? colors.primaryPressed : colors.primary,
        },
      ]}>
      <Ionicons name="add" size={24} color={colors.onPrimary} />
      {!compact ? (
        <AppText variant="bodyMedium" style={[styles.label, { color: colors.onPrimary }]}>
          Add Transaction
        </AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: Spacing.base,
    height: Layout.fabSize,
    borderRadius: Radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.2,
        shadowRadius: 12,
      },
      android: {
        elevation: 6,
      },
      default: {},
    }),
  },
  extended: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.xs,
  },
  compact: {
    width: Layout.fabSize,
  },
  label: {
    fontWeight: '700',
  },
});
