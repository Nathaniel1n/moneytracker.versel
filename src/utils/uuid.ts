import * as Crypto from 'expo-crypto';

/**
 * Generates a cryptographically secure RFC-4122 UUID v4 for offline-first stable IDs.
 */
export function generateUuid(): string {
  return Crypto.randomUUID();
}
