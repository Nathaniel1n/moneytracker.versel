import {
  buildStatusMap,
  makeEntityStatusKey,
  type LocalFinanceRepository,
  type LocalSnapshot,
  type RemoteDataset,
} from '@/db/types';
import { computeAccountBalanceMinor } from '@/finance/ledger';
import type {
  Account,
  Budget,
  Category,
  RecurringTransactionRule,
  SavingsContribution,
  SavingsGoal,
  Transaction,
} from '@/types/finance';
import type { SyncConflict, SyncEntityType, SyncQueueItem } from '@/types/sync';
/**
 * Pure in-memory repository used in Jest tests and as safe fallback if Web SQLite is unavailable.
 */
export class InMemoryFinanceRepository implements LocalFinanceRepository {
  private accounts = new Map<string, Account>();
  private categories = new Map<string, Category>();
  private transactions = new Map<string, Transaction>();
  private budgets = new Map<string, Budget>();
  private goals = new Map<string, SavingsGoal>();
  private contributions = new Map<string, SavingsContribution>();
  private recurringRules = new Map<string, RecurringTransactionRule>();
  private queue = new Map<string, SyncQueueItem>();
  private conflicts = new Map<string, SyncConflict>();
  private lastSyncedByUser = new Map<string, string>();

  private queueKey(userId: string, entityType: SyncEntityType, entityId: string): string {
    return `${userId}:${entityType}:${entityId}`;
  }

  private enqueue(item?: SyncQueueItem): void {
    if (!item) return;
    const key = this.queueKey(item.userId, item.entityType, item.entityId);
    const existing = this.queue.get(key);
    this.queue.set(key, {
      ...item,
      id: existing?.id ?? item.id,
      baseVersion: existing ? existing.baseVersion : item.baseVersion,
      createdAt: existing?.createdAt ?? item.createdAt,
    });
  }

  private recomputeAffectedAccounts(userId: string, accountIds: (string | null | undefined)[]): void {
    const userTxs = Array.from(this.transactions.values()).filter((t) => t.userId === userId);
    for (const accId of new Set(accountIds.filter((id): id is string => Boolean(id)))) {
      const acc = this.accounts.get(accId);
      if (acc && acc.userId === userId) {
        const nextBalance = computeAccountBalanceMinor(acc.openingBalanceMinor, acc.id, userTxs);
        this.accounts.set(accId, { ...acc, currentBalanceMinor: nextBalance });
      }
    }
  }

  async loadSnapshot(userId: string): Promise<LocalSnapshot> {
    const queueItems = Array.from(this.queue.values()).filter((q) => q.userId === userId);
    const conflicts = Array.from(this.conflicts.values()).filter((c) => c.userId === userId);

    return {
      accounts: Array.from(this.accounts.values())
        .filter((a) => a.userId === userId)
        .sort((a, b) => Number(a.isArchived) - Number(b.isArchived)),
      categories: Array.from(this.categories.values()).filter((c) => c.userId === userId),
      transactions: Array.from(this.transactions.values())
        .filter((t) => t.userId === userId && !t.deletedAt)
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
      budgets: Array.from(this.budgets.values()).filter((b) => b.userId === userId),
      savingsGoals: Array.from(this.goals.values()).filter((g) => g.userId === userId),
      savingsContributions: Array.from(this.contributions.values()).filter(
        (c) => c.userId === userId,
      ),
      recurringRules: Array.from(this.recurringRules.values())
        .filter((r) => r.userId === userId)
        .sort((a, b) => a.nextRunDate.localeCompare(b.nextRunDate)),
      queueItems,
      conflicts,
      entitySyncStatus: buildStatusMap(queueItems),
      lastSyncedAt: this.lastSyncedByUser.get(userId) ?? null,
    };
  }

  async upsertLocalAccount(account: Account, queueItem?: SyncQueueItem): Promise<void> {
    const userTxs = Array.from(this.transactions.values()).filter(
      (t) => t.userId === account.userId,
    );
    const currentBalanceMinor = computeAccountBalanceMinor(
      account.openingBalanceMinor,
      account.id,
      userTxs,
    );
    this.accounts.set(account.id, { ...account, currentBalanceMinor });
    this.enqueue(queueItem);
  }

  async deleteLocalAccount(
    userId: string,
    accountId: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    this.accounts.delete(accountId);
    if (queueItem) {
      const existing = this.queue.get(this.queueKey(userId, 'account', accountId));
      if (existing && existing.baseVersion === 0 && existing.operation === 'upsert') {
        this.queue.delete(this.queueKey(userId, 'account', accountId));
      } else {
        this.enqueue(queueItem);
      }
    }
  }

