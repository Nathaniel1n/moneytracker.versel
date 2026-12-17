import { describe, expect, it } from '@jest/globals';

import {
  computeAccountBalanceMinor,
  computePeriodFinancialSummary,
  filterAndSortTransactions,
} from '@/finance/ledger';
import { minorUnitsToMajorString, parseMajorToMinorUnits } from '@/finance/money';
import { getPeriodDateRange } from '@/finance/periods';
import type { Account, Category, Transaction } from '@/types/finance';

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc-1',
    userId: 'user-1',
    name: 'Cash',
    accountType: 'cash',
    currency: 'GHS',
    openingBalanceMinor: 100000, // GHS 1000.00
    currentBalanceMinor: 100000,
    isArchived: false,
    version: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: 'cat-food',
    userId: 'user-1',
    name: 'Food',
    categoryType: 'expense',
    icon: 'restaurant-outline',
    color: '#EA580C',
    isDefault: true,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    userId: 'user-1',
    groupId: null,
    accountId: 'acc-1',
    transferAccountId: null,
    categoryId: 'cat-food',
    title: 'Groceries',
    notes: null,
    transactionType: 'expense',
    classification: 'standard',
    amountMinor: 25000,
    currency: 'GHS',
    reportingCurrency: 'GHS',
    exchangeRate: '1',
    convertedAmountMinor: 25000,
    exchangeRateAt: '2026-12-10T10:00:00Z',
    principalMinor: null,
    interestMinor: null,
    receiptUrl: null,
    destinationAmountMinor: null,
    destinationCurrency: null,
    transferExchangeRate: null,
    recurringRuleId: null,
    recurringOccurrenceDate: null,
    occurredAt: '2026-12-10T10:00:00Z',
    version: 1,
    deletedAt: null,
    createdAt: '2026-12-10T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
    ...overrides,
  };
}

describe('Exact Minor-Unit Money Parser', () => {
  it('parses decimal amounts cleanly without floating-point errors', () => {
    expect(parseMajorToMinorUnits('19.99')).toBe(1999);
    expect(parseMajorToMinorUnits('1000.5')).toBe(100050);
    expect(parseMajorToMinorUnits('1,250.00')).toBe(125000);
    expect(minorUnitsToMajorString(1999)).toBe('19.99');
  });

  it('rejects zero, negative, or malformed transaction amounts by default', () => {
    expect(parseMajorToMinorUnits('0')).toBeNull();
    expect(parseMajorToMinorUnits('0.00')).toBeNull();
    expect(parseMajorToMinorUnits('-15.00')).toBeNull();
    expect(parseMajorToMinorUnits('12.345')).toBeNull();
    expect(parseMajorToMinorUnits('abc')).toBeNull();
  });

  it('supports zero and negative balances when explicitly allowed for opening balances', () => {
    expect(parseMajorToMinorUnits('0.00', 2, { allowZero: true })).toBe(0);
    expect(
      parseMajorToMinorUnits('-50.25', 2, { allowZero: true, allowNegative: true }),
    ).toBe(-5025);
  });
});

describe('Account Balances & Transfer Net Worth Conservation', () => {
  it('updates source and destination accounts accurately without altering total net worth', () => {
    const txs: Transaction[] = [
      makeTx({ id: '1', transactionType: 'income', amountMinor: 50000, accountId: 'acc-1' }),
      makeTx({ id: '2', transactionType: 'expense', amountMinor: 15000, accountId: 'acc-1' }),
      makeTx({
        id: '3',
        transactionType: 'transfer',
        amountMinor: 30000,
        accountId: 'acc-1',
        transferAccountId: 'acc-2',
        categoryId: null,
      }),
      makeTx({
        id: '4',
        transactionType: 'expense',
        amountMinor: 99999,
        accountId: 'acc-1',
        deletedAt: '2026-12-11T00:00:00Z',
      }),
    ];

    const bal1 = computeAccountBalanceMinor(100000, 'acc-1', txs);
    const bal2 = computeAccountBalanceMinor(20000, 'acc-2', txs);

    expect(bal1).toBe(105000); // 1000 + 500 - 150 - 300
    expect(bal2).toBe(50000);  // 200 + 300
    expect(bal1 + bal2).toBe(155000); // Transfer preserved total net worth
  });
});

