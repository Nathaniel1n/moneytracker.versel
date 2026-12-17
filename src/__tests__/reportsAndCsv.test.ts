import { describe, expect, it } from '@jest/globals';

import {
  escapeCsvField,
  generateFinancialReportCsv,
  generateTransactionsCsv,
} from '@/finance/csvExport';
import { getPeriodDateRange } from '@/finance/periods';
import { buildFinancialReport } from '@/finance/reports';
import type { Account, Budget, Category, Transaction } from '@/types/finance';

const accounts: Account[] = [
  {
    id: 'acc-1',
    userId: 'user-1',
    name: 'Cash Wallet',
    accountType: 'cash',
    currency: 'GHS',
    openingBalanceMinor: 50000,
    currentBalanceMinor: 185000,
    isArchived: false,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const categories: Category[] = [
  {
    id: 'cat-salary',
    userId: 'user-1',
    name: 'Salary',
    categoryType: 'income',
    icon: 'briefcase-outline',
    color: '#15803D',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-food',
    userId: 'user-1',
    name: 'Food',
    categoryType: 'expense',
    icon: 'restaurant-outline',
    color: '#EA580C',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const budgets: Budget[] = [
  {
    id: 'b-1',
    userId: 'user-1',
    categoryId: 'cat-food',
    monthKey: '2026-12',
    limitMinor: 100000,
    currency: 'GHS',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
];

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx-1',
    userId: 'user-1',
    groupId: null,
    accountId: 'acc-1',
    transferAccountId: null,
    categoryId: 'cat-food',
    title: 'Sample',
    notes: null,
    transactionType: 'expense',
    classification: 'standard',
    amountMinor: 10000,
    currency: 'GHS',
    reportingCurrency: 'GHS',
    exchangeRate: '1',
    convertedAmountMinor: 10000,
    exchangeRateAt: '2026-12-14T10:00:00Z',
    principalMinor: null,
    interestMinor: null,
    receiptUrl: null,
    destinationAmountMinor: null,
    destinationCurrency: null,
    transferExchangeRate: null,
    recurringRuleId: null,
    recurringOccurrenceDate: null,
    occurredAt: '2026-12-14T10:00:00Z',
    version: 1,
    deletedAt: null,
    createdAt: '2026-12-14T10:00:00Z',
    updatedAt: '2026-12-14T10:00:00Z',
    ...overrides,
  };
}

describe('Phase 6 Financial Reports (Weekly, Monthly, Yearly, Custom)', () => {
  const refDate = new Date(2026, 11, 14); // Monday Dec 14, 2026

  const txs: Transaction[] = [
    makeTx({
      id: 'jan-inc',
      transactionType: 'income',
      categoryId: 'cat-salary',
      title: 'January Salary',
      amountMinor: 300000,
      convertedAmountMinor: 300000,
      occurredAt: '2026-01-25T10:00:00Z',
    }),
    makeTx({
      id: 'dec-inc',
      transactionType: 'income',
      categoryId: 'cat-salary',
      title: 'December Salary',
      amountMinor: 250000,
      convertedAmountMinor: 250000,
      occurredAt: '2026-12-14T09:00:00Z',
    }),
    makeTx({
      id: 'dec-food',
      transactionType: 'expense',
      categoryId: 'cat-food',
      title: 'Market, Groceries',
      amountMinor: 65000,
      convertedAmountMinor: 65000,
      occurredAt: '2026-12-14T12:00:00Z',
    }),
    makeTx({
      id: 'dec-refund',
      transactionType: 'income',
      classification: 'refund',
      categoryId: 'cat-food',
      title: 'Groceries Refund',
      amountMinor: 15000,
      convertedAmountMinor: 15000,
      occurredAt: '2026-12-15T12:00:00Z',
    }),
    makeTx({
      id: 'dec-transfer',
      transactionType: 'transfer',
      categoryId: null,
      transferAccountId: 'acc-2',
      title: 'Internal Transfer',
      amountMinor: 90000,
      convertedAmountMinor: 90000,
      occurredAt: '2026-12-15T14:00:00Z',
    }),
  ];

  it('builds weekly report with 7 daily buckets and excludes transfers', () => {
    const range = getPeriodDateRange('week', refDate);
    const report = buildFinancialReport({
      transactions: txs,
      accounts,
      categories,
      budgets,
      period: 'week',
      range,
      reportingCurrency: 'GHS',
    });

    expect(report.trendBuckets).toHaveLength(7);
    expect(report.summary.totalIncomeMinor).toBe(250000);
    expect(report.summary.totalExpensesMinor).toBe(50000); // 650 - 150 refund
    expect(report.summary.netCashFlowMinor).toBe(200000);
    expect(report.trendBuckets[0]?.incomeMinor).toBe(250000);
    expect(report.trendBuckets[0]?.expenseMinor).toBe(65000);
  });

  it('builds monthly report with weekly buckets and budget performance', () => {
    const range = getPeriodDateRange('month', refDate);
    const report = buildFinancialReport({
      transactions: txs,
      accounts,
      categories,
      budgets,
      period: 'month',
      range,
      reportingCurrency: 'GHS',
    });

    expect(report.trendBuckets.length).toBeGreaterThanOrEqual(4);
    expect(report.budgetPerformance).toHaveLength(1);
    expect(report.budgetPerformance[0]?.spentMinor).toBe(50000);
  });

  it('builds yearly report with 12 monthly buckets across the full year', () => {
    const range = getPeriodDateRange('year', refDate);
    const report = buildFinancialReport({
      transactions: txs,
      accounts,
      categories,
      budgets,
      period: 'year',
      range,
      reportingCurrency: 'GHS',
    });

    expect(report.trendBuckets).toHaveLength(12);
    expect(report.trendBuckets[0]?.incomeMinor).toBe(300000); // Jan
    expect(report.trendBuckets[11]?.incomeMinor).toBe(250000); // Dec
    expect(report.summary.totalIncomeMinor).toBe(550000);
    expect(report.summary.totalExpensesMinor).toBe(50000);
  });
});

describe('Phase 6 CSV Export & Injection Protection', () => {
  it('escapes quotes/commas per RFC-4180 and neutralizes spreadsheet formulas', () => {
    expect(escapeCsvField('Market, "Central"')).toBe('"Market, ""Central"""');
    expect(escapeCsvField('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvField('-100.00', false)).toBe('-100.00');
  });

  it('generates valid transaction and summary CSV outputs', () => {
    const tx = makeTx({
      id: 't-1',
      title: 'Lunch, Office',
      notes: '=SUM(A1:A2)',
      amountMinor: 4550,
      convertedAmountMinor: 4550,
    });

    const txCsv = generateTransactionsCsv([tx], accounts, categories);
    expect(txCsv).toContain('"Lunch, Office"');
    expect(txCsv).toContain("'=SUM(A1:A2)");
    expect(txCsv).toContain('45.50');

    const range = getPeriodDateRange('month', new Date(2026, 11, 14));
    const report = buildFinancialReport({
      transactions: [tx],
      accounts,
      categories,
      budgets,
      period: 'month',
      range,
      reportingCurrency: 'GHS',
    });
    const summaryCsv = generateFinancialReportCsv(report);
    expect(summaryCsv).toContain('Summary,Net Expenses,45.50,GHS');
    expect(summaryCsv).toContain('Category Spending,Food,45.50,GHS');
    expect(summaryCsv).toContain('Account Balance,Cash Wallet,1850.00,GHS');
  });
});
