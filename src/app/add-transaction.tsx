import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TransactionForm } from '@/components/features/TransactionForm';
import { AppText, LoadingState, ScreenContainer } from '@/components/ui';
import { DEFAULT_CURRENCY_CODE } from '@/constants/app';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';

/**
 * Modal screen for recording a new income, expense, or transfer transaction.
 */
export default function AddTransactionModal() {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const { accounts, categories, groups, loading, addTransaction } = useFinance();
  const router = useRouter();
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();

  const reportingCurrency = profile?.preferredCurrency ?? DEFAULT_CURRENCY_CODE;

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']} bottomPadding={Spacing.xxl}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <AppText variant="title">New Transaction</AppText>
          <AppText variant="caption" color="textSecondary">
            Record income, expense, or account transfer
          </AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close new transaction screen"
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.closeButton,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: pressed ? 0.75 : 1,
            },
          ]}>
          <Ionicons name="close" size={20} color={colors.text} />
        </Pressable>
      </View>

      {loading && accounts.length === 0 ? (
        <LoadingState message="Loading accounts and categories..." />
      ) : (
        <TransactionForm
          accounts={accounts}
          categories={categories}
          groups={groups}
          defaultGroupId={typeof groupId === 'string' ? groupId : null}
          reportingCurrency={reportingCurrency}
          submitLabel="Save Transaction"
          onCancel={() => router.back()}
          onSubmit={async (input) => {
            const result = await addTransaction(input);
            if (result.ok) {
              router.back();
            }
            return result;
          }}
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingTop: Spacing.xs,
  },
  headerText: {
    flex: 1,
    gap: Spacing.xxs,
  },
  closeButton: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
