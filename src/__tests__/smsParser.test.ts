import { describe, expect, it } from '@jest/globals';

import {
  buildSmsReceiptTag,
  isDuplicateSmsTransaction,
  matchAccountForSms,
  matchCategoryForSms,
  parseBankOrMomoSms,
  parseMultipleSmsAlerts,
} from '@/finance/smsParser';
import type { Account, Category, Transaction } from '@/types/finance';

const SAMPLE_ACCOUNTS: Account[] = [
  {
    id: 'acc-fidelity',
    userId: 'u1',
    name: 'Fidelity Savings',
    accountType: 'bank',
    currency: 'GHS',
    openingBalanceMinor: 500000,
    currentBalanceMinor: 500000,
    isArchived: false,
    institutionCode: 'fidelity',
    institutionName: 'Fidelity Bank',
    logoUrl: 'https://www.fidelitybank.com.gh/favicon.ico',
    version: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'acc-momo',
    userId: 'u1',
    name: 'MTN MoMo Wallet',
    accountType: 'mobile_money',
    currency: 'GHS',
    openingBalanceMinor: 100000,
    currentBalanceMinor: 100000,
    isArchived: false,
    institutionCode: 'mtn_momo',
    institutionName: 'MTN MoMo',
    logoUrl: null,
    version: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
];

const SAMPLE_CATEGORIES: Category[] = [
  {
    id: 'cat-salary',
    userId: 'u1',
    name: 'Salary',
    categoryType: 'income',
    icon: 'briefcase-outline',
    color: '#15803D',
    isDefault: true,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'cat-food',
    userId: 'u1',
    name: 'Food',
    categoryType: 'expense',
    icon: 'restaurant-outline',
    color: '#EA580C',
    isDefault: true,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'cat-utilities',
    userId: 'u1',
    name: 'Utilities',
    categoryType: 'expense',
    icon: 'flash-outline',
    color: '#CA8A04',
    isDefault: true,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
];

describe('Bank & Mobile Money SMS Parser', () => {
  it('parses Fidelity Bank Ghana debit alerts and matches Fidelity Bank account', () => {
    const sms =
      'Fidelity Bank Alert: Your account 201****8912 has been DEBITED with GHS 450.00 on 2026-12-15 10:15. Desc: POS PURCHASE SHOPRITE ACCRA MALL. Avail Bal: GHS 3,550.00. Ref: FBL982341.';
    const parsed = parseBankOrMomoSms(sms);

    expect(parsed).not.toBeNull();
    expect(parsed!.transactionType).toBe('expense');
    expect(parsed!.amountMinor).toBe(45000);
    expect(parsed!.currency).toBe('GHS');
    expect(parsed!.institutionCode).toBe('fidelity');
    expect(parsed!.referenceId).toBe('FBL982341');
    expect(parsed!.title).toContain('POS PURCHASE SHOPRITE');

    expect(matchAccountForSms(parsed!, SAMPLE_ACCOUNTS)?.id).toBe('acc-fidelity');
    expect(matchCategoryForSms(parsed!, SAMPLE_CATEGORIES)?.id).toBe('cat-food');
  });

  it('parses Fidelity Bank credit alerts as income and detects salary category', () => {
    const sms =
      'Fidelity Bank: Your Acct 201****8912 has been CREDITED with GHS 4,200.00 on 15/12/2026. Desc: SALARY DEC 2026. Bal: GHS 7,750.00. Ref: FBL990011.';
    const parsed = parseBankOrMomoSms(sms);

    expect(parsed).not.toBeNull();
    expect(parsed!.transactionType).toBe('income');
    expect(parsed!.amountMinor).toBe(420000);
    expect(parsed!.institutionCode).toBe('fidelity');
    expect(matchCategoryForSms(parsed!, SAMPLE_CATEGORIES)?.id).toBe('cat-salary');
  });

  it('parses MTN MoMo payment made with fee without confusing balance for amount', () => {
    const sms =
      'Payment made for GHS 85.50 to ECG PREPAID via MTN MoMo. Current Balance: GHS 1,164.50. Fee charged: GHS 0.50. Transaction ID: 9812345678.';
    const parsed = parseBankOrMomoSms(sms);

    expect(parsed).not.toBeNull();
    expect(parsed!.transactionType).toBe('expense');
    expect(parsed!.amountMinor).toBe(8550);
    expect(parsed!.feeMinor).toBe(50);
    expect(parsed!.institutionCode).toBe('mtn_momo');
    expect(parsed!.referenceId).toBe('9812345678');

    expect(matchAccountForSms(parsed!, SAMPLE_ACCOUNTS)?.id).toBe('acc-momo');
    expect(matchCategoryForSms(parsed!, SAMPLE_CATEGORIES)?.id).toBe('cat-utilities');
  });

  it('parses Telecel Cash received SMS as income', () => {
    const sms =
      '000001234567890 Confirmed. You have received GHS 120.00 from KOJO ADJEI on Telecel Cash. Your new balance is GHS 420.00.';
    const parsed = parseBankOrMomoSms(sms);

    expect(parsed).not.toBeNull();
    expect(parsed!.transactionType).toBe('income');
    expect(parsed!.amountMinor).toBe(12000);
    expect(parsed!.institutionCode).toBe('telecel_cash');
    expect(parsed!.referenceId).toBe('000001234567890');
  });

  it('parses multiple alerts separated by blank lines and flags duplicate reference IDs', () => {
    const block = [
      'Payment received for GHS 250.00 from KWAME MENSAH via MTN MoMo. Transaction ID: 4582910384.',
      '',
      'Fidelity Bank: Your account has been DEBITED with GHS 100.00. Desc: ATM Withdrawal. Ref: FBL771122.',
    ].join('\n');

    const items = parseMultipleSmsAlerts(block);
    expect(items).toHaveLength(2);
    expect(items[0].transactionType).toBe('income');
    expect(items[1].transactionType).toBe('expense');

    const existingTx: Transaction = {
      id: 'tx-1',
      userId: 'u1',
      groupId: null,
      accountId: 'acc-momo',
      transferAccountId: null,
      categoryId: 'cat-salary',
      title: 'Existing',
      notes: null,
      transactionType: 'income',
      classification: 'standard',
      amountMinor: 25000,
      currency: 'GHS',
      reportingCurrency: 'GHS',
      exchangeRate: '1',
      convertedAmountMinor: 25000,
      exchangeRateAt: '2026-12-15T10:00:00Z',
      principalMinor: null,
      interestMinor: null,
      receiptUrl: buildSmsReceiptTag('4582910384'),
      destinationAmountMinor: null,
      destinationCurrency: null,
      transferExchangeRate: null,
      recurringRuleId: null,
      recurringOccurrenceDate: null,
      occurredAt: '2026-12-15T10:00:00Z',
      version: 1,
      deletedAt: null,
      createdAt: '2026-12-15T10:00:00Z',
      updatedAt: '2026-12-15T10:00:00Z',
    };

    expect(isDuplicateSmsTransaction(items[0], [existingTx])).toBe(true);
    expect(isDuplicateSmsTransaction(items[1], [existingTx])).toBe(false);
  });

  it('returns null for non-payment text messages', () => {
    expect(parseBankOrMomoSms('Hey, are we still meeting at 5pm?')).toBeNull();
  });
});
