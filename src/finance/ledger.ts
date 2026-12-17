import { Decimal } from 'decimal.js';

import { sumMinorUnitsExact } from '@/finance/currency';
import { extractLocalDateKey, type DateRangeBounds } from '@/finance/periods';
import type {
  Account,
  Category,
  Transaction,
  TransactionFilterState,
} from '@/types/finance';

export interface CategorySpendingItem {
  categoryId: string | null;
  categoryName: string;
  icon: string;
  color: string;
  amountMinor: number;
  percentage: number;
}

export interface CurrencyBalanceBucket {
  currency: string;
  balanceMinor: number;
}

export interface PeriodFinancialSummary {
  reportingCurrency: string;
  netBalanceMinor: number;
  otherAccountBalances: CurrencyBalanceBucket[];
  totalIncomeMinor: number;
  grossExpensesMinor: number;
  totalRefundsMinor: number;
  totalExpensesMinor: number;
  netCashFlowMinor: number;
  unconvertedTransactionCurrencies: string[];
  categoryBreakdown: CategorySpendingItem[];
}

/**
 * Deterministically computes an account's current balance in integer minor units
 * from its opening balance and active transactions.
 */
export function computeAccountBalanceMinor(
  openingBalanceMinor: number,
  accountId: string,
  transactions: readonly Transaction[],
): number {
  let delta = 0;

  for (const tx of transactions) {
    if (tx.deletedAt) continue;

    if (tx.accountId === accountId && tx.transactionType === 'income') {
      delta += tx.amountMinor;
    } else if (tx.accountId === accountId && tx.transactionType === 'expense') {
      delta -= tx.amountMinor;
    } else if (tx.accountId === accountId && tx.transactionType === 'transfer') {
      delta -= tx.amountMinor;
    } else if (tx.transferAccountId === accountId && tx.transactionType === 'transfer') {
      delta += tx.destinationAmountMinor ?? tx.amountMinor;
    }
  }

  return openingBalanceMinor + delta;
}

