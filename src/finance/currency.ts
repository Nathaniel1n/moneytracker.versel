import { Decimal } from 'decimal.js';

import { SUPPORTED_CURRENCIES } from '@/constants/app';

export interface ExchangeRateValidation {
  valid: boolean;
  normalized?: string;
  error?: string;
}

export interface ExchangeRateSnapshot {
  reportingCurrency: string;
  exchangeRate: string;
  convertedAmountMinor: number;
  exchangeRateAt: string;
}

/**
 * Returns the minor-unit decimal precision for a supported currency (default 2).
 */
export function getCurrencyDecimals(currencyCode: string): number {
  const normalized = currencyCode.trim().toUpperCase();
  return (
    SUPPORTED_CURRENCIES.find((c) => c.code === normalized)?.minorUnitDecimals ?? 2
  );
}

/**
 * Validates a user-entered or provider-supplied decimal exchange rate string.
 * Enforces positive values and up to 8 fractional digits (matching numeric(18, 8)).
 */
export function validateExchangeRate(rawRate: string): ExchangeRateValidation {
  const trimmed = rawRate.trim().replace(/,/g, '');
  if (trimmed.length === 0) {
    return { valid: false, error: 'Exchange rate is required when currencies differ.' };
  }

  if (!/^\d+(?:\.\d{1,8})?$/.test(trimmed)) {
    return {
      valid: false,
      error: 'Enter a valid positive exchange rate with up to 8 decimal places.',
    };
  }

  try {
    const parsed = new Decimal(trimmed);
    if (!parsed.isFinite() || parsed.lte(0)) {
      return { valid: false, error: 'Exchange rate must be greater than zero.' };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, error: 'Enter a valid decimal exchange rate.' };
  }
}

/**
 * Converts an integer minor-unit amount from sourceCurrency to targetCurrency
 * using exact Decimal arithmetic (ROUND_HALF_UP) without JavaScript binary floats.
 */
export function convertMinorUnitsWithRate(
  amountMinor: number,
  sourceCurrency: string,
  targetCurrency: string,
  exchangeRate: string,
): number {
  const srcCode = sourceCurrency.trim().toUpperCase();
  const dstCode = targetCurrency.trim().toUpperCase();

  if (srcCode === dstCode && new Decimal(exchangeRate).eq(1)) {
    return Math.trunc(amountMinor);
  }

  const rateCheck = validateExchangeRate(exchangeRate);
  if (!rateCheck.valid || !rateCheck.normalized) {
    throw new Error(rateCheck.error ?? 'Invalid exchange rate.');
  }

  const srcScale = new Decimal(10).pow(getCurrencyDecimals(srcCode));
  const dstScale = new Decimal(10).pow(getCurrencyDecimals(dstCode));

  const majorSource = new Decimal(Math.trunc(amountMinor)).div(srcScale);
  const majorTarget = majorSource.mul(new Decimal(rateCheck.normalized));
  const minorTarget = majorTarget
    .mul(dstScale)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber();

  if (!Number.isSafeInteger(minorTarget)) {
    throw new Error('Converted amount exceeds safe integer range.');
  }

  return minorTarget;
}

/**
 * Builds an immutable historical exchange-rate snapshot for a transaction.
 * Never invents exchange rates: throws if currencies differ and no valid rate was supplied.
 */
export function buildExchangeRateSnapshot(params: {
  amountMinor: number;
  sourceCurrency: string;
  reportingCurrency: string;
  exchangeRate?: string;
  exchangeRateAt?: string;
}): ExchangeRateSnapshot {
  const src = params.sourceCurrency.trim().toUpperCase();
  const rep = params.reportingCurrency.trim().toUpperCase();
  const timestamp = params.exchangeRateAt ?? new Date().toISOString();

  if (src === rep) {
    return {
      reportingCurrency: rep,
      exchangeRate: '1',
      convertedAmountMinor: Math.trunc(params.amountMinor),
      exchangeRateAt: timestamp,
    };
  }

  const rateValidation = validateExchangeRate(params.exchangeRate ?? '');
  if (!rateValidation.valid || !rateValidation.normalized) {
    throw new Error(
      rateValidation.error ??
        `An explicit exchange rate from ${src} to ${rep} is required.`,
    );
  }

  const convertedAmountMinor = convertMinorUnitsWithRate(
    params.amountMinor,
    src,
    rep,
    rateValidation.normalized,
  );

  if (convertedAmountMinor <= 0) {
    throw new Error('Converted reporting amount must be greater than zero.');
  }

  return {
    reportingCurrency: rep,
    exchangeRate: rateValidation.normalized,
    convertedAmountMinor,
    exchangeRateAt: timestamp,
  };
}

/**
 * Exact integer minor-unit summation via Decimal to guard against large-value drift.
 */
export function sumMinorUnitsExact(amounts: readonly number[]): number {
  let total = new Decimal(0);
  for (const amount of amounts) {
    total = total.plus(Math.trunc(amount));
  }
  return total.toNumber();
}
