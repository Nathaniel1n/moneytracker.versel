/**
 * Maps raw Supabase / Local SQL API authentication and database errors to clear, safe user messages.
 */
export function mapSupabaseError(error: unknown, fallbackMessage: string): string {
  if (!error || typeof error !== 'object') {
    return fallbackMessage;
  }

  const rawMessage =
    'message' in error && typeof error.message === 'string' ? error.message : '';
  const lower = rawMessage.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address using the verification link before signing in.';
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'An account with this email address already exists.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return 'Please choose a stronger password (at least 8 characters with letters and numbers).';
  }
  if (
    lower.includes('otp_expired') ||
    lower.includes('token has expired') ||
    lower.includes('link is invalid or has expired') ||
    lower.includes('one-time token not found')
  ) {
    return 'This recovery link or code has expired or was already used. Please request a new reset link.';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('for security purposes, you can only request this after')
  ) {
    return 'Too many reset requests. Please wait a minute and try again.';
  }
  if (lower.includes('cannot reach the moneytrack sql server')) {
    return rawMessage;
  }
  if (lower.includes('network request failed') || lower.includes('failed to fetch')) {
    return 'Unable to reach the server. Check your internet connection and try again.';
  }
  if (lower.includes('same password')) {
    return 'Your new password must be different from your current password.';
  }

  return rawMessage || fallbackMessage;
}
