import type { ReportingPeriodKey } from '@/types/finance';
import { validateIsoDate } from '@/utils/validation';

export interface DateRangeBounds {
  startDate: string; // YYYY-MM-DD (inclusive)
  endDate: string;   // YYYY-MM-DD (inclusive)
  label: string;
}

export function formatLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatLocalTimeHm(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Resolves start and end YYYY-MM-DD bounds for the selected reporting period.
 */
export function getPeriodDateRange(
  period: ReportingPeriodKey,
  referenceDate = new Date(),
  customStart?: string,
  customEnd?: string,
): DateRangeBounds {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();

  switch (period) {
    case 'week': {
      // Monday-start week
      const dayOfWeek = referenceDate.getDay();
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const monday = new Date(year, month, referenceDate.getDate() + diffToMonday);
      const sunday = new Date(
        monday.getFullYear(),
        monday.getMonth(),
        monday.getDate() + 6,
      );
      return {
        startDate: formatLocalIsoDate(monday),
        endDate: formatLocalIsoDate(sunday),
        label: 'This Week',
      };
    }

    case 'month': {
      const start = new Date(year, month, 1);
      const end = new Date(year, month + 1, 0);
      return {
        startDate: formatLocalIsoDate(start),
        endDate: formatLocalIsoDate(end),
        label: 'This Month',
      };
    }

    case 'year': {
      const start = new Date(year, 0, 1);
      const end = new Date(year, 11, 31);
      return {
        startDate: formatLocalIsoDate(start),
        endDate: formatLocalIsoDate(end),
        label: String(year),
      };
    }

    case 'custom': {
      const fallbackStart = formatLocalIsoDate(new Date(year, month, 1));
      const fallbackEnd = formatLocalIsoDate(referenceDate);
      const validStart =
        customStart && validateIsoDate(customStart).valid ? customStart : fallbackStart;
      const validEnd =
        customEnd && validateIsoDate(customEnd).valid ? customEnd : fallbackEnd;
      const orderedStart = validStart <= validEnd ? validStart : validEnd;
      const orderedEnd = validStart <= validEnd ? validEnd : validStart;
      return {
        startDate: orderedStart,
        endDate: orderedEnd,
        label: `${orderedStart} to ${orderedEnd}`,
      };
    }
  }
}

/**
 * Extracts local YYYY-MM-DD from an ISO timestamp string.
 */
export function extractLocalDateKey(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp.slice(0, 10);
  }
  return formatLocalIsoDate(parsed);
}

/**
 * Combines a YYYY-MM-DD date and optional HH:MM time into an ISO-8601 UTC timestamp.
 */
export function combineDateAndTimeToIso(dateStr: string, timeStr = '12:00'): string {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const [hh, mm] = timeStr.split(':').map((n) => Number.parseInt(n, 10));
  const localDate = new Date(
    y,
    (m || 1) - 1,
    d || 1,
    Number.isFinite(hh) ? hh : 12,
    Number.isFinite(mm) ? mm : 0,
    0,
    0,
  );
  return localDate.toISOString();
}
