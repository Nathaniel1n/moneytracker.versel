/**
 * Application-wide constants and phase roadmap metadata for MoneyTrack.
 */

export const APP_NAME = 'MoneyTrack';
export const APP_TAGLINE = 'Personal & Household Finance';

export type ImplementationPhaseId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface CurrencyMetadata {
  code: string;
  name: string;
  symbol: string;
  minorUnitDecimals: number;
}

/**
 * Supported currency catalog referenced across accounts, budgets, and reports.
 * Actual conversion rates are stored per-transaction in later phases and never invented.
 */
export const SUPPORTED_CURRENCIES: readonly CurrencyMetadata[] = [
  { code: 'GHS', name: 'Ghanaian Cedi', symbol: 'GHS', minorUnitDecimals: 2 },
  { code: 'USD', name: 'US Dollar', symbol: '$', minorUnitDecimals: 2 },
  { code: 'EUR', name: 'Euro', symbol: '€', minorUnitDecimals: 2 },
  { code: 'GBP', name: 'British Pound', symbol: '£', minorUnitDecimals: 2 },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', minorUnitDecimals: 2 },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KES', minorUnitDecimals: 2 },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', minorUnitDecimals: 2 },
] as const;

export const DEFAULT_CURRENCY_CODE = 'GHS';
