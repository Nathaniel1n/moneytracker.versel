import { SqliteFinanceRepository } from '@/db/sqliteRepository';
import type { LocalFinanceRepository } from '@/db/types';

/**
 * Native Android/iOS repository backed by persistent `expo-sqlite`.
 */
export function createPlatformFinanceRepository(): LocalFinanceRepository {
  return new SqliteFinanceRepository();
}
