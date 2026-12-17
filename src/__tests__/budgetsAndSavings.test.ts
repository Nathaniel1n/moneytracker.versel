import { describe, expect, it } from '@jest/globals';

import {
  computeBudgetProgressList,
  computeMonthlyBudgetTotals,
  shiftMonthKey,
} from '@/finance/budgets';
import { computeSavingsGoalProgressList } from '@/finance/savings';
import type {
  Budget,
  Category,
  SavingsContribution,
  SavingsGoal,
  Transaction,
} from '@/types/finance';

function makeCategory(id: string, name: string): Category {
  return {
    id,
    userId: 'user-1',
    name,
    categoryType: 'expense',
    icon: 'restaurant-outline',
    color: '#EA580C',
    isDefault: true,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };
}

function makeBudget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: 'b-food',
    userId: 'user-1',
    categoryId: 'cat-food',
    monthKey: '2026-12',
    limitMinor: 100000, // GHS 1,000.00
    currency: 'GHS',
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
    title: 'Expense',
    notes: null,
    transactionType: 'expense',
    classification: 'standard',
    amountMinor: 65000,
    currency: 'GHS',
    reportingCurrency: 'GHS',
    exchangeRate: '1',
    convertedAmountMinor: 65000,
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

describe('Phase 5 Budget Calculations', () => {
  const categories = [
    makeCategory('cat-food', 'Food'),
    makeCategory('cat-transport', 'Transport'),
    makeCategory('cat-util', 'Utilities'),
  ];

  it('computes exact spent, remaining, and percentage used for monthly budgets', () => {
    const budgets = [makeBudget()];
    const txs = [
      makeTx({ id: '1', amountMinor: 75000 }),
      // Refund reduces spent by GHS 100 -> net GHS 650 spent
      makeTx({
        id: '2',
        transactionType: 'income',
        classification: 'refund',
        amountMinor: 10000,
      }),
      // Savings transfer must not inflate budget spending
      makeTx({
        id: '3',
        classification: 'savings_transfer',
        amountMinor: 50000,
      }),
    ];

    const list = computeBudgetProgressList(budgets, txs, categories, '2026-12');
    expect(list).toHaveLength(1);
    expect(list[0]?.spentMinor).toBe(65000);
    expect(list[0]?.remainingMinor).toBe(35000);
    expect(list[0]?.percentageUsed).toBe(65);
    expect(list[0]?.status).toBe('ok');
  });

  it('triggers warning at >=80% and exceeded at >=100%, while respecting multi-currency snapshots', () => {
    const budgets = [
      makeBudget({ id: 'b-food', categoryId: 'cat-food', limitMinor: 100000 }),
      makeBudget({ id: 'b-trans', categoryId: 'cat-transport', limitMinor: 50000 }),
    ];

    const txs = [
      // Food: USD 55 @ 15 -> GHS 825 (83% -> warning)
      makeTx({
        id: '1',
        categoryId: 'cat-food',
        currency: 'USD',
        reportingCurrency: 'GHS',
        amountMinor: 5500,
        exchangeRate: '15',
        convertedAmountMinor: 82500,
      }),
      // Unconverted EUR expense should be flagged, not added 1:1
      makeTx({
        id: '2',
        categoryId: 'cat-food',
        currency: 'EUR',
        reportingCurrency: 'EUR',
        amountMinor: 1000,
        convertedAmountMinor: 1000,
      }),
      // Transport: GHS 600 / 500 -> exceeded
      makeTx({
        id: '3',
        categoryId: 'cat-transport',
        amountMinor: 60000,
      }),
    ];

    const list = computeBudgetProgressList(budgets, txs, categories, '2026-12');
    const transport = list.find((b) => b.budget.id === 'b-trans');
    const food = list.find((b) => b.budget.id === 'b-food');

    expect(transport?.status).toBe('exceeded');
    expect(transport?.remainingMinor).toBe(-10000);
    expect(food?.status).toBe('warning');
    expect(food?.percentageUsed).toBe(83);
    expect(food?.unconvertedCurrencies).toEqual(['EUR']);

    const totals = computeMonthlyBudgetTotals(list, '2026-12', 'GHS');
    expect(totals.totalLimitMinor).toBe(150000);
    expect(totals.totalSpentMinor).toBe(142500);
    expect(totals.warningCount).toBe(1);
    expect(totals.exceededCount).toBe(1);
  });

  it('shifts month keys cleanly across year boundaries', () => {
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
  });
});

describe('Phase 5 Savings Goals & Contributions', () => {
  it('computes goal progress, remaining target, and completion accurately', () => {
    const goals: SavingsGoal[] = [
      {
        id: 'goal-1',
        userId: 'user-1',
        name: 'Emergency Fund',
        targetMinor: 500000, // GHS 5,000
        currency: 'GHS',
        targetDate: '2027-06-01',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const contributions: SavingsContribution[] = [
      {
        id: 'c-1',
        userId: 'user-1',
        goalId: 'goal-1',
        accountId: 'acc-savings',
        transactionId: 'tx-transfer-1',
        amountMinor: 150000,
        currency: 'GHS',
        contributedAt: '2026-12-05T10:00:00Z',
        notes: 'December deposit',
        createdAt: '2026-12-05T10:00:00Z',
        updatedAt: '2026-12-05T10:00:00Z',
      },
      {
        id: 'c-2',
        userId: 'user-1',
        goalId: 'goal-1',
        accountId: null,
        transactionId: null,
        amountMinor: 100000,
        currency: 'GHS',
        contributedAt: '2026-12-12T10:00:00Z',
        notes: 'Bonus allocation',
        createdAt: '2026-12-12T10:00:00Z',
        updatedAt: '2026-12-12T10:00:00Z',
      },
    ];

    const progress = computeSavingsGoalProgressList(goals, contributions);
    expect(progress).toHaveLength(1);
    expect(progress[0]?.contributedMinor).toBe(250000);
    expect(progress[0]?.remainingMinor).toBe(250000);
    expect(progress[0]?.percentage).toBe(50);
    expect(progress[0]?.isCompleted).toBe(false);
  });
});
