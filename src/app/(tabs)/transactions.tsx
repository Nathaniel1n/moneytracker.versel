import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SyncStatusBanner } from '@/components/features/SyncStatusBanner';
import { TransactionListItem } from '@/components/features/TransactionListItem';
import { ScreenHeader } from '@/components/layout/ScreenHeader';
import {
  AppText,
  AppTextInput,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  ScreenContainer,
} from '@/components/ui';
import { useFinance } from '@/features/finance/FinanceContext';
import { filterAndSortTransactions } from '@/finance/ledger';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import type { TransactionFilterState, TransactionSortOption, TransactionType } from '@/types/finance';

const INITIAL_FILTERS: TransactionFilterState = {
  search: '',
  transactionType: 'all',
  categoryId: 'all',
  accountId: 'all',
  startDate: '',
  endDate: '',
  sortBy: 'date_desc',
};

const TYPE_FILTERS: readonly { key: 'all' | TransactionType; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'expense', label: 'Expenses' },
  { key: 'income', label: 'Income' },
  { key: 'transfer', label: 'Transfers' },
];

const SORT_OPTIONS: readonly { key: TransactionSortOption; label: string }[] = [
  { key: 'date_desc', label: 'Newest' },
  { key: 'date_asc', label: 'Oldest' },
  { key: 'amount_desc', label: 'Highest' },
  { key: 'amount_asc', label: 'Lowest' },
];

/**
 * Searchable, filterable, and sortable transaction history screen.
 */
