import { InMemoryFinanceRepository } from '@/db/inMemoryRepository';
import type { LocalFinanceRepository } from '@/db/types';

/**
 * Web repository implementation. Keeps `expo-sqlite` (and its WASM worker) out of web bundles.
 */
export function createPlatformFinanceRepository(): LocalFinanceRepository {
  return new InMemoryFinanceRepository();
}
