/**
 * Input validation helpers for MoneyTrack forms and financial rules.
 */

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates that a required text field (e.g. transaction title, account name) is non-empty.
 */
export function validateRequiredText(
  value: string,
  fieldLabel: string,
  maxLength = 120,
): ValidationResult {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: `${fieldLabel} is required.` };
  }
  if (trimmed.length > maxLength) {
    return {
      valid: false,
      error: `${fieldLabel} must be ${maxLength} characters or fewer.`,
    };
  }
  return { valid: true };
}

/**
 * Validates a positive decimal monetary input string without converting via binary floats.
 * Accepts digits with up to `maxDecimals` fractional digits (default 2).
 */
export function validatePositiveAmount(
  rawValue: string,
  maxDecimals = 2,
): ValidationResult {
  const trimmed = rawValue.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: 'Amount is required.' };
  }

  const pattern = new RegExp(`^\\d+(?:\\.\\d{1,${maxDecimals}})?$`);
  if (!pattern.test(trimmed)) {
    return {
      valid: false,
      error: `Enter a valid positive number with up to ${maxDecimals} decimal places.`,
    };
  }

  const digitsOnly = trimmed.replace('.', '');
  if (/^0+$/.test(digitsOnly)) {
    return { valid: false, error: 'Amount must be greater than zero.' };
  }

  return { valid: true };
}

/**
 * Validates an ISO calendar date string in YYYY-MM-DD format.
 */
export function validateIsoDate(value: string): ValidationResult {
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return { valid: false, error: 'Date must be in YYYY-MM-DD format.' };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, error: 'Enter a valid calendar date.' };
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return { valid: false, error: 'Enter a valid calendar date.' };
  }

  return { valid: true };
}
