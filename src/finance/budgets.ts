import { Decimal } from 'decimal.js';

import { sumMinorUnitsExact } from '@/finance/currency';
import { extractLocalDateKey } from '@/finance/periods';
import type { Budget, Category, Transaction } from '@/types/finance';

export type BudgetAlertStatus = 'ok' | 'warning' | 'exceeded';

export interface BudgetProgressItem {
  budget: Budget;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  spentMinor: number;
  remainingMinor: number; // Negative when exceeded
  percentageUsed: number;
  status: BudgetAlertStatus;
  unconvertedCurrencies: string[];
}

export interface MonthlyBudgetTotals {
  monthKey: string;
  currency: string;
  totalLimitMinor: number;
  totalSpentMinor: number;
  totalRemainingMinor: number;
  percentageUsed: number;
  warningCount: number;
  exceededCount: number;
  otherCurrencyBudgetCount: number;
}

/**
 * Formats a Date as YYYY-MM for monthly budget lookup.
 */
export function formatMonthKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Shifts a YYYY-MM month key by `deltaMonths` (+1 or -1).
 */
export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map((n) => Number.parseInt(n, 10));
  const shifted = new Date(y, (m || 1) - 1 + deltaMonths, 1);
  return formatMonthKey(shifted);
}

/**
 * Formats YYYY-MM into a readable label such as "December 2026".
 */
export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map((n) => Number.parseInt(n, 10));
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function resolveAmountForBudgetCurrency(
  tx: Transaction,
  budgetCurrency: string,
): number | null {
  if (tx.currency === budgetCurrency) {
    return tx.amountMinor;
  }
  if (tx.reportingCurrency === budgetCurrency && tx.convertedAmountMinor > 0) {
    return tx.convertedAmountMinor;
  }
  return null;
}

/**
 * Computes exact spending, remaining amounts, and warning/exceeded status for each budget in `monthKey`.
 */
export function computeBudgetProgressList(
  budgets: readonly Budget[],
  transactions: readonly Transaction[],
  categories: readonly Category[],
  monthKey: string,
): BudgetProgressItem[] {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const monthBudgets = budgets.filter((b) => b.monthKey === monthKey);

  const items: BudgetProgressItem[] = monthBudgets.map((budget) => {
    const category = categoryMap.get(budget.categoryId);
    const expenseAmounts: number[] = [];
    const refundAmounts: number[] = [];
    const unconverted = new Set<string>();

    for (const tx of transactions) {
      if (tx.deletedAt) continue;
      if (tx.categoryId !== budget.categoryId) continue;

      const txMonth = extractLocalDateKey(tx.occurredAt).slice(0, 7);
      if (txMonth !== monthKey) continue;

      if (tx.transactionType === 'transfer') continue;

      const amount = resolveAmountForBudgetCurrency(tx, budget.currency);
      if (amount === null) {
        unconverted.add(tx.currency);
        continue;
      }

      if (tx.transactionType === 'expense') {
        if (tx.classification === 'savings_transfer') continue;
        expenseAmounts.push(amount);
      } else if (tx.transactionType === 'income' && tx.classification === 'refund') {
        refundAmounts.push(amount);
      }
    }

    const grossSpent = sumMinorUnitsExact(expenseAmounts);
    const refunds = sumMinorUnitsExact(refundAmounts);
    const spentMinor = Math.max(0, grossSpent - refunds);
    const remainingMinor = budget.limitMinor - spentMinor;

    const percentageUsed =
      budget.limitMinor > 0
        ? new Decimal(spentMinor)
            .div(budget.limitMinor)
            .mul(100)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
            .toNumber()
        : 0;

    let status: BudgetAlertStatus = 'ok';
    if (spentMinor > budget.limitMinor || percentageUsed >= 100) {
      status = 'exceeded';
    } else if (percentageUsed >= 80) {
      status = 'warning';
    }

    return {
      budget,
      categoryName: category?.name ?? 'Category',
      categoryIcon: category?.icon ?? 'pricetag-outline',
      categoryColor: category?.color ?? '#64748B',
      spentMinor,
      remainingMinor,
      percentageUsed,
      status,
      unconvertedCurrencies: Array.from(unconverted).sort(),
    };
  });

  return items.sort((a, b) => b.percentageUsed - a.percentageUsed);
}

/**
 * Aggregates monthly budget totals for budgets denominated in `reportingCurrency`.
 */
export function computeMonthlyBudgetTotals(
  progressItems: readonly BudgetProgressItem[],
  monthKey: string,
  reportingCurrency: string,
): MonthlyBudgetTotals {
  const matched = progressItems.filter((item) => item.budget.currency === reportingCurrency);
  const otherCurrencyBudgetCount = progressItems.length - matched.length;

  const totalLimitMinor = sumMinorUnitsExact(matched.map((i) => i.budget.limitMinor));
  const totalSpentMinor = sumMinorUnitsExact(matched.map((i) => i.spentMinor));
  const totalRemainingMinor = totalLimitMinor - totalSpentMinor;

  const percentageUsed =
    totalLimitMinor > 0
      ? new Decimal(totalSpentMinor)
          .div(totalLimitMinor)
          .mul(100)
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
          .toNumber()
      : 0;

  let warningCount = 0;
  let exceededCount = 0;
  for (const item of matched) {
    if (item.status === 'exceeded') exceededCount += 1;
    else if (item.status === 'warning') warningCount += 1;
  }

  return {
    monthKey,
    currency: reportingCurrency,
    totalLimitMinor,
    totalSpentMinor,
    totalRemainingMinor,
    percentageUsed,
    warningCount,
    exceededCount,
    otherCurrencyBudgetCount,
  };
}
