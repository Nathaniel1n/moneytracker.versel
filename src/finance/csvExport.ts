import { getCurrencyDecimals } from '@/finance/currency';
import { minorUnitsToMajorString } from '@/finance/money';
import { extractLocalDateKey, formatLocalTimeHm } from '@/finance/periods';
import type { FinancialReportData } from '@/finance/reports';
import type { Account, Category, Transaction } from '@/types/finance';

/**
 * Escapes a single CSV field per RFC-4180 and neutralizes spreadsheet formula injection
 * on untrusted text fields.
 */
export function escapeCsvField(rawValue: string, neutralizeFormula = true): string {
  let value = rawValue;
  if (neutralizeFormula && /^[=+\-@\t\r]/.test(value)) {
    value = `'${value}`;
  }
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function toCsvLines(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.join(',')).join('\r\n');
}

/**
 * Exports transaction history into an RFC-4180 CSV string with exact decimal amounts
 * and historical exchange-rate snapshots.
 */
export function generateTransactionsCsv(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  categories: readonly Category[],
): string {
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const header = [
    'Date',
    'Time',
    'Title',
    'Type',
    'Classification',
    'Account',
    'Destination Account',
    'Category',
    'Amount',
    'Currency',
    'Exchange Rate',
    'Converted Amount',
    'Reporting Currency',
    'Notes',
  ].map((h) => escapeCsvField(h, false));

  const rows: string[][] = [header];

  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    const accName = accountMap.get(tx.accountId)?.name ?? 'Unknown';
    const destName = tx.transferAccountId
      ? accountMap.get(tx.transferAccountId)?.name ?? 'Unknown'
      : '';
    const catName = tx.categoryId ? categoryMap.get(tx.categoryId)?.name ?? 'Uncategorized' : '';

    const srcAmount = minorUnitsToMajorString(
      tx.amountMinor,
      getCurrencyDecimals(tx.currency),
    );
    const repAmount = minorUnitsToMajorString(
      tx.convertedAmountMinor,
      getCurrencyDecimals(tx.reportingCurrency),
    );

    rows.push([
      escapeCsvField(extractLocalDateKey(tx.occurredAt), false),
      escapeCsvField(formatLocalTimeHm(new Date(tx.occurredAt)), false),
      escapeCsvField(tx.title, true),
      escapeCsvField(tx.transactionType, false),
      escapeCsvField(tx.classification, false),
      escapeCsvField(accName, true),
      escapeCsvField(destName, true),
      escapeCsvField(catName, true),
      escapeCsvField(srcAmount, false),
      escapeCsvField(tx.currency, false),
      escapeCsvField(tx.exchangeRate, false),
      escapeCsvField(repAmount, false),
      escapeCsvField(tx.reportingCurrency, false),
      escapeCsvField(tx.notes ?? '', true),
    ]);
  }

  return toCsvLines(rows);
}

/**
 * Exports a structured financial summary, category breakdown, budget performance,
 * and account balances report to CSV.
 */
export function generateFinancialReportCsv(report: FinancialReportData): string {
  const cur = report.summary.reportingCurrency;
  const dec = getCurrencyDecimals(cur);

  const rows: string[][] = [
    ['Section', 'Item', 'Amount', 'Currency', 'Details'].map((h) =>
      escapeCsvField(h, false),
    ),
    [
      'Summary',
      'Period',
      '',
      '',
      escapeCsvField(`${report.range.startDate} to ${report.range.endDate}`, false),
    ],
    [
      'Summary',
      'Total Income',
      minorUnitsToMajorString(report.summary.totalIncomeMinor, dec),
      cur,
      'Excludes transfers and borrowed funds',
    ],
    [
      'Summary',
      'Gross Expenses',
      minorUnitsToMajorString(report.summary.grossExpensesMinor, dec),
      cur,
      'Excludes transfers and savings transfers',
    ],
    [
      'Summary',
      'Refunds Applied',
      minorUnitsToMajorString(report.summary.totalRefundsMinor, dec),
      cur,
      'Subtracted from spending',
    ],
    [
      'Summary',
      'Net Expenses',
      minorUnitsToMajorString(report.summary.totalExpensesMinor, dec),
      cur,
      '',
    ],
    [
      'Summary',
      'Net Cash Flow',
      minorUnitsToMajorString(report.summary.netCashFlowMinor, dec),
      cur,
      '',
    ],
    [
      'Summary',
      'Net Balance',
      minorUnitsToMajorString(report.summary.netBalanceMinor, dec),
      cur,
      'Active accounts in reporting currency',
    ],
  ];

  for (const cat of report.summary.categoryBreakdown) {
    rows.push([
      'Category Spending',
      escapeCsvField(cat.categoryName, true),
      minorUnitsToMajorString(cat.amountMinor, dec),
      cur,
      `${cat.percentage}% of net expenses`,
    ]);
  }

  for (const b of report.budgetPerformance) {
    const bDec = getCurrencyDecimals(b.budget.currency);
    rows.push([
      'Budget Performance',
      escapeCsvField(b.categoryName, true),
      minorUnitsToMajorString(b.spentMinor, bDec),
      b.budget.currency,
      escapeCsvField(
        `Limit ${minorUnitsToMajorString(b.budget.limitMinor, bDec)} (${b.percentageUsed}% used, ${b.status})`,
        false,
      ),
    ]);
  }

  for (const acc of report.activeAccounts) {
    const aDec = getCurrencyDecimals(acc.currency);
    rows.push([
      'Account Balance',
      escapeCsvField(acc.name, true),
      minorUnitsToMajorString(acc.currentBalanceMinor, aDec),
      acc.currency,
      escapeCsvField(acc.accountType, false),
    ]);
  }

  return toCsvLines(rows);
}
