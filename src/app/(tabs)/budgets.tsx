import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BudgetsSection } from '@/components/features/BudgetsSection';
import { SavingsGoalsSection } from '@/components/features/SavingsGoalsSection';
import { ScreenHeader } from '@/components/layout/ScreenHeader';
import { AppText, ErrorBanner, LoadingState, ScreenContainer } from '@/components/ui';
import { useFinance } from '@/features/finance/FinanceContext';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';

type TabMode = 'budgets' | 'savings';

/**
 * Budgets & Savings Goals screen (Phase 5).
 */
export default function BudgetsScreen() {
  const { colors } = useAppTheme();
  const { loading, error, refreshAll } = useFinance();
  const [mode, setMode] = useState<TabMode>('budgets');

  return (
    <ScreenContainer bottomPadding={160}>
      <ScreenHeader
        title="Budgets & Goals"
        subtitle="Monthly spending caps and savings targets"
      />

      {error ? (
        <ErrorBanner
          title="Could not load budgets"
          message={error}
          onRetry={() => {
            void refreshAll();
          }}
        />
      ) : null}

      <View
        style={[
          styles.segmented,
          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
        ]}>
        {(
          [
            { key: 'budgets', label: 'Monthly Budgets' },
            { key: 'savings', label: 'Savings Goals' },
          ] as const
        ).map((tab) => {
          const selected = mode === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setMode(tab.key)}
              style={[
                styles.segment,
                selected && { backgroundColor: colors.surface, borderColor: colors.borderStrong },
              ]}>
              <AppText
                variant="bodyMedium"
                style={{
                  color: selected ? colors.text : colors.textSecondary,
                  fontWeight: selected ? '700' : '500',
                }}>
                {tab.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <LoadingState message="Loading budgets and savings goals..." />
      ) : mode === 'budgets' ? (
        <BudgetsSection />
      ) : (
        <SavingsGoalsSection />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    padding: Spacing.xs,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  segment: {
    flex: 1,
    minHeight: Layout.minTouchTarget - 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
});
