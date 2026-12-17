import { describe, expect, it } from '@jest/globals';

import {
  advanceRecurringDate,
  computeDueRecurringOccurrences,
  listUpcomingRecurringRules,
} from '@/finance/recurring';
import type { RecurringTransactionRule, Transaction } from '@/types/finance';

function makeRule(
  overrides: Partial<RecurringTransactionRule> = {},
): RecurringTransactionRule {
  return {
    id: 'rule-1',
    userId: 'user-1',
    accountId: 'acc-1',
    categoryId: 'cat-rent',
    title: 'Monthly Rent',
    notes: null,
    transactionType: 'expense',
    classification: 'standard',
    amountMinor: 150000,
    currency: 'GHS',
    frequency: 'monthly',
    startDate: '2026-01-31',
    endDate: null,
    nextRunDate: '2026-01-31',
    lastGeneratedFor: null,
    isActive: true,
    reminderEnabled: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeGeneratedTx(
  ruleId: string,
  occurrenceDate: string,
): Transaction {
  return {
    id: `tx-${occurrenceDate}`,
    userId: 'user-1',
    groupId: null,
    accountId: 'acc-1',
    transferAccountId: null,
    categoryId: 'cat-rent',
    title: 'Monthly Rent',
    notes: null,
    transactionType: 'expense',
    classification: 'standard',
    amountMinor: 150000,
    currency: 'GHS',
    reportingCurrency: 'GHS',
    exchangeRate: '1',
    convertedAmountMinor: 150000,
    exchangeRateAt: `${occurrenceDate}T09:00:00Z`,
    principalMinor: null,
    interestMinor: null,
    receiptUrl: null,
    destinationAmountMinor: null,
    destinationCurrency: null,
    transferExchangeRate: null,
    recurringRuleId: ruleId,
    recurringOccurrenceDate: occurrenceDate,
    occurredAt: `${occurrenceDate}T09:00:00Z`,
    version: 1,
    deletedAt: null,
    createdAt: `${occurrenceDate}T09:00:00Z`,
    updatedAt: `${occurrenceDate}T09:00:00Z`,
  };
}

describe('Phase 9 Recurring Transactions & Idempotency', () => {
  it('advances monthly and yearly dates cleanly across end-of-month and leap years', () => {
    expect(advanceRecurringDate('2026-01-31', 'monthly', 31)).toBe('2026-02-28');
    expect(advanceRecurringDate('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(advanceRecurringDate('2024-02-29', 'yearly', 29)).toBe('2025-02-28');
    expect(advanceRecurringDate('2026-12-01', 'weekly')).toBe('2026-12-08');
    expect(advanceRecurringDate('2026-12-14', 'daily')).toBe('2026-12-15');
  });

  it('generates due occurrences idempotently without duplicates across restarts or existing ledger items', () => {
    const rule = makeRule({
      frequency: 'monthly',
      startDate: '2026-10-01',
      nextRunDate: '2026-10-01',
    });

    const firstPass = computeDueRecurringOccurrences(rule, '2026-12-14', []);
    expect(firstPass.dueDates).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
    expect(firstPass.nextRunDate).toBe('2027-01-01');
    expect(firstPass.lastGeneratedFor).toBe('2026-12-01');

    // Simulate restart where transactions exist AND rule metadata updated
    const generatedTxs = firstPass.dueDates.map((d) => makeGeneratedTx(rule.id, d));
    const updatedRule = {
      ...rule,
      nextRunDate: firstPass.nextRunDate,
      lastGeneratedFor: firstPass.lastGeneratedFor,
    };
    const secondPass = computeDueRecurringOccurrences(
      updatedRule,
      '2026-12-14',
      generatedTxs,
    );
    expect(secondPass.dueDates).toEqual([]);

    // Even if rule metadata was stale (e.g., before sync), existing ledger occurrences prevent duplicates
    const staleRulePass = computeDueRecurringOccurrences(
      rule,
      '2026-12-14',
      generatedTxs,
    );
    expect(staleRulePass.dueDates).toEqual([]);
  });

  it('deactivates rules cleanly when endDate is passed', () => {
    const rule = makeRule({
      frequency: 'monthly',
      startDate: '2026-11-01',
      endDate: '2026-12-01',
      nextRunDate: '2026-11-01',
    });

    const result = computeDueRecurringOccurrences(rule, '2026-12-14', []);
    expect(result.dueDates).toEqual(['2026-11-01', '2026-12-01']);
    expect(result.shouldDeactivate).toBe(true);
  });

  it('lists active upcoming recurring rules within the 30-day horizon sorted by due date', () => {
    const rules: RecurringTransactionRule[] = [
      makeRule({ id: 'r-late', title: 'Later', nextRunDate: '2026-12-28' }),
      makeRule({ id: 'r-soon', title: 'Soon', nextRunDate: '2026-12-16' }),
      makeRule({ id: 'r-paused', title: 'Paused', nextRunDate: '2026-12-15', isActive: false }),
      makeRule({ id: 'r-far', title: 'Next Year', nextRunDate: '2027-03-01' }),
    ];

    const upcoming = listUpcomingRecurringRules(rules, '2026-12-14', 30);
    expect(upcoming.map((r) => r.id)).toEqual(['r-soon', 'r-late']);
  });
});
