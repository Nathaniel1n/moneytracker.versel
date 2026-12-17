import { describe, expect, it } from '@jest/globals';

import { formatMinorUnits } from '@/utils/format';
import {
  validateIsoDate,
  validatePositiveAmount,
  validateRequiredText,
} from '@/utils/validation';

describe('Input Validation Helpers', () => {
  describe('validateRequiredText', () => {
    it('rejects empty or whitespace-only text', () => {
      expect(validateRequiredText('', 'Title').valid).toBe(false);
      expect(validateRequiredText('   ', 'Title').valid).toBe(false);
    });

    it('rejects text exceeding maxLength', () => {
      const longTitle = 'A'.repeat(121);
      expect(validateRequiredText(longTitle, 'Title', 120).valid).toBe(false);
    });

    it('accepts valid trimmed text', () => {
      expect(validateRequiredText('Groceries', 'Title')).toEqual({ valid: true });
    });
  });

  describe('validatePositiveAmount', () => {
    it('rejects zero, negative, non-numeric, and overly precise amounts', () => {
      expect(validatePositiveAmount('').valid).toBe(false);
      expect(validatePositiveAmount('0').valid).toBe(false);
      expect(validatePositiveAmount('0.00').valid).toBe(false);
      expect(validatePositiveAmount('-25').valid).toBe(false);
      expect(validatePositiveAmount('12.345').valid).toBe(false);
      expect(validatePositiveAmount('abc').valid).toBe(false);
    });

    it('accepts valid positive amounts', () => {
      expect(validatePositiveAmount('1').valid).toBe(true);
      expect(validatePositiveAmount('125.5').valid).toBe(true);
      expect(validatePositiveAmount('1000.00').valid).toBe(true);
    });
  });

  describe('validateIsoDate', () => {
    it('rejects malformed and impossible calendar dates', () => {
      expect(validateIsoDate('14/12/2026').valid).toBe(false);
      expect(validateIsoDate('2026-02-30').valid).toBe(false);
      expect(validateIsoDate('2026-13-01').valid).toBe(false);
    });

    it('accepts valid YYYY-MM-DD dates including leap days', () => {
      expect(validateIsoDate('2024-02-29').valid).toBe(true);
      expect(validateIsoDate('2026-12-14').valid).toBe(true);
    });
  });
});

describe('formatMinorUnits', () => {
  it('formats zero and minor-unit amounts cleanly', () => {
    const zeroFormatted = formatMinorUnits(0, 'GHS');
    const positiveFormatted = formatMinorUnits(65000, 'GHS');

    expect(zeroFormatted).toContain('0.00');
    expect(positiveFormatted).toContain('650.00');
  });
});