export default function TransactionsScreen() {
  const { colors } = useAppTheme();
  const { accounts, categories, transactions, entitySyncStatus, loading, error, refreshAll } =
    useFinance();
  const router = useRouter();

  const [filters, setFilters] = useState<TransactionFilterState>(INITIAL_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filteredTransactions = useMemo(
    () => filterAndSortTransactions(transactions, filters),
    [transactions, filters],
  );

  const hasActiveFilters =
    filters.transactionType !== 'all' ||
    filters.categoryId !== 'all' ||
    filters.accountId !== 'all' ||
    filters.startDate.length > 0 ||
    filters.endDate.length > 0 ||
    filters.search.trim().length > 0;

  return (
    <ScreenContainer bottomPadding={160}>
      <ScreenHeader
        title="Transactions"
        subtitle={`${filteredTransactions.length} matching record(s)`}
        rightSlot={
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Import bank or mobile money SMS"
              onPress={() => router.push('/sms-import')}
              style={[
                styles.filterToggle,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}>
              <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.text} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle filters"
              onPress={() => setShowFilters((prev) => !prev)}
              style={[
                styles.filterToggle,
                {
                  backgroundColor: showFilters ? colors.primarySoft : colors.surface,
                  borderColor: showFilters ? colors.primary : colors.border,
                },
              ]}>
              <Ionicons
                name="options-outline"
                size={20}
                color={showFilters ? colors.primary : colors.text}
              />
            </Pressable>
          </View>
        }
      />

      {error ? (
        <ErrorBanner
          title="Could not load transactions"
          message={error}
          onRetry={() => {
            void refreshAll();
          }}
        />
      ) : null}

      <SyncStatusBanner />

      <AppTextInput
        label="Search"
        value={filters.search}
        onChangeText={(search) => setFilters((prev) => ({ ...prev, search }))}
        placeholder="Search by title or notes..."
        leftIcon="search-outline"
      />

      <View style={styles.pillRow}>
        {TYPE_FILTERS.map((opt) => {
          const selected = filters.transactionType === opt.key;
          return (
            <Pressable
              key={opt.key}
              onPress={() => setFilters((prev) => ({ ...prev, transactionType: opt.key }))}
              style={[
                styles.pill,
                {
                  backgroundColor: selected ? colors.primary : colors.surface,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}>
              <AppText
                variant="caption"
                style={{
                  color: selected ? colors.onPrimary : colors.textSecondary,
                  fontWeight: selected ? '700' : '500',
                }}>
                {opt.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {showFilters ? (
        <Card padding="base">
          <View style={styles.filterPanel}>
            <View style={styles.filterSection}>
              <AppText variant="label" color="textSecondary">
                SORT BY
              </AppText>
              <View style={styles.pillRow}>
                {SORT_OPTIONS.map((opt) => {
                  const selected = filters.sortBy === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => setFilters((prev) => ({ ...prev, sortBy: opt.key }))}
                      style={[
                        styles.pill,
                        {
                          backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                          borderColor: selected ? colors.primary : colors.border,
                        },
                      ]}>
                      <AppText
                        variant="caption"
                        style={{
                          color: selected ? colors.primary : colors.text,
                          fontWeight: selected ? '700' : '500',
                        }}>
                        {opt.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {accounts.length > 0 ? (
              <View style={styles.filterSection}>
                <AppText variant="label" color="textSecondary">
                  ACCOUNT
                </AppText>
                <View style={styles.pillRow}>
                  <Pressable
                    onPress={() => setFilters((prev) => ({ ...prev, accountId: 'all' }))}
                    style={[
                      styles.pill,
                      {
                        backgroundColor:
                          filters.accountId === 'all' ? colors.primarySoft : colors.surfaceMuted,
                        borderColor:
                          filters.accountId === 'all' ? colors.primary : colors.border,
                      },
                    ]}>
                    <AppText variant="caption">All Accounts</AppText>
                  </Pressable>
                  {accounts.map((acc) => {
                    const selected = filters.accountId === acc.id;
                    return (
                      <Pressable
                        key={acc.id}
                        onPress={() => setFilters((prev) => ({ ...prev, accountId: acc.id }))}
                        style={[
                          styles.pill,
                          {
                            backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                            borderColor: selected ? colors.primary : colors.border,
                          },
                        ]}>
                        <AppText variant="caption">{acc.name}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {categories.length > 0 ? (
              <View style={styles.filterSection}>
                <AppText variant="label" color="textSecondary">
                  CATEGORY
                </AppText>
                <View style={styles.pillRow}>
                  <Pressable
                    onPress={() => setFilters((prev) => ({ ...prev, categoryId: 'all' }))}
                    style={[
                      styles.pill,
                      {
                        backgroundColor:
                          filters.categoryId === 'all' ? colors.primarySoft : colors.surfaceMuted,
                        borderColor:
                          filters.categoryId === 'all' ? colors.primary : colors.border,
                      },
                    ]}>
                    <AppText variant="caption">All Categories</AppText>
                  </Pressable>
                  {categories.map((cat) => {
                    const selected = filters.categoryId === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setFilters((prev) => ({ ...prev, categoryId: cat.id }))}
                        style={[
                          styles.pill,
                          {
                            backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                            borderColor: selected ? colors.primary : colors.border,
                          },
                        ]}>
                        <AppText variant="caption">{cat.name}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View style={styles.dateGrid}>
              <View style={styles.dateCol}>
                <SyncStatusBanner />

      <AppTextInput
                  label="From (YYYY-MM-DD)"
                  value={filters.startDate}
                  onChangeText={(startDate) => setFilters((prev) => ({ ...prev, startDate }))}
                  placeholder="2026-01-01"
                />
              </View>
              <View style={styles.dateCol}>
                <SyncStatusBanner />

      <AppTextInput
                  label="To (YYYY-MM-DD)"
                  value={filters.endDate}
                  onChangeText={(endDate) => setFilters((prev) => ({ ...prev, endDate }))}
                  placeholder="2026-12-31"
                />
              </View>
            </View>

            {hasActiveFilters ? (
              <Button
                label="Reset Filters"
                variant="outline"
                onPress={() => setFilters(INITIAL_FILTERS)}
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      {loading && transactions.length === 0 ? (
        <LoadingState message="Loading transactions..." />
      ) : filteredTransactions.length === 0 ? (
        <EmptyState
          icon="receipt-outline"
          title={transactions.length === 0 ? 'No transactions recorded' : 'No matching transactions'}
          description={
            transactions.length === 0
              ? 'Record your income, expenses, and transfers to see your complete history here.'
              : 'Try adjusting your search or filter criteria.'
          }
          actionLabel={transactions.length === 0 ? 'Add Transaction' : 'Clear Filters'}
          actionIcon={transactions.length === 0 ? 'add-outline' : 'refresh-outline'}
          onAction={() => {
            if (transactions.length === 0) {
              router.push('/add-transaction');
            } else {
              setFilters(INITIAL_FILTERS);
            }
          }}
        />
      ) : (
        <View style={styles.list}>
          {filteredTransactions.map((tx) => (
            <TransactionListItem
              key={tx.id}
              transaction={tx}
              account={accountMap.get(tx.accountId)}
              transferAccount={
                tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
              }
              category={tx.categoryId ? categoryMap.get(tx.categoryId) : undefined}
              syncStatus={entitySyncStatus[tx.id]}
              onPress={() => router.push(`/transaction/${tx.id}`)}
            />
          ))}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  filterToggle: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  pill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  filterPanel: {
    gap: Spacing.md,
  },
  filterSection: {
    gap: Spacing.xs,
  },
  dateGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  dateCol: {
    flex: 1,
  },
  list: {
    gap: Spacing.sm,
  },
});
