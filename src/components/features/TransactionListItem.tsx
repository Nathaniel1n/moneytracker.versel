import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Badge } from '@/components/ui';
import { extractLocalDateKey } from '@/finance/periods';
import { Radii, Spacing, useAppTheme } from '@/theme';
import type { Account, Category, Transaction } from '@/types/finance';
import type { SyncStatus } from '@/types/sync';
import { formatMinorUnits } from '@/utils/format';

export interface TransactionListItemProps {
  transaction: Transaction;
  account?: Account;
  transferAccount?: Account;
  category?: Category;
  syncStatus?: SyncStatus;
  onPress: () => void;
}

const CLASSIFICATION_LABELS: Record<string, string> = {
  refund: 'Refund',
  loan_repayment: 'Loan',
  borrowed: 'Borrowed',
  savings_transfer: 'Savings',
};

/**
 * Displays a single transaction row with category icon, account context, and signed tabular amount.
 */
export function TransactionListItem({
  transaction,
  account,
  transferAccount,
  category,
  syncStatus,
  onPress,
}: TransactionListItemProps) {
  const { colors } = useAppTheme();

  const isTransfer = transaction.transactionType === 'transfer';
  const isIncome = transaction.transactionType === 'income';

  const amountColor = isTransfer
    ? colors.transfer
    : isIncome
      ? colors.income
      : colors.expense;

  const signedPrefix = isTransfer ? '' : isIncome ? '+' : '-';
  const formattedAmount = `${signedPrefix}${formatMinorUnits(
    transaction.amountMinor,
    transaction.currency,
  )}`;

  const showConvertedReporting =
    !isTransfer &&
    transaction.currency !== transaction.reportingCurrency &&
    transaction.convertedAmountMinor > 0;

  const showCrossCurrencyTransfer =
    isTransfer &&
    transaction.destinationAmountMinor !== null &&
    transaction.destinationCurrency !== null &&
    transaction.destinationCurrency !== transaction.currency;

  const iconName = (
    isTransfer ? 'swap-horizontal-outline' : category?.icon ?? 'pricetag-outline'
  ) as keyof typeof Ionicons.glyphMap;

  const iconBg = isTransfer
    ? colors.transferSoft
    : isIncome
      ? colors.incomeSoft
      : colors.expenseSoft;

  const iconTint = isTransfer ? colors.transfer : category?.color ?? amountColor;

  const accountSubtitle = isTransfer
    ? `${account?.name ?? 'Account'} → ${transferAccount?.name ?? 'Account'}`
    : `${category?.name ?? 'Uncategorized'} · ${account?.name ?? 'Account'}`;

  const classificationLabel = CLASSIFICATION_LABELS[transaction.classification];

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${transaction.title}, ${formattedAmount}`}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}>
      <View style={[styles.iconBox, { backgroundColor: iconBg }]}>
        <Ionicons name={iconName} size={20} color={iconTint} />
      </View>

      <View style={styles.main}>
        <View style={styles.titleRow}>
          <AppText variant="bodyMedium" numberOfLines={1} style={styles.title}>
            {transaction.title}
          </AppText>
          {classificationLabel ? (
            <Badge
              label={classificationLabel}
              tone={transaction.classification === 'refund' ? 'income' : 'neutral'}
            />
          ) : null}
        </View>
        <AppText variant="caption" color="textSecondary" numberOfLines={1}>
          {accountSubtitle}
        </AppText>
      </View>

      <View style={styles.amountCol}>
        <AppText variant="bodyMedium" tabularNums style={{ color: amountColor, fontWeight: '700' }}>
          {formattedAmount}
        </AppText>
        {showConvertedReporting ? (
          <AppText variant="caption" tabularNums color="textSecondary">
            ≈ {formatMinorUnits(transaction.convertedAmountMinor, transaction.reportingCurrency)}
          </AppText>
        ) : showCrossCurrencyTransfer && transaction.destinationAmountMinor !== null && transaction.destinationCurrency ? (
          <AppText variant="caption" tabularNums color="textSecondary">
            → {formatMinorUnits(transaction.destinationAmountMinor, transaction.destinationCurrency)}
          </AppText>
        ) : null}
        <View style={styles.dateRow}>
          {syncStatus === 'pending' ? (
            <Ionicons name="cloud-upload-outline" size={12} color={colors.warning} />
          ) : syncStatus === 'failed' ? (
            <Ionicons name="alert-circle-outline" size={12} color={colors.danger} />
          ) : null}
          <AppText variant="caption" color="textMuted">
            {extractLocalDateKey(transaction.occurredAt)}
          </AppText>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  main: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  title: {
    flexShrink: 1,
  },
  amountCol: {
    alignItems: 'flex-end',
    gap: 2,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});
