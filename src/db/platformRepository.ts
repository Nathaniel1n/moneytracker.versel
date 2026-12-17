import { InMemoryFinanceRepository } from '@/db/inMemoryRepository';
import type { LocalFinanceRepository } from '@/db/types';

/**
 * Default TypeScript and Jest fallback repository (non-native / test runtime).
 * Metro resolves `.native.ts` on Android/iOS and `.web.ts` on Web.
 */
export function createPlatformFinanceRepository(): LocalFinanceRepository {
  return new InMemoryFinanceRepository();
}