  async upsertLocalCategory(category: Category, queueItem?: SyncQueueItem): Promise<void> {
    this.categories.set(category.id, category);
    this.enqueue(queueItem);
  }

  async deleteLocalCategory(
    userId: string,
    categoryId: string,
    replacementCategoryId?: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    if (replacementCategoryId) {
      for (const [id, tx] of this.transactions.entries()) {
        if (tx.userId === userId && tx.categoryId === categoryId) {
          this.transactions.set(id, { ...tx, categoryId: replacementCategoryId });
        }
      }
      for (const [id, b] of this.budgets.entries()) {
        if (b.userId === userId && b.categoryId === categoryId) {
          this.budgets.set(id, { ...b, categoryId: replacementCategoryId });
        }
      }
    }
    this.categories.delete(categoryId);
    this.enqueue(queueItem);
  }

  async upsertLocalTransaction(tx: Transaction, queueItem?: SyncQueueItem): Promise<void> {
    const prev = this.transactions.get(tx.id);
    this.transactions.set(tx.id, tx);
    this.recomputeAffectedAccounts(tx.userId, [
      prev?.accountId,
      prev?.transferAccountId,
      tx.accountId,
      tx.transferAccountId,
    ]);
    this.enqueue(queueItem);
  }

  async softDeleteLocalTransaction(
    userId: string,
    txId: string,
    deletedAt: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    const existing = this.transactions.get(txId);
    if (existing && existing.userId === userId) {
      this.transactions.set(txId, { ...existing, deletedAt, updatedAt: deletedAt });
      this.recomputeAffectedAccounts(userId, [existing.accountId, existing.transferAccountId]);
    }
    if (queueItem) {
      const qKey = this.queueKey(userId, 'transaction', txId);
      const qExisting = this.queue.get(qKey);
      if (qExisting && qExisting.baseVersion === 0 && qExisting.operation === 'upsert') {
        this.queue.delete(qKey);
      } else {
        this.enqueue(queueItem);
      }
    }
  }

  async upsertLocalBudget(budget: Budget, queueItem?: SyncQueueItem): Promise<void> {
    this.budgets.set(budget.id, budget);
    this.enqueue(queueItem);
  }

  async deleteLocalBudget(
    userId: string,
    budgetId: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    this.budgets.delete(budgetId);
    if (queueItem) {
      const qKey = this.queueKey(userId, 'budget', budgetId);
      const qExisting = this.queue.get(qKey);
      if (qExisting && qExisting.baseVersion === 0) {
        this.queue.delete(qKey);
      } else {
        this.enqueue(queueItem);
      }
    }
  }

  async upsertLocalSavingsGoal(goal: SavingsGoal, queueItem?: SyncQueueItem): Promise<void> {
    this.goals.set(goal.id, goal);
    this.enqueue(queueItem);
  }

  async deleteLocalSavingsGoal(
    userId: string,
    goalId: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    this.goals.delete(goalId);
    for (const [id, c] of this.contributions.entries()) {
      if (c.userId === userId && c.goalId === goalId) {
        this.contributions.delete(id);
      }
    }
    if (queueItem) {
      const qKey = this.queueKey(userId, 'savings_goal', goalId);
      const qExisting = this.queue.get(qKey);
      if (qExisting && qExisting.baseVersion === 0) {
        this.queue.delete(qKey);
      } else {
        this.enqueue(queueItem);
      }
    }
  }

  async upsertLocalSavingsContribution(
    contribution: SavingsContribution,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    this.contributions.set(contribution.id, contribution);
    this.enqueue(queueItem);
  }

  async upsertLocalRecurringRule(
    rule: RecurringTransactionRule,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    this.recurringRules.set(rule.id, rule);
    this.enqueue(queueItem);
  }

  async deleteLocalRecurringRule(
    userId: string,
    ruleId: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    this.recurringRules.delete(ruleId);
    if (queueItem) {
      const qKey = this.queueKey(userId, 'recurring_rule', ruleId);
      const qExisting = this.queue.get(qKey);
      if (qExisting && qExisting.baseVersion === 0) {
        this.queue.delete(qKey);
      } else {
        this.enqueue(queueItem);
      }
    }
  }

