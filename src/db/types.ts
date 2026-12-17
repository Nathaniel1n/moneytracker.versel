import type {
  Account,
  Budget,
  Category,
  RecurringTransactionRule,
  SavingsContribution,
  SavingsGoal,
  Transaction,
} from '@/types/finance';
import type { SyncConflict, SyncEntityType, SyncQueueItem, SyncStatus } from '@/types/sync';

export interface LocalSnapshot {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  savingsContributions: SavingsContribution[];
  recurringRules: RecurringTransactionRule[];
  queueItems: SyncQueueItem[];
  conflicts: SyncConflict[];
  entitySyncStatus: Record<string, SyncStatus>;
  lastSyncedAt: string | null;
}

export interface RemoteDataset {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  savingsContributions: SavingsContribution[];
  recurringRules?: RecurringTransactionRule[];
}

export interface LocalFinanceRepository {
  loadSnapshot(userId: string): Promise<LocalSnapshot>;
  upsertLocalAccount(account: Account, queueItem?: SyncQueueItem): Promise<void>;
  deleteLocalAccount(userId: string, accountId: string, queueItem?: SyncQueueItem): Promise<void>;
  upsertLocalCategory(category: Category, queueItem?: SyncQueueItem): Promise<void>;
  deleteLocalCategory(
    userId: string,
    categoryId: string,
    replacementCategoryId?: string,
    queueItem?: SyncQueueItem,
  ): Promise<void>;
  upsertLocalTransaction(tx: Transaction, queueItem?: SyncQueueItem): Promise<void>;
  softDeleteLocalTransaction(
    userId: string,
    txId: string,
    deletedAt: string,
    queueItem?: SyncQueueItem,
  ): Promise<void>;
  upsertLocalBudget(budget: Budget, queueItem?: SyncQueueItem): Promise<void>;
  deleteLocalBudget(userId: string, budgetId: string, queueItem?: SyncQueueItem): Promise<void>;
  upsertLocalSavingsGoal(goal: SavingsGoal, queueItem?: SyncQueueItem): Promise<void>;
  deleteLocalSavingsGoal(
    userId: string,
    goalId: string,
    queueItem?: SyncQueueItem,
  ): Promise<void>;
  upsertLocalSavingsContribution(
    contribution: SavingsContribution,
    queueItem?: SyncQueueItem,
  ): Promise<void>;
  upsertLocalRecurringRule(
    rule: RecurringTransactionRule,
    queueItem?: SyncQueueItem,
  ): Promise<void>;
  deleteLocalRecurringRule(
    userId: string,
    ruleId: string,
    queueItem?: SyncQueueItem,
  ): Promise<void>;
  clearUserLocalData(userId: string): Promise<void>;
  markQueueItemSynced(
    userId: string,
    item: SyncQueueItem,
    newVersion?: number,
  ): Promise<void>;
  markQueueItemFailed(
    userId: string,
    item: SyncQueueItem,
    errorMessage: string,
  ): Promise<void>;
  recordConflict(conflict: SyncConflict): Promise<void>;
  resolveConflictKeepCloud(userId: string, conflictId: string): Promise<void>;
  resolveConflictForceLocal(userId: string, conflictId: string): Promise<void>;
  mergeRemoteSnapshot(
    userId: string,
    remote: RemoteDataset,
    syncedAt: string,
  ): Promise<void>;
}

export function makeEntityStatusKey(entityType: SyncEntityType, entityId: string): string {
  return `${entityType}:${entityId}`;
}

export function buildStatusMap(queueItems: readonly SyncQueueItem[]): Record<string, SyncStatus> {
  const map: Record<string, SyncStatus> = {};
  for (const item of queueItems) {
    map[makeEntityStatusKey(item.entityType, item.entityId)] = item.status;
    map[item.entityId] = item.status;
  }
  return map;
}