function resolveAmountInReportingCurrency(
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
 * Computes financial dashboard totals strictly from real stored transactions & accounts.
 * Enforces transfer exclusion, borrowed-money exclusion, savings-transfer exclusion, and refund subtraction.
 */
export function computePeriodFinancialSummary(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  categories: readonly Category[],
  range: DateRangeBounds,
  reportingCurrency: string,
): PeriodFinancialSummary {
  let netBalanceMinor = 0;
  const otherBalancesMap = new Map<string, number>();

  for (const account of accounts) {
    if (account.isArchived) continue;
    if (account.currency === reportingCurrency) {
      netBalanceMinor += account.currentBalanceMinor;
    } else {
      otherBalancesMap.set(
        account.currency,
        (otherBalancesMap.get(account.currency) ?? 0) + account.currentBalanceMinor,
      );
    }
  }

  const categoryMap = new Map<string, Category>();
  for (const category of categories) {
    categoryMap.set(category.id, category);
  }

  const incomeAmounts: number[] = [];
  const expenseAmounts: number[] = [];
  const refundAmounts: number[] = [];
  const spendingByCategoryMap = new Map<string, number>();
  const unconvertedCurrencies = new Set<string>();

  for (const tx of transactions) {
    if (tx.deletedAt) continue;

    const dateKey = extractLocalDateKey(tx.occurredAt);
    if (dateKey < range.startDate || dateKey > range.endDate) {
      continue;
    }

    // Rule 1 & 3: Internal transfers never count as income or expenses.
    if (tx.transactionType === 'transfer') {
      continue;
    }

    const amount = resolveAmountInReportingCurrency(tx, reportingCurrency);
    if (amount === null) {
      unconvertedCurrencies.add(tx.currency);
      continue;
    }

    if (tx.transactionType === 'income') {
      if (tx.classification === 'refund') {
        // Rule 4: Refunds reduce spending totals rather than inflating income.
        refundAmounts.push(amount);
        const key = tx.categoryId ?? '__uncategorized__';
        spendingByCategoryMap.set(key, (spendingByCategoryMap.get(key) ?? 0) - amount);
      } else if (tx.classification === 'borrowed') {
        // Rule 6: Borrowed money is not classified as earned income.
        continue;
      } else {
        incomeAmounts.push(amount);
      }
      continue;
    }

    if (tx.transactionType === 'expense') {
      if (tx.classification === 'savings_transfer') {
        // Rule 7: Savings transfers are not automatically spending.
        continue;
      }
      expenseAmounts.push(amount);
      const key = tx.categoryId ?? '__uncategorized__';
      spendingByCategoryMap.set(key, (spendingByCategoryMap.get(key) ?? 0) + amount);
    }
  }

  const totalIncomeMinor = sumMinorUnitsExact(incomeAmounts);
  const grossExpensesMinor = sumMinorUnitsExact(expenseAmounts);
  const totalRefundsMinor = sumMinorUnitsExact(refundAmounts);
  const safeExpensesMinor = Math.max(0, grossExpensesMinor - totalRefundsMinor);
  const categoryBreakdown: CategorySpendingItem[] = [];

  for (const [key, rawAmount] of spendingByCategoryMap.entries()) {
    if (rawAmount <= 0) continue;
    const category = key === '__uncategorized__' ? undefined : categoryMap.get(key);
    const percentage =
      safeExpensesMinor > 0
        ? new Decimal(rawAmount)
            .div(safeExpensesMinor)
            .mul(100)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
            .toNumber()
        : 0;

    categoryBreakdown.push({
      categoryId: category?.id ?? null,
      categoryName: category?.name ?? 'Uncategorized',
      icon: category?.icon ?? 'pricetag-outline',
      color: category?.color ?? '#64748B',
      amountMinor: rawAmount,
      percentage,
    });
  }

  categoryBreakdown.sort((a, b) => b.amountMinor - a.amountMinor);

  const otherAccountBalances: CurrencyBalanceBucket[] = Array.from(
    otherBalancesMap.entries(),
  ).map(([currency, balanceMinor]) => ({ currency, balanceMinor }));

  return {
    reportingCurrency,
    netBalanceMinor,
    otherAccountBalances,
    totalIncomeMinor,
    grossExpensesMinor,
    totalRefundsMinor,
    totalExpensesMinor: safeExpensesMinor,
    netCashFlowMinor: totalIncomeMinor - safeExpensesMinor,
    unconvertedTransactionCurrencies: Array.from(unconvertedCurrencies).sort(),
    categoryBreakdown,
  };
}

/**
 * Searches, filters, and sorts transactions by date or amount.
 */
export function filterAndSortTransactions(
  transactions: readonly Transaction[],
  filters: TransactionFilterState,
): Transaction[] {
  const searchLower = filters.search.trim().toLowerCase();

  const filtered = transactions.filter((tx) => {
    if (tx.deletedAt) return false;

    if (
      filters.transactionType !== 'all' &&
      tx.transactionType !== filters.transactionType
    ) {
      return false;
    }

    if (filters.categoryId !== 'all' && tx.categoryId !== filters.categoryId) {
      return false;
    }

    if (
      filters.accountId !== 'all' &&
      tx.accountId !== filters.accountId &&
      tx.transferAccountId !== filters.accountId
    ) {
      return false;
    }

    const dateKey = extractLocalDateKey(tx.occurredAt);
    if (filters.startDate && dateKey < filters.startDate) {
      return false;
    }
    if (filters.endDate && dateKey > filters.endDate) {
      return false;
    }

    if (searchLower.length > 0) {
      const titleMatch = tx.title.toLowerCase().includes(searchLower);
      const notesMatch = (tx.notes ?? '').toLowerCase().includes(searchLower);
      if (!titleMatch && !notesMatch) {
        return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case 'date_asc':
        return a.occurredAt.localeCompare(b.occurredAt);
      case 'amount_desc':
        return b.amountMinor - a.amountMinor;
      case 'amount_asc':
        return a.amountMinor - b.amountMinor;
      case 'date_desc':
      default:
        return b.occurredAt.localeCompare(a.occurredAt);
    }
  });
}
