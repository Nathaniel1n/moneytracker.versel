import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

const SCRYPT_KEY_LEN = 64;
const SESSION_TTL_DAYS = 30;
const RESET_TTL_MINUTES = 60;

export function newUuid() {
  return randomUUID();
}

export function nowIso() {
  return new Date().toISOString();
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, SCRYPT_KEY_LEN).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  const derived = scryptSync(password, salt, SCRYPT_KEY_LEN);
  const expected = Buffer.from(hexDigest, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function generateOpaqueToken(bytes = 32) {
  return randomBytes(bytes).toString('hex');
}

export function hashToken(rawToken) {
  return createHash('sha256').update(String(rawToken).trim()).digest('hex');
}

export function sessionExpiryIso() {
  return new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function resetExpiryIso() {
  return new Date(Date.now() + RESET_TTL_MINUTES * 60 * 1000).toISOString();
}

export function isValidPasswordStrength(password) {
  return (
    typeof password === 'string' &&
    password.length >= 8 &&
    /[A-Za-z]/.test(password) &&
    /[0-9]/.test(password)
  );
}
