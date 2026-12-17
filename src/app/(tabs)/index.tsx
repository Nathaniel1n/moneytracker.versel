import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SyncStatusBanner } from '@/components/features/SyncStatusBanner';
import { TransactionListItem } from '@/components/features/TransactionListItem';
import { ScreenHeader } from '@/components/layout/ScreenHeader';
import {
  AccountLogo,
  AppText,
  AppTextInput,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  ScreenContainer,
} from '@/components/ui';
import { APP_NAME, APP_TAGLINE, DEFAULT_CURRENCY_CODE, SUPPORTED_CURRENCIES } from '@/constants/app';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import { usePreferences } from '@/features/settings/PreferencesContext';
import {
  computeBudgetProgressList,
  computeMonthlyBudgetTotals,
  formatMonthKey,
} from '@/finance/budgets';
import { computePeriodFinancialSummary } from '@/finance/ledger';
import { formatLocalIsoDate, getPeriodDateRange } from '@/finance/periods';
import { listUpcomingRecurringRules } from '@/finance/recurring';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import type { ReportingPeriodKey } from '@/types/finance';
import { formatMinorUnits } from '@/utils/format';

const PERIODS: readonly { key: ReportingPeriodKey; label: string }[] = [
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'year', label: 'This Year' },
  { key: 'custom', label: 'Custom' },
];

/**
 * MoneyTrack Home Dashboard backed by real stored accounts and transactions.
 */
