import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CashFlowLineChart } from '@/components/charts/CashFlowLineChart';
import { CategoryDonutChart } from '@/components/charts/CategoryDonutChart';
import { IncomeExpenseBarChart } from '@/components/charts/IncomeExpenseBarChart';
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
import { DEFAULT_CURRENCY_CODE, SUPPORTED_CURRENCIES } from '@/constants/app';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import { formatMonthLabel } from '@/finance/budgets';
import { generateFinancialReportCsv, generateTransactionsCsv } from '@/finance/csvExport';
import { formatLocalIsoDate, getPeriodDateRange } from '@/finance/periods';
import { buildFinancialReport } from '@/finance/reports';
import { exportCsvFile } from '@/services/export/csvService';
import { Radii, Spacing, useAppTheme } from '@/theme';
import type { ReportingPeriodKey } from '@/types/finance';
import { formatMinorUnits } from '@/utils/format';

const REPORT_PERIODS: readonly { key: ReportingPeriodKey; label: string }[] = [
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
  { key: 'year', label: 'Yearly' },
  { key: 'custom', label: 'Custom' },
];

/**
 * MoneyTrack Reports & Analytics screen with real-data charts and CSV export.
 */
export default function ReportsScreen() {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const { accounts, categories, transactions, budgets, loading, error, refreshAll } =
    useFinance();
  const router = useRouter();

  const [period, setPeriod] = useState<ReportingPeriodKey>('month');
  const [currencyOverride, setCurrencyOverride] = useState<string | null>(null);
  const [showCurrencyPicker, setShowCurrencyPicker] = useState(false);
  const [customStart, setCustomStart] = useState(() => {
    const now = new Date();
    return formatLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [customEnd, setCustomEnd] = useState(() => formatLocalIsoDate(new Date()));

  const [exportStatus, setExportStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [exportingKind, setExportingKind] = useState<'summary' | 'transactions' | null>(
    null,
  );

  const reportingCurrency =
    currencyOverride ?? profile?.preferredCurrency ?? DEFAULT_CURRENCY_CODE;

  const range = useMemo(
    () => getPeriodDateRange(period, new Date(), customStart, customEnd),
    [period, customStart, customEnd],
  );

  const report = useMemo(
    () =>
      buildFinancialReport({
        transactions,
        accounts,
        categories,
        budgets,
        period,
        range,
        reportingCurrency,
      }),
    [transactions, accounts, categories, budgets, period, range, reportingCurrency],
  );

  async function handleExportSummary() {
    setExportStatus(null);
    setExportingKind('summary');
    try {
      const csv = generateFinancialReportCsv(report);
      const result = await exportCsvFile(
        `moneytrack-report-${range.startDate}-to-${range.endDate}.csv`,
        csv,
        'Export Financial Report CSV',
      );
      setExportStatus({
        ok: result.ok,
        message: result.message ?? result.error ?? 'Export finished.',
      });
    } finally {
      setExportingKind(null);
    }
  }

  async function handleExportTransactions() {
    setExportStatus(null);
    setExportingKind('transactions');
    try {
      const csv = generateTransactionsCsv(
        report.filteredTransactions,
        accounts,
        categories,
      );
      const result = await exportCsvFile(
        `moneytrack-transactions-${range.startDate}-to-${range.endDate}.csv`,
        csv,
        'Export Transactions CSV',
      );
      setExportStatus({
        ok: result.ok,
        message: result.message ?? result.error ?? 'Export finished.',
      });
    } finally {
      setExportingKind(null);
    }
  }

  const netFlowPositive = report.summary.netCashFlowMinor >= 0;

  return (
    <ScreenContainer bottomPadding={160}>
      <ScreenHeader
        title="Reports"
        subtitle={`${range.startDate} to ${range.endDate}`}
        rightSlot={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Select reporting currency"
            onPress={() => setShowCurrencyPicker((prev) => !prev)}>
            <Badge label={`${reportingCurrency} ▾`} tone="primary" />
          </Pressable>
        }
      />

      {error ? (
        <ErrorBanner
          title="Could not load report data"
          message={error}
          onRetry={() => {
            void refreshAll();
          }}
        />
      ) : null}

      {showCurrencyPicker ? (
        <Card padding="md">
          <View style={styles.currencyBlock}>
            <AppText variant="label" color="textSecondary">
              REPORTING CURRENCY
            </AppText>
            <View style={styles.pillRow}>
              {SUPPORTED_CURRENCIES.map((cur) => {
                const selected = reportingCurrency === cur.code;
                return (
                  <Pressable
                    key={cur.code}
                    onPress={() => {
                      setCurrencyOverride(cur.code);
                      setShowCurrencyPicker(false);
                    }}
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
                      {cur.code}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Card>
      ) : null}

      <View style={styles.pillRow} accessibilityRole="tablist">
        {REPORT_PERIODS.map((opt) => {
          const selected = period === opt.key;
          return (
            <Pressable
              key={opt.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setPeriod(opt.key)}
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

      {period === 'custom' ? (
        <Card padding="md">
          <View style={styles.dateGrid}>
            <View style={styles.dateCol}>
              <AppTextInput
                label="From (YYYY-MM-DD)"
                value={customStart}
                onChangeText={setCustomStart}
              />
            </View>
            <View style={styles.dateCol}>
              <AppTextInput
                label="To (YYYY-MM-DD)"
                value={customEnd}
                onChangeText={setCustomEnd}
              />
            </View>
          </View>
        </Card>
      ) : null}

      {exportStatus ? (
        exportStatus.ok ? (
          <View
            style={[
              styles.exportBanner,
              { backgroundColor: colors.successSoft, borderColor: colors.success },
            ]}>
            <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
            <AppText variant="caption" style={{ color: colors.success }}>
              {exportStatus.message}
            </AppText>
          </View>
        ) : (
          <ErrorBanner title="CSV export failed" message={exportStatus.message} />
        )
      ) : null}

      {loading && transactions.length === 0 && accounts.length === 0 ? (
        <LoadingState message="Building financial reports..." />
      ) : transactions.length === 0 && accounts.length === 0 ? (
        <EmptyState
          icon="bar-chart-outline"
          title="No report data yet"
          description="Create an account and record transactions to view income/expense charts, category breakdowns, and exportable CSV reports."
          actionLabel="Create Account"
          actionIcon="wallet-outline"
          onAction={() => router.push('/accounts')}
        />
      ) : (
        <>
          <Card padding="lg">
            <AppText variant="caption" color="textSecondary">
              Net Cash Flow · {range.label}
            </AppText>
            <AppText
              variant="display"
              tabularNums
              style={{ color: netFlowPositive ? colors.income : colors.expense }}>
              {netFlowPositive ? '+' : ''}
              {formatMinorUnits(report.summary.netCashFlowMinor, reportingCurrency)}
            </AppText>

            <View style={[styles.kpiRow, { borderTopColor: colors.border }]}>
              <View style={styles.kpiItem}>
                <AppText variant="caption" color="textSecondary">
                  Total Income
                </AppText>
                <AppText variant="heading" tabularNums style={{ color: colors.income }}>
                  {formatMinorUnits(report.summary.totalIncomeMinor, reportingCurrency)}
                </AppText>
              </View>
              <View style={styles.kpiItem}>
                <AppText variant="caption" color="textSecondary">
                  Total Expenses
                </AppText>
                <AppText variant="heading" tabularNums style={{ color: colors.expense }}>
                  {formatMinorUnits(report.summary.totalExpensesMinor, reportingCurrency)}
                </AppText>
              </View>
            </View>

            {report.summary.totalRefundsMinor > 0 ? (
              <AppText variant="caption" color="textMuted" style={styles.noteText}>
                Includes -{formatMinorUnits(report.summary.totalRefundsMinor, reportingCurrency)}{' '}
                in refunds subtracted from gross spending.
              </AppText>
            ) : null}

            {report.summary.unconvertedTransactionCurrencies.length > 0 ? (
              <AppText variant="caption" color="warning" style={styles.noteText}>
                Excludes {report.summary.unconvertedTransactionCurrencies.join(', ')} records
                without a {reportingCurrency} exchange-rate snapshot.
              </AppText>
            ) : null}
          </Card>

          <Card padding="base">
            <AppText variant="heading" style={styles.cardTitle}>
              Income vs Expenses
            </AppText>
            <IncomeExpenseBarChart
              buckets={report.trendBuckets}
              currency={reportingCurrency}
            />
          </Card>

          <Card padding="base">
            <AppText variant="heading" style={styles.cardTitle}>
              Income & Expense Trends
            </AppText>
            <CashFlowLineChart buckets={report.trendBuckets} />
          </Card>

          <Card padding="base">
            <AppText variant="heading" style={styles.cardTitle}>
              Spending by Category
            </AppText>
            <CategoryDonutChart
              breakdown={report.summary.categoryBreakdown}
              totalExpensesMinor={report.summary.totalExpensesMinor}
              currency={reportingCurrency}
            />
          </Card>

          <Card padding="base">
            <AppText variant="heading" style={styles.cardTitle}>
              Budget Performance ({formatMonthLabel(report.budgetMonthKey)})
            </AppText>
            {report.budgetPerformance.length === 0 ? (
              <AppText variant="caption" color="textSecondary">
                No monthly budgets set for {formatMonthLabel(report.budgetMonthKey)}.
              </AppText>
            ) : (
              <View style={styles.listStack}>
                {report.budgetPerformance.map((item) => (
                  <View key={item.budget.id} style={styles.perfRow}>
                    <AppText variant="bodyMedium" style={styles.perfName}>
                      {item.categoryName}
                    </AppText>
                    <AppText variant="caption" tabularNums color="textSecondary">
                      {formatMinorUnits(item.spentMinor, item.budget.currency)} /{' '}
                      {formatMinorUnits(item.budget.limitMinor, item.budget.currency)}
                    </AppText>
                    <Badge
                      label={`${item.percentageUsed}%`}
                      tone={
                        item.status === 'exceeded'
                          ? 'expense'
                          : item.status === 'warning'
                            ? 'warning'
                            : 'income'
                      }
                    />
                  </View>
                ))}
              </View>
            )}
          </Card>

          <Card padding="base">
            <AppText variant="heading" style={styles.cardTitle}>
              Account Balances
            </AppText>
            {report.activeAccounts.length === 0 ? (
              <AppText variant="caption" color="textSecondary">
                No active accounts.
              </AppText>
            ) : (
              <View style={styles.listStack}>
                {report.activeAccounts.map((acc) => (
                  <View key={acc.id} style={styles.perfRow}>
                    <View style={styles.accountIdentity}>
                      <AccountLogo
                        accountType={acc.accountType}
                        institutionCode={acc.institutionCode}
                        institutionName={acc.institutionName}
                        logoUrl={acc.logoUrl}
                        size={28}
                      />
                      <AppText variant="bodyMedium" style={styles.perfName}>
                        {acc.name}
                      </AppText>
                    </View>
                    <AppText variant="bodyMedium" tabularNums style={{ fontWeight: '700' }}>
                      {formatMinorUnits(acc.currentBalanceMinor, acc.currency)}
                    </AppText>
                  </View>
                ))}
              </View>
            )}
          </Card>

          <Card padding="base">
            <AppText variant="heading" style={styles.cardTitle}>
              Export CSV
            </AppText>
            <AppText variant="caption" color="textSecondary" style={styles.exportSub}>
              Export real report figures or your filtered transaction history with exchange-rate
              snapshots.
            </AppText>
            <View style={styles.exportButtons}>
              <Button
                label="Report Summary CSV"
                variant="outline"
                icon="document-text-outline"
                loading={exportingKind === 'summary'}
                disabled={exportingKind !== null}
                onPress={() => {
                  void handleExportSummary();
                }}
                style={styles.exportBtn}
              />
              <Button
                label="Transactions CSV"
                variant="secondary"
                icon="download-outline"
                loading={exportingKind === 'transactions'}
                disabled={exportingKind !== null}
                onPress={() => {
                  void handleExportTransactions();
                }}
                style={styles.exportBtn}
              />
            </View>
          </Card>
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  currencyBlock: {
    gap: Spacing.xs,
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
  dateGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  dateCol: {
    flex: 1,
  },
  exportBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    padding: Spacing.sm,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.base,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
  },
  kpiItem: {
    flex: 1,
    gap: 2,
  },
  noteText: {
    marginTop: Spacing.sm,
  },
  cardTitle: {
    marginBottom: Spacing.md,
  },
  listStack: {
    gap: Spacing.sm,
  },
  perfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  perfName: {
    flex: 1,
  },
  accountIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginRight: Spacing.sm,
  },
  exportSub: {
    marginBottom: Spacing.md,
  },
  exportButtons: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  exportBtn: {
    flex: 1,
  },
});
