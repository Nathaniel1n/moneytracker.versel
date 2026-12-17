/**
 * Exact integer minor-unit monetary parsing and formatting helpers.
 * Avoids binary floating-point arithmetic (`parseFloat(...) * 100`) to prevent rounding drift.
 */

/**
 * Parses a decimal string (e.g. "19.99") into exact integer minor units (1999)
 * using pure string digit expansion. Returns null if the input is invalid.
 */
export function parseMajorToMinorUnits(
  rawValue: string,
  decimals = 2,
  options: { allowZero?: boolean; allowNegative?: boolean } = {},
): number | null {
  const { allowZero = false, allowNegative = false } = options;
  const trimmed = rawValue.trim().replace(/,/g, '');

  if (trimmed.length === 0) {
    return null;
  }

  const isNegative = trimmed.startsWith('-');
  if (isNegative && !allowNegative) {
    return null;
  }

  const unsigned = isNegative ? trimmed.slice(1) : trimmed;
  const pattern = new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`);
  if (!pattern.test(unsigned)) {
    return null;
  }

  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(decimals, '0');
  const combinedDigits = `${wholePart}${paddedFrac}`;

  const parsed = Number.parseInt(combinedDigits, 10);
  if (!Number.isSafeInteger(parsed)) {
    return null;
  }

  if (parsed === 0 && !allowZero) {
    return null;
  }

  return isNegative && parsed !== 0 ? -parsed : parsed;
}

/**
 * Converts integer minor units to an exact editable major-unit decimal string.
 */
export function minorUnitsToMajorString(minorUnits: number, decimals = 2): string {
  const safeUnits = Number.isFinite(minorUnits) ? Math.trunc(minorUnits) : 0;
  const isNegative = safeUnits < 0;
  const absStr = String(Math.abs(safeUnits)).padStart(decimals + 1, '0');
  const splitIndex = absStr.length - decimals;
  const whole = absStr.slice(0, splitIndex);
  const frac = absStr.slice(splitIndex);
  return `${isNegative ? '-' : ''}${whole}.${frac}`;
}
