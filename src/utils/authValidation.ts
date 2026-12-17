import { validateRequiredText, type ValidationResult } from '@/utils/validation';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validates an email address for authentication forms.
 */
export function validateEmail(rawEmail: string): ValidationResult {
  const email = rawEmail.trim();
  if (email.length === 0) {
    return { valid: false, error: 'Email address is required.' };
  }
  if (email.length > 254 || !EMAIL_REGEX.test(email)) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  return { valid: true };
}

/**
 * Enforces baseline password strength (minimum 8 chars, at least 1 letter and 1 digit).
 */
export function validatePassword(password: string): ValidationResult {
  if (password.length < 8) {
    return {
      valid: false,
      error: 'Password must be at least 8 characters long.',
    };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return {
      valid: false,
      error: 'Password must include at least one letter and one number.',
    };
  }
  return { valid: true };
}

/**
 * Validates that password confirmation matches the primary password.
 */
export function validatePasswordConfirmation(
  password: string,
  confirmPassword: string,
): ValidationResult {
  if (confirmPassword.length === 0) {
    return { valid: false, error: 'Please confirm your password.' };
  }
  if (password !== confirmPassword) {
    return { valid: false, error: 'Passwords do not match.' };
  }
  return { valid: true };
}

/**
 * Validates user full name for sign-up and profile updates.
 */
export function validateFullName(fullName: string): ValidationResult {
  return validateRequiredText(fullName, 'Full name', 80);
}
