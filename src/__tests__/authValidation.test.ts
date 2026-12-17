import { describe, expect, it } from '@jest/globals';

import {
  validateEmail,
  validateFullName,
  validatePassword,
  validatePasswordConfirmation,
} from '@/utils/authValidation';

describe('Authentication Validation Helpers', () => {
  describe('validateEmail', () => {
    it('rejects empty and malformed email addresses', () => {
      expect(validateEmail('').valid).toBe(false);
      expect(validateEmail('   ').valid).toBe(false);
      expect(validateEmail('not-an-email').valid).toBe(false);
      expect(validateEmail('user@domain').valid).toBe(false);
    });

    it('accepts valid email addresses', () => {
      expect(validateEmail('ama.mensah@example.com')).toEqual({ valid: true });
    });
  });

  describe('validatePassword', () => {
    it('enforces minimum length, letter, and digit requirements', () => {
      expect(validatePassword('short1').valid).toBe(false);
      expect(validatePassword('onlyletters').valid).toBe(false);
      expect(validatePassword('12345678').valid).toBe(false);
    });

    it('accepts strong passwords', () => {
      expect(validatePassword('MoneyTrack2026').valid).toBe(true);
    });
  });

  describe('validatePasswordConfirmation', () => {
    it('rejects empty or mismatched confirmation passwords', () => {
      expect(validatePasswordConfirmation('Secret123', '').valid).toBe(false);
      expect(validatePasswordConfirmation('Secret123', 'Secret124').valid).toBe(false);
    });

    it('accepts matching passwords', () => {
      expect(validatePasswordConfirmation('Secret123', 'Secret123').valid).toBe(true);
    });
  });

  describe('validateFullName', () => {
    it('rejects blank names and accepts valid names', () => {
      expect(validateFullName('   ').valid).toBe(false);
      expect(validateFullName('Ama Mensah').valid).toBe(true);
    });
  });
});
