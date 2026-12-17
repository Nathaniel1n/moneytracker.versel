import { formatLocalIsoDate } from '@/finance/periods';
import type {
  RecurrenceFrequency,
  RecurringTransactionRule,
  Transaction,
} from '@/types/finance';

export interface DueOccurrencesResult {
  dueDates: string[];
  nextRunDate: string;
  lastGeneratedFor: string | null;
  shouldDeactivate: boolean;
}

function daysInMonth(year: number, monthZeroBased: number): number {
  return new Date(year, monthZeroBased + 1, 0).getDate();
}

function parseIsoParts(dateStr: string): [number, number, number] {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  return [y || 2026, (m || 1) - 1, d || 1];
}

/**
 * Advances a YYYY-MM-DD calendar date by one recurrence interval while preserving
 * the anchor day-of-month cleanly across short months and leap years.
 */
export function advanceRecurringDate(
  currentDateStr: string,
  frequency: RecurrenceFrequency,
  anchorDay?: number,
): string {
  const [year, month, day] = parseIsoParts(currentDateStr);
  const targetDay = anchorDay ?? day;

  switch (frequency) {
    case 'daily': {
      return formatLocalIsoDate(new Date(year, month, day + 1));
    }
    case 'weekly': {
      return formatLocalIsoDate(new Date(year, month, day + 7));
    }
    case 'monthly': {
      const nextMonthTotal = month + 1;
      const nextYear = year + Math.floor(nextMonthTotal / 12);
      const nextMonth = nextMonthTotal % 12;
      const clampedDay = Math.min(targetDay, daysInMonth(nextYear, nextMonth));
      return formatLocalIsoDate(new Date(nextYear, nextMonth, clampedDay));
    }
    case 'yearly': {
      const nextYear = year + 1;
      const clampedDay = Math.min(targetDay, daysInMonth(nextYear, month));
      return formatLocalIsoDate(new Date(nextYear, month, clampedDay));
    }
  }
}

/**
 * Computes due occurrence dates up to `todayDateStr` idempotently.
 * Skips dates already generated (`lastGeneratedFor` or existing transactions).
 */
export function computeDueRecurringOccurrences(
  rule: RecurringTransactionRule,
  todayDateStr: string,
  existingTransactions: readonly Transaction[],
  maxBatch = 60,
): DueOccurrencesResult {
  if (!rule.isActive) {
    return {
      dueDates: [],
      nextRunDate: rule.nextRunDate,
      lastGeneratedFor: rule.lastGeneratedFor,
      shouldDeactivate: false,
    };
  }

  const existingKeys = new Set<string>();
  for (const tx of existingTransactions) {
    if (tx.recurringRuleId && tx.recurringOccurrenceDate) {
      existingKeys.add(`${tx.recurringRuleId}:${tx.recurringOccurrenceDate}`);
    }
  }

  const [, , anchorDay] = parseIsoParts(rule.startDate);
  let cursor = rule.nextRunDate < rule.startDate ? rule.startDate : rule.nextRunDate;
  const dueDates: string[] = [];
  let lastGenerated = rule.lastGeneratedFor;
  let iterations = 0;

  while (cursor <= todayDateStr && iterations < maxBatch) {
    if (rule.endDate && cursor > rule.endDate) {
      return {
        dueDates,
        nextRunDate: cursor,
        lastGeneratedFor: lastGenerated,
        shouldDeactivate: true,
      };
    }

    const alreadyGeneratedByTimestamp =
      rule.lastGeneratedFor !== null && cursor <= rule.lastGeneratedFor;
    const alreadyInLedger = existingKeys.has(`${rule.id}:${cursor}`);

    if (!alreadyGeneratedByTimestamp && !alreadyInLedger) {
      dueDates.push(cursor);
    }

    if (!lastGenerated || cursor > lastGenerated) {
      lastGenerated = cursor;
    }

    cursor = advanceRecurringDate(cursor, rule.frequency, anchorDay);
    iterations += 1;
  }

  const shouldDeactivate = rule.endDate !== null && cursor > rule.endDate;

  return {
    dueDates,
    nextRunDate: cursor,
    lastGeneratedFor: lastGenerated,
    shouldDeactivate,
  };
}

/**
 * Returns active recurring rules scheduled within the next `horizonDays` days.
 */
export function listUpcomingRecurringRules(
  rules: readonly RecurringTransactionRule[],
  todayDateStr: string,
  horizonDays = 30,
): RecurringTransactionRule[] {
  const [y, m, d] = parseIsoParts(todayDateStr);
  const horizonEnd = formatLocalIsoDate(new Date(y, m, d + horizonDays));

  return rules
    .filter((rule) => {
      if (!rule.isActive) return false;
      if (rule.nextRunDate < todayDateStr || rule.nextRunDate > horizonEnd) return false;
      if (rule.endDate && rule.nextRunDate > rule.endDate) return false;
      return true;
    })
    .sort((a, b) => a.nextRunDate.localeCompare(b.nextRunDate));
}