  async clearUserLocalData(userId: string): Promise<void> {
    for (const [id, v] of this.accounts.entries()) if (v.userId === userId) this.accounts.delete(id);
    for (const [id, v] of this.categories.entries()) if (v.userId === userId) this.categories.delete(id);
    for (const [id, v] of this.transactions.entries()) if (v.userId === userId) this.transactions.delete(id);
    for (const [id, v] of this.budgets.entries()) if (v.userId === userId) this.budgets.delete(id);
    for (const [id, v] of this.goals.entries()) if (v.userId === userId) this.goals.delete(id);
    for (const [id, v] of this.contributions.entries()) if (v.userId === userId) this.contributions.delete(id);
    for (const [id, v] of this.recurringRules.entries()) if (v.userId === userId) this.recurringRules.delete(id);
    for (const [id, v] of this.queue.entries()) if (v.userId === userId) this.queue.delete(id);
    for (const [id, v] of this.conflicts.entries()) if (v.userId === userId) this.conflicts.delete(id);
    this.lastSyncedByUser.delete(userId);
  }

  async markQueueItemSynced(
    userId: string,
    item: SyncQueueItem,
    newVersion?: number,
  ): Promise<void> {
    this.queue.delete(this.queueKey(userId, item.entityType, item.entityId));
    if (newVersion !== undefined) {
      if (item.entityType === 'account') {
        const acc = this.accounts.get(item.entityId);
        if (acc) this.accounts.set(item.entityId, { ...acc, version: newVersion });
      } else if (item.entityType === 'transaction') {
        const tx = this.transactions.get(item.entityId);
        if (tx) this.transactions.set(item.entityId, { ...tx, version: newVersion });
      }
    }
  }

  async markQueueItemFailed(
    userId: string,
    item: SyncQueueItem,
    errorMessage: string,
  ): Promise<void> {
    const key = this.queueKey(userId, item.entityType, item.entityId);
    this.queue.set(key, {
      ...item,
      status: 'failed',
      attemptCount: item.attemptCount + 1,
      lastError: errorMessage,
      updatedAt: new Date().toISOString(),
    });
  }

  async recordConflict(conflict: SyncConflict): Promise<void> {
    this.conflicts.set(
      this.queueKey(conflict.userId, conflict.entityType, conflict.entityId),
      conflict,
    );
  }

  async resolveConflictKeepCloud(userId: string, conflictId: string): Promise<void> {
    const conflict = Array.from(this.conflicts.values()).find(
      (c) => c.userId === userId && c.id === conflictId,
    );
    if (!conflict) return;

    const remoteObj = JSON.parse(conflict.remotePayloadJson) as Record<string, unknown>;
    if (conflict.entityType === 'transaction') {
      const tx = remoteObj as unknown as Transaction;
      this.transactions.set(tx.id, tx);
      this.recomputeAffectedAccounts(userId, [tx.accountId, tx.transferAccountId]);
    } else if (conflict.entityType === 'account') {
      const acc = remoteObj as unknown as Account;
      this.accounts.set(acc.id, acc);
    }

    this.queue.delete(this.queueKey(userId, conflict.entityType, conflict.entityId));
    this.conflicts.delete(this.queueKey(userId, conflict.entityType, conflict.entityId));
  }

  async resolveConflictForceLocal(userId: string, conflictId: string): Promise<void> {
    const conflict = Array.from(this.conflicts.values()).find(
      (c) => c.userId === userId && c.id === conflictId,
    );
    if (!conflict) return;

    const remoteObj = JSON.parse(conflict.remotePayloadJson) as { version?: number };
    const key = this.queueKey(userId, conflict.entityType, conflict.entityId);
    const qItem = this.queue.get(key);
    if (qItem) {
      this.queue.set(key, {
        ...qItem,
        baseVersion: remoteObj.version ?? qItem.baseVersion,
        status: 'pending',
        lastError: null,
        updatedAt: new Date().toISOString(),
      });
    }
    this.conflicts.delete(key);
  }

