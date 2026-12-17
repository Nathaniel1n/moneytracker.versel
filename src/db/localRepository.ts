import { createPlatformFinanceRepository } from '@/db/platformRepository';
import type { LocalFinanceRepository } from '@/db/types';

export { InMemoryFinanceRepository } from '@/db/inMemoryRepository';
export type { LocalFinanceRepository, LocalSnapshot, RemoteDataset } from '@/db/types';

let cachedRepository: LocalFinanceRepository | null = null;

/**
 * Returns the active local repository: `SqliteFinanceRepository` on Android/iOS
 * (resolved via `platformRepository.native.ts`), and `InMemoryFinanceRepository`
 * on Web and Jest tests (via `platformRepository.web.ts` / `platformRepository.ts`).
 */
export function getLocalFinanceRepository(): LocalFinanceRepository {
  if (!cachedRepository) {
    cachedRepository = createPlatformFinanceRepository();
  }
  return cachedRepository;
}
