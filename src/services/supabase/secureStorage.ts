import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Safe chunk size below iOS/Android SecureStore's 2048-byte per-entry limit.
 */
const CHUNK_SIZE = 1800;

function chunkCountKey(key: string): string {
  return `${key}.__chunks`;
}

function chunkItemKey(key: string, index: number): string {
  return `${key}.__chunk_${index}`;
}

async function clearChunks(key: string): Promise<void> {
  const countRaw = await SecureStore.getItemAsync(chunkCountKey(key));
  const count = countRaw ? Number.parseInt(countRaw, 10) : 0;

  if (Number.isFinite(count) && count > 0) {
    const deletes: Promise<void>[] = [];
    for (let i = 0; i < count; i += 1) {
      deletes.push(SecureStore.deleteItemAsync(chunkItemKey(key, i)));
    }
    await Promise.all(deletes);
  }

  await Promise.all([
    SecureStore.deleteItemAsync(chunkCountKey(key)),
    SecureStore.deleteItemAsync(key),
  ]);
}

/**
 * SecureStore-backed storage adapter for Supabase Auth sessions.
 * Splits values exceeding 1800 chars across multiple SecureStore keys so large JWT
 * payloads persist reliably on Android and iOS without falling back to plaintext storage.
 */
export const secureStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.localStorage) {
        return null;
      }
      return window.localStorage.getItem(key);
    }

    const countRaw = await SecureStore.getItemAsync(chunkCountKey(key));
    if (!countRaw) {
      return SecureStore.getItemAsync(key);
    }

    const count = Number.parseInt(countRaw, 10);
    if (!Number.isFinite(count) || count <= 0) {
      return null;
    }

    const chunks = await Promise.all(
      Array.from({ length: count }, (_, index) =>
        SecureStore.getItemAsync(chunkItemKey(key, index)),
      ),
    );

    if (chunks.some((part) => part === null)) {
      return null;
    }

    return chunks.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
      return;
    }

    await clearChunks(key);

    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
      return;
    }

    const totalChunks = Math.ceil(value.length / CHUNK_SIZE);
    const writes: Promise<void>[] = [];

    for (let i = 0; i < totalChunks; i += 1) {
      const slice = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      writes.push(SecureStore.setItemAsync(chunkItemKey(key, i), slice));
    }
    writes.push(SecureStore.setItemAsync(chunkCountKey(key), String(totalChunks)));

    await Promise.all(writes);
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
      return;
    }

    await clearChunks(key);
  },
};