  async mergeRemoteSnapshot(
    userId: string,
    remote: RemoteDataset,
    syncedAt: string,
  ): Promise<void> {
    const protectedKeys = new Set<string>();
    for (const q of this.queue.values()) {
      if (q.userId === userId) {
        protectedKeys.add(makeEntityStatusKey(q.entityType, q.entityId));
      }
    }
    for (const c of this.conflicts.values()) {
      if (c.userId === userId) {
        protectedKeys.add(makeEntityStatusKey(c.entityType, c.entityId));
      }
    }

    const remoteAccountIds = new Set(remote.accounts.map((a) => a.id));
    for (const [id, acc] of this.accounts.entries()) {
      if (
        acc.userId === userId &&
        !remoteAccountIds.has(id) &&
        !protectedKeys.has(makeEntityStatusKey('account', id))
      ) {
        this.accounts.delete(id);
      }
    }
    for (const acc of remote.accounts) {
      if (!protectedKeys.has(makeEntityStatusKey('account', acc.id))) {
        this.accounts.set(acc.id, acc);
      }
    }

    const remoteCatIds = new Set(remote.categories.map((c) => c.id));
    for (const [id, cat] of this.categories.entries()) {
      if (
        cat.userId === userId &&
        !remoteCatIds.has(id) &&
        !protectedKeys.has(makeEntityStatusKey('category', id))
      ) {
        this.categories.delete(id);
      }
    }
    for (const cat of remote.categories) {
      if (!protectedKeys.has(makeEntityStatusKey('category', cat.id))) {
        this.categories.set(cat.id, cat);
      }
    }

    const remoteTxIds = new Set(remote.transactions.map((t) => t.id));
    for (const [id, tx] of this.transactions.entries()) {
      if (
        tx.userId === userId &&
        !remoteTxIds.has(id) &&
        !protectedKeys.has(makeEntityStatusKey('transaction', id))
      ) {
        this.transactions.delete(id);
      }
    }
    for (const tx of remote.transactions) {
      if (!protectedKeys.has(makeEntityStatusKey('transaction', tx.id))) {
        this.transactions.set(tx.id, tx);
      }
    }

    const remoteBudgetIds = new Set(remote.budgets.map((b) => b.id));
    for (const [id, b] of this.budgets.entries()) {
      if (
        b.userId === userId &&
        !remoteBudgetIds.has(id) &&
        !protectedKeys.has(makeEntityStatusKey('budget', id))
      ) {
        this.budgets.delete(id);
      }
    }
    for (const b of remote.budgets) {
      if (!protectedKeys.has(makeEntityStatusKey('budget', b.id))) {
        this.budgets.set(b.id, b);
      }
    }

    const remoteGoalIds = new Set(remote.savingsGoals.map((g) => g.id));
    for (const [id, g] of this.goals.entries()) {
      if (
        g.userId === userId &&
        !remoteGoalIds.has(id) &&
        !protectedKeys.has(makeEntityStatusKey('savings_goal', id))
      ) {
        this.goals.delete(id);
      }
    }
    for (const g of remote.savingsGoals) {
      if (!protectedKeys.has(makeEntityStatusKey('savings_goal', g.id))) {
        this.goals.set(g.id, g);
      }
    }

    const remoteContribIds = new Set(remote.savingsContributions.map((c) => c.id));
    for (const [id, c] of this.contributions.entries()) {
      if (
        c.userId === userId &&
        !remoteContribIds.has(id) &&
        !protectedKeys.has(makeEntityStatusKey('savings_contribution', id))
      ) {
        this.contributions.delete(id);
      }
    }
    for (const c of remote.savingsContributions) {
      if (!protectedKeys.has(makeEntityStatusKey('savings_contribution', c.id))) {
        this.contributions.set(c.id, c);
      }
    }

    if (remote.recurringRules) {
      const remoteRuleIds = new Set(remote.recurringRules.map((r) => r.id));
      for (const [id, r] of this.recurringRules.entries()) {
        if (
          r.userId === userId &&
          !remoteRuleIds.has(id) &&
          !protectedKeys.has(makeEntityStatusKey('recurring_rule', id))
        ) {
          this.recurringRules.delete(id);
        }
      }
      for (const r of remote.recurringRules) {
        if (!protectedKeys.has(makeEntityStatusKey('recurring_rule', r.id))) {
          this.recurringRules.set(r.id, r);
        }
      }
    }

    // Recompute balances for accounts that have pending local transactions
    const pendingAccountIds: string[] = [];
    for (const q of this.queue.values()) {
      if (q.userId === userId && q.entityType === 'transaction') {
        const tx = this.transactions.get(q.entityId);
        if (tx) {
          pendingAccountIds.push(tx.accountId);
          if (tx.transferAccountId) pendingAccountIds.push(tx.transferAccountId);
        }
      }
    }
    if (pendingAccountIds.length > 0) {
      this.recomputeAffectedAccounts(userId, pendingAccountIds);
    }

    this.lastSyncedByUser.set(userId, syncedAt);
  }
}
