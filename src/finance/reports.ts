import { computeBudgetProgressList, type BudgetProgressItem } from '@/finance/budgets';
import { sumMinorUnitsExact } from '@/finance/currency';
import {
  computePeriodFinancialSummary,
  type PeriodFinancialSummary,
} from '@/finance/ledger';
import {
  extractLocalDateKey,
  formatLocalIsoDate,
  type DateRangeBounds,
} from '@/finance/periods';
import type {
  Account,
  Budget,
  Category,
  ReportingPeriodKey,
  Transaction,
} from '@/types/finance';

export interface ReportTrendBucket {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
}

export interface FinancialReportData {
  period: ReportingPeriodKey;
  range: DateRangeBounds;
  summary: PeriodFinancialSummary;
  trendBuckets: ReportTrendBucket[];
  budgetPerformance: BudgetProgressItem[];
  budgetMonthKey: string;
  activeAccounts: Account[];
  filteredTransactions: Transaction[];
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function parseIsoDateLocal(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  return new Date(y, (m || 1) - 1, d || 1);
}

function buildTrendBuckets(
  period: ReportingPeriodKey,
  range: DateRangeBounds,
): ReportTrendBucket[] {
  const start = parseIsoDateLocal(range.startDate);
  const end = parseIsoDateLocal(range.endDate);
  const daySpan =
    Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;

  if (period === 'week' || (period === 'custom' && daySpan <= 14)) {
    const buckets: ReportTrendBucket[] = [];
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    let idx = 0;
    while (cursor <= end && idx < 31) {
      const iso = formatLocalIsoDate(cursor);
      const label =
        period === 'week'
          ? WEEKDAY_LABELS[idx] ?? iso.slice(5)
          : `${cursor.getMonth() + 1}/${cursor.getDate()}`;
      buckets.push({
        key: iso,
        label,
        startDate: iso,
        endDate: iso,
        incomeMinor: 0,
        expenseMinor: 0,
        netMinor: 0,
      });
      cursor.setDate(cursor.getDate() + 1);
      idx += 1;
    }
    return buckets;
  }

  if (period === 'year' || (period === 'custom' && daySpan > 90)) {
    const buckets: ReportTrendBucket[] = [];
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    const endMonth = new Date(end.getFullYear(), end.getMonth(), 1);
    let safety = 0;
    while (cursor <= endMonth && safety < 24) {
      const y = cursor.getFullYear();
      const m = cursor.getMonth();
      const monthStart = new Date(y, m, 1);
      const monthEnd = new Date(y, m + 1, 0);
      const bucketStart = monthStart < start ? start : monthStart;
      const bucketEnd = monthEnd > end ? end : monthEnd;
      buckets.push({
        key: `${y}-${String(m + 1).padStart(2, '0')}`,
        label: MONTH_LABELS[m] ?? String(m + 1),
        startDate: formatLocalIsoDate(bucketStart),
        endDate: formatLocalIsoDate(bucketEnd),
        incomeMinor: 0,
        expenseMinor: 0,
        netMinor: 0,
      });
      cursor.setMonth(cursor.getMonth() + 1);
      safety += 1;
    }
    return buckets;
  }

  // Monthly or medium custom range (15..90 days): 7-day weekly slices
  const buckets: ReportTrendBucket[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  let weekIndex = 1;
  while (cursor <= end && weekIndex <= 15) {
    const sliceStart = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
    const sliceEnd = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 6);
    const clampedEnd = sliceEnd > end ? end : sliceEnd;
    buckets.push({
      key: `w-${weekIndex}`,
      label: `W${weekIndex}`,
      startDate: formatLocalIsoDate(sliceStart),
      endDate: formatLocalIsoDate(clampedEnd),
      incomeMinor: 0,
      expenseMinor: 0,
      netMinor: 0,
    });
    cursor.setDate(cursor.getDate() + 7);
    weekIndex += 1;
  }
  return buckets;
}

function resolveTxReportingAmount(
  tx: Transaction,
  reportingCurrency: string,
): number | null {
  if (tx.currency === reportingCurrency) {
    return tx.amountMinor;
  }
  if (tx.reportingCurrency === reportingCurrency && tx.convertedAmountMinor > 0) {
    return tx.convertedAmountMinor;
  }
  return null;
}

/**
 * Generates a complete financial report for Weekly, Monthly, Yearly, or Custom ranges
 * strictly from real transactions, respecting transfer/borrowed/savings/refund rules.
 */
export function buildFinancialReport(params: {
  transactions: readonly Transaction[];
  accounts: readonly Account[];
  categories: readonly Category[];
  budgets: readonly Budget[];
  period: ReportingPeriodKey;
  range: DateRangeBounds;
  reportingCurrency: string;
}): FinancialReportData {
  const {
    transactions,
    accounts,
    categories,
    budgets,
    period,
    range,
    reportingCurrency,
  } = params;

  const summary = computePeriodFinancialSummary(
    transactions,
    accounts,
    categories,
    range,
    reportingCurrency,
  );

  const filteredTransactions = transactions
    .filter((tx) => {
      if (tx.deletedAt) return false;
      const dateKey = extractLocalDateKey(tx.occurredAt);
      return dateKey >= range.startDate && dateKey <= range.endDate;
    })
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  const trendBuckets = buildTrendBuckets(period, range).map((bucket) => {
    const incomeParts: number[] = [];
    const expenseParts: number[] = [];
    const refundParts: number[] = [];

    for (const tx of filteredTransactions) {
      if (tx.transactionType === 'transfer') continue;

      const dateKey = extractLocalDateKey(tx.occurredAt);
      if (dateKey < bucket.startDate || dateKey > bucket.endDate) continue;

      const amount = resolveTxReportingAmount(tx, reportingCurrency);
      if (amount === null) continue;

      if (tx.transactionType === 'income') {
        if (tx.classification === 'refund') {
          refundParts.push(amount);
        } else if (tx.classification !== 'borrowed') {
          incomeParts.push(amount);
        }
      } else if (
        tx.transactionType === 'expense' &&
        tx.classification !== 'savings_transfer'
      ) {
        expenseParts.push(amount);
      }
    }

    const incomeMinor = sumMinorUnitsExact(incomeParts);
    const grossExpense = sumMinorUnitsExact(expenseParts);
    const refunds = sumMinorUnitsExact(refundParts);
    const expenseMinor = Math.max(0, grossExpense - refunds);

    return {
      ...bucket,
      incomeMinor,
      expenseMinor,
      netMinor: incomeMinor - expenseMinor,
    };
  });

  const budgetMonthKey = range.endDate.slice(0, 7);
  const budgetPerformance = computeBudgetProgressList(
    budgets,
    transactions,
    categories,
    budgetMonthKey,
  );

  return {
    period,
    range,
    summary,
    trendBuckets,
    budgetPerformance,
    budgetMonthKey,
    activeAccounts: accounts.filter((acc) => !acc.isArchived),
    filteredTransactions,
  };
}
