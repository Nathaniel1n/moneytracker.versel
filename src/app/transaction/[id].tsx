import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TransactionForm } from '@/components/features/TransactionForm';
import {
  AppText,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  ScreenContainer,
} from '@/components/ui';
import { DEFAULT_CURRENCY_CODE } from '@/constants/app';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import { extractLocalDateKey, formatLocalTimeHm } from '@/finance/periods';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import { formatMinorUnits } from '@/utils/format';

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <AppText variant="caption" color="textSecondary">
        {label}
      </AppText>
      <AppText variant="bodyMedium">{value}</AppText>
    </View>
  );
}

/**
 * Transaction detail, edit, and confirmed deletion screen.
 */
export default function TransactionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const {
    accounts,
    categories,
    groups,
    transactions,
    editTransaction,
    removeTransaction,
  } = useFinance();
  const router = useRouter();

  const [isEditing, setIsEditing] = useState(false);
  const [confirmDeleteVisible, setConfirmDeleteVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | undefined>();

  const transaction = transactions.find((tx) => tx.id === id);

  if (!transaction) {
    return (
      <ScreenContainer bottomPadding={Spacing.xxl}>
        <EmptyState
          icon="receipt-outline"
          title="Transaction not found"
          description="This transaction may have been deleted."
          actionLabel="Go Back"
          onAction={() => router.back()}
        />
      </ScreenContainer>
    );
  }

  const account = accounts.find((acc) => acc.id === transaction.accountId);
  const transferAccount = accounts.find((acc) => acc.id === transaction.transferAccountId);
  const category = categories.find((cat) => cat.id === transaction.categoryId);
  const sharedGroup = transaction.groupId
    ? groups.find((grp) => grp.id === transaction.groupId)
    : undefined;
  const reportingCurrency = profile?.preferredCurrency ?? DEFAULT_CURRENCY_CODE;

  const isTransfer = transaction.transactionType === 'transfer';
  const isIncome = transaction.transactionType === 'income';
  const amountColor = isTransfer ? colors.transfer : isIncome ? colors.income : colors.expense;

  async function handleConfirmDelete() {
    if (!transaction) return;
    setDeleteError(undefined);
    setDeleting(true);
    try {
      const result = await removeTransaction(transaction.id);
      if (!result.ok) {
        setDeleteError(result.error ?? 'Unable to delete transaction.');
        setConfirmDeleteVisible(false);
        return;
      }
      setConfirmDeleteVisible(false);
      router.back();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <ScreenContainer bottomPadding={Spacing.xxl}>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => (isEditing ? setIsEditing(false) : router.back())}
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <AppText variant="title">{isEditing ? 'Edit Transaction' : 'Transaction'}</AppText>
          <AppText variant="caption" color="textSecondary">
            {extractLocalDateKey(transaction.occurredAt)} ·{' '}
            {formatLocalTimeHm(new Date(transaction.occurredAt))}
          </AppText>
        </View>
      </View>

      {deleteError ? <ErrorBanner title="Delete failed" message={deleteError} /> : null}

      {isEditing ? (
        <TransactionForm
          accounts={accounts}
          categories={categories}
          groups={groups}
          reportingCurrency={reportingCurrency}
          initialTransaction={transaction}
          submitLabel="Save Changes"
          onCancel={() => setIsEditing(false)}
          onSubmit={async (input) => {
            const result = await editTransaction(transaction.id, transaction.version, input);
            if (result.ok) {
              setIsEditing(false);
            }
            return result;
          }}
        />
      ) : (
        <>
          <Card padding="lg">
            <View style={styles.summaryTop}>
              <Badge
                label={transaction.transactionType.toUpperCase()}
                tone={isTransfer ? 'transfer' : isIncome ? 'income' : 'expense'}
              />
              {transaction.classification !== 'standard' ? (
                <Badge label={transaction.classification.replace('_', ' ')} tone="neutral" />
              ) : null}
            </View>

            <AppText variant="heading" style={styles.title}>
              {transaction.title}
            </AppText>

            <AppText variant="display" tabularNums style={{ color: amountColor }}>
              {isTransfer ? '' : isIncome ? '+' : '-'}
              {formatMinorUnits(transaction.amountMinor, transaction.currency)}
            </AppText>
          </Card>

          <Card padding="base">
            <View style={styles.detailsStack}>
              <DetailRow
                label={isTransfer ? 'Source Account' : 'Account'}
                value={account ? `${account.name} (${account.currency})` : 'Unknown account'}
              />
              {isTransfer ? (
                <DetailRow
                  label="Destination Account"
                  value={
                    transferAccount
                      ? `${transferAccount.name} (${transferAccount.currency})`
                      : 'Unknown account'
                  }
                />
              ) : (
                <DetailRow label="Category" value={category?.name ?? 'Uncategorized'} />
              )}
              <DetailRow label="Date" value={extractLocalDateKey(transaction.occurredAt)} />
              <DetailRow
                label="Time"
                value={formatLocalTimeHm(new Date(transaction.occurredAt))}
              />
              <DetailRow
                label="Privacy"
                value={sharedGroup ? `Shared with ${sharedGroup.name}` : 'Private (Only Me)'}
              />
              {transaction.currency !== transaction.reportingCurrency ? (
                <>
                  <DetailRow
                    label="Exchange Rate Snapshot"
                    value={`1 ${transaction.currency} = ${transaction.exchangeRate} ${transaction.reportingCurrency}`}
                  />
                  <DetailRow
                    label="Converted Reporting Amount"
                    value={formatMinorUnits(
                      transaction.convertedAmountMinor,
                      transaction.reportingCurrency,
                    )}
                  />
                  <DetailRow
                    label="Rate Timestamp"
                    value={`${extractLocalDateKey(transaction.exchangeRateAt)} ${formatLocalTimeHm(
                      new Date(transaction.exchangeRateAt),
                    )}`}
                  />
                </>
              ) : null}
              {isTransfer &&
              transaction.destinationAmountMinor !== null &&
              transaction.destinationCurrency &&
              transaction.destinationCurrency !== transaction.currency ? (
                <DetailRow
                  label="Destination Credited"
                  value={`${formatMinorUnits(
                    transaction.destinationAmountMinor,
                    transaction.destinationCurrency,
                  )} (rate ${transaction.transferExchangeRate ?? '1'})`}
                />
              ) : null}
              {transaction.principalMinor !== null ? (
                <DetailRow
                  label="Principal Portion"
                  value={formatMinorUnits(transaction.principalMinor, transaction.currency)}
                />
              ) : null}
              {transaction.interestMinor !== null ? (
                <DetailRow
                  label="Interest Portion"
                  value={formatMinorUnits(transaction.interestMinor, transaction.currency)}
                />
              ) : null}
              {transaction.notes ? <DetailRow label="Notes" value={transaction.notes} /> : null}
              {transaction.receiptUrl ? (
                <DetailRow label="Receipt / Attachment" value={transaction.receiptUrl} />
              ) : null}
            </View>
          </Card>

          <View style={styles.actionRow}>
            <Button
              label="Edit"
              variant="outline"
              icon="pencil-outline"
              onPress={() => setIsEditing(true)}
              style={styles.actionBtn}
            />
            <Button
              label="Delete"
              variant="danger"
              icon="trash-outline"
              onPress={() => setConfirmDeleteVisible(true)}
              style={styles.actionBtn}
            />
          </View>
        </>
      )}

      <ConfirmDialog
        visible={confirmDeleteVisible}
        title="Delete transaction?"
        message={`Deleting "${transaction.title}" will remove it from your history and automatically update your account balance(s).`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onCancel={() => setConfirmDeleteVisible(false)}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingTop: Spacing.xs,
  },
  backBtn: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  summaryTop: {
    flexDirection: 'row',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  title: {
    marginBottom: Spacing.xs,
  },
  detailsStack: {
    gap: Spacing.md,
  },
  detailRow: {
    gap: 2,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  actionBtn: {
    flex: 1,
  },
});
