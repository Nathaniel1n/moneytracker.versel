import { describe, expect, it } from '@jest/globals';

import {
  buildExchangeRateSnapshot,
  convertMinorUnitsWithRate,
  sumMinorUnitsExact,
  validateExchangeRate,
} from '@/finance/currency';
import {
  computeAccountBalanceMinor,
  computePeriodFinancialSummary,
} from '@/finance/ledger';
import type { Account, Category, Transaction } from '@/types/finance';

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc-ghs',
    userId: 'user-1',
    name: 'GHS Bank',
    accountType: 'bank',
    currency: 'GHS',
    openingBalanceMinor: 500000,
    currentBalanceMinor: 500000,
    isArchived: false,
    version: 1,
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
    accountId: 'acc-ghs',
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

describe('Phase 4 Decimal & Multi-Currency Accuracy', () => {
  describe('validateExchangeRate', () => {
    it('rejects empty, zero, negative, and malformed rates', () => {
      expect(validateExchangeRate('').valid).toBe(false);
      expect(validateExchangeRate('0').valid).toBe(false);
      expect(validateExchangeRate('-15.5').valid).toBe(false);
      expect(validateExchangeRate('1.123456789').valid).toBe(false);
      expect(validateExchangeRate('abc').valid).toBe(false);
    });

    it('accepts valid positive decimal exchange rates', () => {
      expect(validateExchangeRate('15.50')).toEqual({ valid: true, normalized: '15.5' });
      expect(validateExchangeRate('0.06451613')).toEqual({
        valid: true,
        normalized: '0.06451613',
      });
    });
  });

  describe('convertMinorUnitsWithRate', () => {
    it('avoids IEEE-754 floating-point drift on decimal multiplication', () => {
      // In binary float: 19.99 * 15.5 * 100 = 30984.499999999996 (rounds to 30984!)
      // Exact Decimal: 19.99 * 15.5 = 309.845 -> ROUND_HALF_UP -> 30985 minor units
      const converted = convertMinorUnitsWithRate(1999, 'USD', 'GHS', '15.5');
      expect(converted).toBe(30985);
    });
  });

  describe('buildExchangeRateSnapshot', () => {
    it('never invents exchange rates when currencies differ without an explicit rate', () => {
      expect(() =>
        buildExchangeRateSnapshot({
          amountMinor: 5000,
          sourceCurrency: 'USD',
          reportingCurrency: 'GHS',
        }),
      ).toThrow();
    });

    it('creates deterministic 1:1 snapshots when currencies match and preserves timestamps', () => {
      const fixedTs = '2026-12-01T08:00:00.000Z';
      expect(
        buildExchangeRateSnapshot({
          amountMinor: 25000,
          sourceCurrency: 'GHS',
          reportingCurrency: 'GHS',
          exchangeRateAt: fixedTs,
        }),
      ).toEqual({
        reportingCurrency: 'GHS',
        exchangeRate: '1',
        convertedAmountMinor: 25000,
        exchangeRateAt: fixedTs,
      });
    });
  });

  describe('Cross-Currency Transfers & Account Balances', () => {
    it('debits source currency minor units and credits destination converted minor units', () => {
      const transferTx = makeTx({
        id: 'tx-cross',
        transactionType: 'transfer',
        accountId: 'acc-usd',
        transferAccountId: 'acc-ghs',
        categoryId: null,
        amountMinor: 10000, // USD 100.00
        currency: 'USD',
        reportingCurrency: 'USD',
        convertedAmountMinor: 10000,
        destinationAmountMinor: 155000, // GHS 1,550.00 @ 15.50
        destinationCurrency: 'GHS',
        transferExchangeRate: '15.5',
      });

      const usdBalance = computeAccountBalanceMinor(50000, 'acc-usd', [transferTx]);
      const ghsBalance = computeAccountBalanceMinor(100000, 'acc-ghs', [transferTx]);

      expect(usdBalance).toBe(40000);  // USD 500 - 100 = USD 400.00
      expect(ghsBalance).toBe(255000); // GHS 1000 + 1550 = GHS 2,550.00
    });
  });

  describe('Historical Snapshot Preservation & Multi-Currency Refunds', () => {
    const categories: Category[] = [
      {
        id: 'cat-food',
        userId: 'user-1',
        name: 'Food',
        categoryType: 'expense',
        icon: 'restaurant-outline',
        color: '#EA580C',
        isDefault: true,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    it('uses historical converted snapshots and applies multi-currency refunds accurately', () => {
      const range = { startDate: '2026-12-01', endDate: '2026-12-31', label: 'This Month' };
      const accounts = [makeAccount()];

      const txs: Transaction[] = [
        // Historical USD expense recorded at rate 15.0 -> GHS 1,500.00
        makeTx({
          id: 'exp-usd-old',
          transactionType: 'expense',
          amountMinor: 10000,
          currency: 'USD',
          reportingCurrency: 'GHS',
          exchangeRate: '15',
          convertedAmountMinor: 150000,
          exchangeRateAt: '2026-12-02T10:00:00Z',
        }),
        // Refund in USD recorded at rate 16.0 -> GHS 320.00
        makeTx({
          id: 'ref-usd',
          transactionType: 'income',
          classification: 'refund',
          amountMinor: 2000,
          currency: 'USD',
          reportingCurrency: 'GHS',
          exchangeRate: '16',
          convertedAmountMinor: 32000,
          exchangeRateAt: '2026-12-10T10:00:00Z',
        }),
      ];

      const summary = computePeriodFinancialSummary(txs, accounts, categories, range, 'GHS');

      expect(summary.grossExpensesMinor).toBe(150000);
      expect(summary.totalRefundsMinor).toBe(32000);
      expect(summary.totalExpensesMinor).toBe(118000); // 1500 - 320
      expect(summary.unconvertedTransactionCurrencies).toEqual([]);
    });
  });

  it('sums minor units accurately without drift', () => {
    expect(sumMinorUnitsExact([1999, 3001, 50000])).toBe(55000);
  });
});