export default function HomeScreen() {
  const { colors, isDark, toggleTheme } = useAppTheme();
  const { profile } = useAuth();
  const { hideBalances } = usePreferences();
  const {
    accounts,
    categories,
    transactions,
    budgets,
    recurringRules,
    entitySyncStatus,
    loading,
    error,
    refreshAll,
  } = useFinance();
  const router = useRouter();

  const [selectedPeriod, setSelectedPeriod] = useState<ReportingPeriodKey>('month');
  const [selectedCurrencyOverride, setSelectedCurrencyOverride] = useState<string | null>(null);
  const [showCurrencyPicker, setShowCurrencyPicker] = useState(false);
  const [customStart, setCustomStart] = useState(() => {
    const now = new Date();
    return formatLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [customEnd, setCustomEnd] = useState(() => formatLocalIsoDate(new Date()));

  const reportingCurrency =
    selectedCurrencyOverride ?? profile?.preferredCurrency ?? DEFAULT_CURRENCY_CODE;
  const greetingSubtitle = profile?.fullName
    ? `Welcome back, ${profile.fullName.split(' ')[0]}`
    : APP_TAGLINE;

  const activeRange = useMemo(
    () => getPeriodDateRange(selectedPeriod, new Date(), customStart, customEnd),
    [selectedPeriod, customStart, customEnd],
  );

  const currentMonthRange = useMemo(() => getPeriodDateRange('month', new Date()), []);

  const periodSummary = useMemo(
    () =>
      computePeriodFinancialSummary(
        transactions,
        accounts,
        categories,
        activeRange,
        reportingCurrency,
      ),
    [transactions, accounts, categories, activeRange, reportingCurrency],
  );

  const currentMonthSummary = useMemo(
    () =>
      computePeriodFinancialSummary(
        transactions,
        accounts,
        categories,
        currentMonthRange,
        reportingCurrency,
      ),
    [transactions, accounts, categories, currentMonthRange, reportingCurrency],
  );

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const currentMonthKey = useMemo(() => formatMonthKey(), []);
  const budgetProgressItems = useMemo(
    () => computeBudgetProgressList(budgets, transactions, categories, currentMonthKey),
    [budgets, transactions, categories, currentMonthKey],
  );
  const monthlyBudgetTotals = useMemo(
    () => computeMonthlyBudgetTotals(budgetProgressItems, currentMonthKey, reportingCurrency),
    [budgetProgressItems, currentMonthKey, reportingCurrency],
  );

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.isArchived), [accounts]);
  const recentTransactions = useMemo(() => transactions.slice(0, 5), [transactions]);
  const upcomingRecurring = useMemo(
    () => listUpcomingRecurringRules(recurringRules, formatLocalIsoDate(new Date()), 30),
    [recurringRules],
  );
  const maskText = (formatted: string) => (hideBalances ? '••••••' : formatted);

  return (
    <ScreenContainer bottomPadding={160}>
      <ScreenHeader
        title={APP_NAME}
        subtitle={greetingSubtitle}
        rightSlot={
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Import bank or mobile money SMS"
              onPress={() => router.push('/sms-import')}
              style={[
                styles.iconButton,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.text} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Manage accounts"
              onPress={() => router.push('/accounts')}
              style={[
                styles.iconButton,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <Ionicons name="wallet-outline" size={20} color={colors.text} />
            </Pressable>
            <Pressable
              testID="quick-theme-toggle"
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              onPress={() => {
                void toggleTheme();
              }}
              style={[
                styles.iconButton,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <Ionicons
                name={isDark ? 'sunny-outline' : 'moon-outline'}
                size={20}
                color={colors.text}
              />
            </Pressable>
          </View>
        }
      />

      {error ? (
        <ErrorBanner
          title="Could not load dashboard"
          message={error}
          onRetry={() => {
            void refreshAll();
          }}
        />
      ) : null}

      <SyncStatusBanner />

      <View style={styles.periodRow} accessibilityRole="tablist">
        {PERIODS.map((period) => {
          const isSelected = selectedPeriod === period.key;
          return (
            <Pressable
              key={period.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              onPress={() => setSelectedPeriod(period.key)}
              style={({ pressed }) => [
                styles.periodPill,
                {
                  backgroundColor: isSelected ? colors.primary : colors.surface,
                  borderColor: isSelected ? colors.primary : colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <AppText
                variant="caption"
                style={{
                  color: isSelected ? colors.onPrimary : colors.textSecondary,
                  fontWeight: isSelected ? '700' : '500',
                }}>
                {period.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {selectedPeriod === 'custom' ? (
        <Card padding="md">
          <View style={styles.customDateRow}>
            <View style={styles.customDateCol}>
              <AppTextInput
                label="From (YYYY-MM-DD)"
                value={customStart}
                onChangeText={setCustomStart}
                placeholder="2026-12-01"
              />
            </View>
            <View style={styles.customDateCol}>
              <AppTextInput
                label="To (YYYY-MM-DD)"
                value={customEnd}
                onChangeText={setCustomEnd}
                placeholder="2026-12-31"
              />
            </View>
          </View>
        </Card>
      ) : null}

      {loading && accounts.length === 0 && transactions.length === 0 ? (
        <LoadingState message="Loading your financial summary..." />
      ) : (
        <>
          <Card padding="lg">
            <View style={styles.balanceHeader}>
              <AppText variant="caption" color="textSecondary">
                Net Balance · {activeRange.label}
              </AppText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Switch reporting currency view"
                onPress={() => setShowCurrencyPicker((prev) => !prev)}>
                <Badge label={`${reportingCurrency} ▾`} tone="primary" />
              </Pressable>
            </View>

            {showCurrencyPicker ? (
              <View style={styles.currencyRow}>
                {SUPPORTED_CURRENCIES.map((cur) => {
                  const selected = reportingCurrency === cur.code;
                  return (
                    <Pressable
                      key={cur.code}
                      onPress={() => {
                        setSelectedCurrencyOverride(cur.code);
                        setShowCurrencyPicker(false);
                      }}
                      style={[
                        styles.currencyChip,
                        {
                          backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                          borderColor: selected ? colors.primary : colors.border,
                        },
                      ]}>
                      <AppText
                        variant="caption"
                        style={{
                          color: selected ? colors.primary : colors.textSecondary,
                          fontWeight: selected ? '700' : '500',
                        }}>
                        {cur.code}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <AppText variant="display" tabularNums style={styles.balanceAmount}>
              {maskText(formatMinorUnits(periodSummary.netBalanceMinor, reportingCurrency))}
            </AppText>

            {periodSummary.otherAccountBalances.length > 0 ? (
              <AppText variant="caption" color="textMuted" style={styles.mixedNotice}>
                Other currencies:{' '}
                {periodSummary.otherAccountBalances
                  .map((b) => formatMinorUnits(b.balanceMinor, b.currency))
                  .join(' · ')}
              </AppText>
            ) : null}

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <View style={styles.summaryGrid}>
              <View style={[styles.metricBox, { backgroundColor: colors.incomeSoft }]}>
                <View style={styles.metricLabelRow}>
                  <Ionicons name="arrow-down-circle-outline" size={16} color={colors.income} />
                  <AppText variant="label" style={{ color: colors.income }}>
                    INCOME
                  </AppText>
                </View>
                <AppText variant="heading" tabularNums style={{ color: colors.income }}>
                  {formatMinorUnits(periodSummary.totalIncomeMinor, reportingCurrency)}
                </AppText>
              </View>

              <View style={[styles.metricBox, { backgroundColor: colors.expenseSoft }]}>
                <View style={styles.metricLabelRow}>
                  <Ionicons name="arrow-up-circle-outline" size={16} color={colors.expense} />
                  <AppText variant="label" style={{ color: colors.expense }}>
                    EXPENSES
                  </AppText>
                </View>
                <AppText variant="heading" tabularNums style={{ color: colors.expense }}>
                  {formatMinorUnits(periodSummary.totalExpensesMinor, reportingCurrency)}
                </AppText>
              </View>
            </View>

            <View style={[styles.monthSpendRow, { borderTopColor: colors.border }]}>
              <AppText variant="caption" color="textSecondary">
                Current month spending
              </AppText>
              <AppText variant="bodyMedium" tabularNums>
                {formatMinorUnits(currentMonthSummary.totalExpensesMinor, reportingCurrency)}
              </AppText>
            </View>

            {periodSummary.totalRefundsMinor > 0 ? (
              <View style={styles.refundRow}>
                <AppText variant="caption" color="textSecondary">
                  Refunds applied to period spending
                </AppText>
                <AppText variant="caption" tabularNums style={{ color: colors.income }}>
                  -{formatMinorUnits(periodSummary.totalRefundsMinor, reportingCurrency)}
                </AppText>
              </View>
            ) : null}

            {periodSummary.unconvertedTransactionCurrencies.length > 0 ? (
              <AppText variant="caption" color="warning" style={styles.mixedNotice}>
                Excludes {periodSummary.unconvertedTransactionCurrencies.join(', ')} transaction(s)
                without a {reportingCurrency} exchange-rate snapshot.
              </AppText>
            ) : null}
          </Card>

          <Card padding="base">
            <View style={styles.sectionHeader}>
              <AppText variant="heading">Accounts</AppText>
              <Button
                label="Manage"
                variant="ghost"
                onPress={() => router.push('/accounts')}
              />
            </View>
            {activeAccounts.length === 0 ? (
              <EmptyState
                icon="wallet-outline"
                title="No accounts added yet"
                description="Add your cash, bank, mobile money, or savings accounts to begin tracking balances."
                actionLabel="Add Account"
                actionIcon="add-outline"
                onAction={() => router.push('/accounts')}
              />
            ) : (
              <View style={styles.accountsList}>
                {activeAccounts.map((acc) => (
                  <View
                    key={acc.id}
                    style={[styles.accountPillRow, { borderColor: colors.border }]}>
                    <View style={styles.accountIdentity}>
                      <AccountLogo
                        accountType={acc.accountType}
                        institutionCode={acc.institutionCode}
                        institutionName={acc.institutionName}
                        logoUrl={acc.logoUrl}
                        size={30}
                      />
                      <AppText variant="bodyMedium" numberOfLines={1} style={styles.accountName}>
                        {acc.name}
                      </AppText>
                    </View>
                    <AppText variant="bodyMedium" tabularNums style={{ fontWeight: '700' }}>
                      {maskText(formatMinorUnits(acc.currentBalanceMinor, acc.currency))}
                    </AppText>
                  </View>
                ))}
              </View>
            )}
          </Card>

          {budgetProgressItems.length > 0 && monthlyBudgetTotals.totalLimitMinor > 0 ? (
            <Card padding="base">
              <View style={styles.sectionHeader}>
                <AppText variant="heading">Budget Progress</AppText>
                <Button
                  label="Manage"
                  variant="ghost"
                  onPress={() => router.push('/(tabs)/budgets')}
                />
              </View>
              <View style={styles.budgetRow}>
                <AppText variant="caption" tabularNums color="textSecondary">
                  {formatMinorUnits(monthlyBudgetTotals.totalSpentMinor, reportingCurrency)} of{' '}
                  {formatMinorUnits(monthlyBudgetTotals.totalLimitMinor, reportingCurrency)}
                </AppText>
                <Badge
                  label={`${monthlyBudgetTotals.percentageUsed}%`}
                  tone={
                    monthlyBudgetTotals.exceededCount > 0
                      ? 'expense'
                      : monthlyBudgetTotals.warningCount > 0
                        ? 'warning'
                        : 'primary'
                  }
                />
              </View>
              <View style={[styles.progressTrack, { backgroundColor: colors.surfaceMuted }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor:
                        monthlyBudgetTotals.percentageUsed >= 100
                          ? colors.danger
                          : monthlyBudgetTotals.percentageUsed >= 80
                            ? colors.warning
                            : colors.primary,
                      width: `${Math.min(100, Math.max(0, monthlyBudgetTotals.percentageUsed))}%`,
                    },
                  ]}
                />
              </View>
            </Card>
          ) : null}

          {upcomingRecurring.length > 0 ? (
            <Card padding="base">
              <View style={styles.sectionHeader}>
                <AppText variant="heading">Upcoming Recurring</AppText>
                <Button
                  label="Manage"
                  variant="ghost"
                  onPress={() => router.push('/recurring')}
                />
              </View>
              <View style={styles.accountsList}>
                {upcomingRecurring.slice(0, 4).map((rule) => (
                  <View
                    key={rule.id}
                    style={[styles.accountPillRow, { borderColor: colors.border }]}>
                    <View style={styles.accountName}>
                      <AppText variant="bodyMedium" numberOfLines={1}>
                        {rule.title}
                      </AppText>
                      <AppText variant="caption" color="textSecondary">
                        Due {rule.nextRunDate} · {rule.frequency}
                      </AppText>
                    </View>
                    <AppText
                      variant="bodyMedium"
                      tabularNums
                      style={{
                        color:
                          rule.transactionType === 'income' ? colors.income : colors.expense,
                        fontWeight: '700',
                      }}>
                      {rule.transactionType === 'income' ? '+' : '-'}
                      {formatMinorUnits(rule.amountMinor, rule.currency)}
                    </AppText>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          {transactions.length === 0 ? (
            <EmptyState
              icon="receipt-outline"
              title="No transactions yet"
              description="Record your first income, expense, or account transfer to see spending breakdowns and cash flow."
              actionLabel={
                activeAccounts.length === 0 ? 'Create Account First' : 'Add First Transaction'
              }
              actionIcon="add-circle-outline"
              onAction={() =>
                router.push(activeAccounts.length === 0 ? '/accounts' : '/add-transaction')
              }
            />
          ) : (
            <>
              <Card padding="base">
                <View style={styles.sectionHeader}>
                  <AppText variant="heading">Spending by Category</AppText>
                  <Button
                    label="Categories"
                    variant="ghost"
                    onPress={() => router.push('/categories')}
                  />
                </View>

                {periodSummary.categoryBreakdown.length === 0 ? (
                  <AppText variant="caption" color="textSecondary">
                    No net expenses recorded for {activeRange.label}.
                  </AppText>
                ) : (
                  <View style={styles.breakdownStack}>
                    {periodSummary.categoryBreakdown.slice(0, 6).map((item) => (
                      <View key={item.categoryId ?? 'uncategorized'} style={styles.catItem}>
                        <View style={styles.catItemTop}>
                          <View style={styles.catNameRow}>
                            <Ionicons
                              name={item.icon as keyof typeof Ionicons.glyphMap}
                              size={16}
                              color={item.color}
                            />
                            <AppText variant="bodyMedium">{item.categoryName}</AppText>
                          </View>
                          <AppText variant="caption" tabularNums color="textSecondary">
                            {formatMinorUnits(item.amountMinor, reportingCurrency)} ({item.percentage}
                            %)
                          </AppText>
                        </View>
                        <View
                          style={[
                            styles.progressTrack,
                            { backgroundColor: colors.surfaceMuted },
                          ]}>
                          <View
                            style={[
                              styles.progressFill,
                              {
                                backgroundColor: item.color,
                                width: `${Math.min(100, Math.max(4, item.percentage))}%`,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </Card>

              <View style={styles.recentHeader}>
                <AppText variant="heading">Recent Transactions</AppText>
                <Button
                  label="See All"
                  variant="ghost"
                  onPress={() => router.push('/(tabs)/transactions')}
                />
              </View>

              <View style={styles.recentList}>
                {recentTransactions.map((tx) => (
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
            </>
          )}
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  iconButton: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  periodPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  customDateRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  customDateCol: {
    flex: 1,
  },
  balanceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  balanceAmount: {
    marginBottom: Spacing.xs,
  },
  mixedNotice: {
    marginTop: Spacing.xs,
  },
  currencyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  currencyChip: {
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  refundRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  divider: {
    height: 1,
    marginVertical: Spacing.base,
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  metricBox: {
    flex: 1,
    padding: Spacing.md,
    borderRadius: Radii.md,
    gap: Spacing.xs,
  },
  metricLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  monthSpendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  accountsList: {
    gap: Spacing.xs,
  },
  accountPillRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  accountName: {
    flex: 1,
    marginRight: Spacing.sm,
  },
  breakdownStack: {
    gap: Spacing.md,
  },
  catItem: {
    gap: Spacing.xs,
  },
  catItemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  catNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  progressTrack: {
    height: 8,
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: Radii.pill,
  },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  recentList: {
    gap: Spacing.sm,
  },
  budgetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  accountIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginRight: Spacing.sm,
  },
});
