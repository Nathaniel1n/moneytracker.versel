/**
 * Display formatting utilities for MoneyTrack.
 * Note: Integer minor-unit / decimal arithmetic will be implemented in Phase 4 (`src/finance/`).
 */

/**
 * Formats an integer minor-unit amount (e.g., 1050 pesewas -> GHS 10.50) safely.
 */
export function formatMinorUnits(
  minorUnits: number,
  currencyCode: string,
  decimals = 2,
): string {
  const safeUnits = Number.isFinite(minorUnits) ? Math.trunc(minorUnits) : 0;
  const divisor = Math.pow(10, decimals);
  const major = safeUnits / divisor;

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(major);
  } catch {
    return `${currencyCode} ${major.toFixed(decimals)}`;
  }
}