describe('Period Summary & Financial Classification Rules', () => {
  const range = { startDate: '2026-12-01', endDate: '2026-12-31', label: 'This Month' };
  const accounts = [
    makeAccount({ id: 'acc-1', currency: 'GHS', currentBalanceMinor: 120000 }),
    makeAccount({ id: 'acc-2', currency: 'USD', currentBalanceMinor: 5000 }),
  ];
  const categories = [
    makeCategory({ id: 'cat-food', name: 'Food', categoryType: 'expense' }),
    makeCategory({ id: 'cat-salary', name: 'Salary', categoryType: 'income' }),
  ];

  it('excludes transfers, borrowed money, and savings transfers; subtracts refunds from spending', () => {
    const txs: Transaction[] = [
      makeTx({
        id: 'inc-salary',
        transactionType: 'income',
        classification: 'standard',
        categoryId: 'cat-salary',
        amountMinor: 200000,
      }),
      makeTx({
        id: 'inc-borrowed',
        transactionType: 'income',
        classification: 'borrowed',
        categoryId: 'cat-salary',
        amountMinor: 50000,
      }),
      makeTx({
        id: 'exp-food',
        transactionType: 'expense',
        classification: 'standard',
        categoryId: 'cat-food',
        amountMinor: 65000,
      }),
      makeTx({
        id: 'inc-refund',
        transactionType: 'income',
        classification: 'refund',
        categoryId: 'cat-food',
        amountMinor: 15000,
      }),
      makeTx({
        id: 'exp-savings',
        transactionType: 'expense',
        classification: 'savings_transfer',
        amountMinor: 30000,
      }),
      makeTx({
        id: 'tx-transfer',
        transactionType: 'transfer',
        amountMinor: 40000,
        transferAccountId: 'acc-2',
        categoryId: null,
      }),
      makeTx({
        id: 'exp-usd',
        transactionType: 'expense',
        currency: 'USD',
        reportingCurrency: 'USD',
        amountMinor: 1000,
        convertedAmountMinor: 1000,
      }),
    ];

    const summary = computePeriodFinancialSummary(txs, accounts, categories, range, 'GHS');

    expect(summary.totalIncomeMinor).toBe(200000);
    expect(summary.totalExpensesMinor).toBe(50000); // 650 - 150 refund
    expect(summary.netCashFlowMinor).toBe(150000);
    expect(summary.netBalanceMinor).toBe(120000);
    expect(summary.otherAccountBalances).toEqual([{ currency: 'USD', balanceMinor: 5000 }]);
    expect(summary.unconvertedTransactionCurrencies).toEqual(['USD']);
    expect(summary.categoryBreakdown[0]?.amountMinor).toBe(50000);
  });
});

describe('Transaction Search, Filter & Sort', () => {
  const txs: Transaction[] = [
    makeTx({
      id: '1',
      title: 'Lunch',
      amountMinor: 3500,
      accountId: 'acc-1',
      occurredAt: '2026-12-05T12:00:00Z',
    }),
    makeTx({
      id: '2',
      title: 'Move to Savings',
      transactionType: 'transfer',
      amountMinor: 50000,
      accountId: 'acc-1',
      transferAccountId: 'acc-2',
      categoryId: null,
      occurredAt: '2026-12-12T12:00:00Z',
    }),
  ];

  it('filters transfers involving destination account and sorts by amount', () => {
    const result = filterAndSortTransactions(txs, {
      search: '',
      transactionType: 'all',
      categoryId: 'all',
      accountId: 'acc-2',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      sortBy: 'amount_desc',
    });

    expect(result.map((t) => t.id)).toEqual(['2']);
  });

  it('computes Monday-start week and custom date range bounds accurately', () => {
    const ref = new Date(2026, 11, 14); // Monday Dec 14, 2026
    const week = getPeriodDateRange('week', ref);
    expect(week.startDate).toBe('2026-12-14');
    expect(week.endDate).toBe('2026-12-20');

    const custom = getPeriodDateRange('custom', ref, '2026-12-20', '2026-12-01');
    expect(custom.startDate).toBe('2026-12-01');
    expect(custom.endDate).toBe('2026-12-20');
  });
});
