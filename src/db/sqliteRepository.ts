import { getMoneyTrackDb } from '@/db/sqliteSchema';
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
  RecurrenceFrequency,
  RecurringTransactionRule,
  SavingsContribution,
  SavingsGoal,
  Transaction,
} from '@/types/finance';
import type { SyncConflict, SyncEntityType, SyncQueueItem, SyncStatus } from '@/types/sync';
interface SqliteAccountRow {
  id: string;
  user_id: string;
  name: string;
  account_type: Account['accountType'];
  currency: string;
  opening_balance_minor: number;
  current_balance_minor: number;
  is_archived: number;
  institution_code: string | null;
  institution_name: string | null;
  logo_url: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

interface SqliteCategoryRow {
  id: string;
  user_id: string;
  name: string;
  category_type: Category['categoryType'];
  icon: string;
  color: string | null;
  is_default: number;
  created_at: string;
  updated_at: string;
}

interface SqliteTxRow {
  id: string;
  user_id: string;
  group_id: string | null;
  account_id: string;
  transfer_account_id: string | null;
  category_id: string | null;
  title: string;
  notes: string | null;
  transaction_type: Transaction['transactionType'];
  classification: Transaction['classification'];
  amount_minor: number;
  currency: string;
  reporting_currency: string;
  exchange_rate: string;
  converted_amount_minor: number;
  exchange_rate_at: string;
  principal_minor: number | null;
  interest_minor: number | null;
  receipt_url: string | null;
  destination_amount_minor: number | null;
  destination_currency: string | null;
  transfer_exchange_rate: string | null;
  recurring_rule_id: string | null;
  recurring_occurrence_date: string | null;
  occurred_at: string;
  version: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

interface SqliteBudgetRow {
  id: string;
  user_id: string;
  category_id: string;
  month_key: string;
  limit_minor: number;
  currency: string;
  created_at: string;
  updated_at: string;
}

interface SqliteGoalRow {
  id: string;
  user_id: string;
  name: string;
  target_minor: number;
  currency: string;
  target_date: string | null;
  created_at: string;
  updated_at: string;
}

interface SqliteContribRow {
  id: string;
  user_id: string;
  goal_id: string;
  account_id: string | null;
  transaction_id: string | null;
  amount_minor: number;
  currency: string;
  contributed_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SqliteRecurringRow {
  id: string;
  user_id: string;
  account_id: string;
  category_id: string | null;
  title: string;
  notes: string | null;
  transaction_type: 'income' | 'expense';
  classification: 'standard' | 'loan_repayment' | 'savings_transfer';
  amount_minor: number;
  currency: string;
  frequency: RecurrenceFrequency;
  start_date: string;
  end_date: string | null;
  next_run_date: string;
  last_generated_for: string | null;
  is_active: number;
  reminder_enabled: number;
  created_at: string;
  updated_at: string;
}

interface SqliteQueueRow {
  id: string;
  user_id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  operation: SyncQueueItem['operation'];
  payload_json: string;
  base_version: number;
  status: SyncStatus;
  attempt_count: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

interface SqliteConflictRow {
  id: string;
  user_id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  local_payload_json: string;
  remote_payload_json: string;
  reason: string;
  detected_at: string;
}

/**
 * Persistent SQLite repository backed by `expo-sqlite`.
 */
export class SqliteFinanceRepository implements LocalFinanceRepository {
  private async enqueueInDb(item?: SyncQueueItem): Promise<void> {
    if (!item) return;
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `INSERT INTO sync_queue (id, user_id, entity_type, entity_id, operation, payload_json, base_version, status, attempt_count, last_error, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, entity_type, entity_id) DO UPDATE SET
         operation = excluded.operation,
         payload_json = excluded.payload_json,
         status = excluded.status,
         last_error = excluded.last_error,
         updated_at = excluded.updated_at`,
      [
        item.id,
        item.userId,
        item.entityType,
        item.entityId,
        item.operation,
        item.payloadJson,
        item.baseVersion,
        item.status,
        item.attemptCount,
        item.lastError,
        item.createdAt,
        item.updatedAt,
      ],
    );
  }

  private async recomputeLocalAccountBalances(
    userId: string,
    accountIds: (string | null | undefined)[],
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    const uniqueIds = Array.from(
      new Set(accountIds.filter((id): id is string => Boolean(id))),
    );
    if (uniqueIds.length === 0) return;

    const txRows = await db.getAllAsync<SqliteTxRow>(
      `SELECT * FROM local_transactions WHERE user_id = ? AND deleted_at IS NULL`,
      [userId],
    );
    const activeTxs = txRows.map(mapSqliteTx);

    for (const accId of uniqueIds) {
      const acc = await db.getFirstAsync<SqliteAccountRow>(
        `SELECT * FROM local_accounts WHERE id = ? AND user_id = ?`,
        [accId, userId],
      );
      if (!acc) continue;
      const nextBalance = computeAccountBalanceMinor(
        Number(acc.opening_balance_minor),
        acc.id,
        activeTxs,
      );
      await db.runAsync(
        `UPDATE local_accounts SET current_balance_minor = ? WHERE id = ? AND user_id = ?`,
        [nextBalance, accId, userId],
      );
    }
  }

  async loadSnapshot(userId: string): Promise<LocalSnapshot> {
    const db = await getMoneyTrackDb();
    const [
      accRows,
      catRows,
      txRows,
      budgetRows,
      goalRows,
      contribRows,
      recurringRows,
      queueRows,
      conflictRows,
      stateRow,
    ] = await Promise.all([
      db.getAllAsync<SqliteAccountRow>(
        `SELECT * FROM local_accounts WHERE user_id = ? ORDER BY is_archived ASC, created_at ASC`,
        [userId],
      ),
      db.getAllAsync<SqliteCategoryRow>(
        `SELECT * FROM local_categories WHERE user_id = ? ORDER BY category_type ASC, is_default DESC, name ASC`,
        [userId],
      ),
      db.getAllAsync<SqliteTxRow>(
        `SELECT * FROM local_transactions WHERE user_id = ? AND deleted_at IS NULL ORDER BY occurred_at DESC`,
        [userId],
      ),
      db.getAllAsync<SqliteBudgetRow>(
        `SELECT * FROM local_budgets WHERE user_id = ? ORDER BY month_key DESC`,
        [userId],
      ),
      db.getAllAsync<SqliteGoalRow>(
        `SELECT * FROM local_savings_goals WHERE user_id = ? ORDER BY created_at ASC`,
        [userId],
      ),
      db.getAllAsync<SqliteContribRow>(
        `SELECT * FROM local_savings_contributions WHERE user_id = ? ORDER BY contributed_at DESC`,
        [userId],
      ),
      db.getAllAsync<SqliteRecurringRow>(
        `SELECT * FROM local_recurring_rules WHERE user_id = ? ORDER BY next_run_date ASC`,
        [userId],
      ),
      db.getAllAsync<SqliteQueueRow>(
        `SELECT * FROM sync_queue WHERE user_id = ? ORDER BY created_at ASC`,
        [userId],
      ),
      db.getAllAsync<SqliteConflictRow>(
        `SELECT * FROM sync_conflicts WHERE user_id = ? ORDER BY detected_at DESC`,
        [userId],
      ),
      db.getFirstAsync<{ last_synced_at: string | null }>(
        `SELECT last_synced_at FROM sync_state WHERE user_id = ?`,
        [userId],
      ),
    ]);

    const queueItems: SyncQueueItem[] = queueRows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      entityType: r.entity_type,
      entityId: r.entity_id,
      operation: r.operation,
      payloadJson: r.payload_json,
      baseVersion: r.base_version,
      status: r.status,
      attemptCount: r.attempt_count,
      lastError: r.last_error,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    return {
      accounts: accRows.map(mapSqliteAccount),
      categories: catRows.map(mapSqliteCategory),
      transactions: txRows.map(mapSqliteTx),
      budgets: budgetRows.map(mapSqliteBudget),
      savingsGoals: goalRows.map(mapSqliteGoal),
      savingsContributions: contribRows.map(mapSqliteContrib),
      recurringRules: recurringRows.map(mapSqliteRecurring),
      queueItems,
      conflicts: conflictRows.map((c) => ({
        id: c.id,
        userId: c.user_id,
        entityType: c.entity_type,
        entityId: c.entity_id,
        localPayloadJson: c.local_payload_json,
        remotePayloadJson: c.remote_payload_json,
        reason: c.reason,
        detectedAt: c.detected_at,
      })),
      entitySyncStatus: buildStatusMap(queueItems),
      lastSyncedAt: stateRow?.last_synced_at ?? null,
    };
  }

  async upsertLocalAccount(account: Account, queueItem?: SyncQueueItem): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `INSERT INTO local_accounts (id, user_id, name, account_type, currency, opening_balance_minor, current_balance_minor, is_archived, institution_code, institution_name, logo_url, version, created_at, updated_at, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         account_type = excluded.account_type,
         currency = excluded.currency,
         opening_balance_minor = excluded.opening_balance_minor,
         current_balance_minor = excluded.current_balance_minor,
         is_archived = excluded.is_archived,
         institution_code = excluded.institution_code,
         institution_name = excluded.institution_name,
         logo_url = excluded.logo_url,
         version = excluded.version,
         updated_at = excluded.updated_at,
         sync_status = excluded.sync_status`,
      [
        account.id,
        account.userId,
        account.name,
        account.accountType,
        account.currency,
        account.openingBalanceMinor,
        account.currentBalanceMinor,
        account.isArchived ? 1 : 0,
        account.institutionCode ?? null,
        account.institutionName ?? null,
        account.logoUrl ?? null,
        account.version,
        account.createdAt,
        account.updatedAt,
        queueItem ? queueItem.status : 'synced',
      ],
    );
    await this.recomputeLocalAccountBalances(account.userId, [account.id]);
    await this.enqueueInDb(queueItem);
  }

  async deleteLocalAccount(
    userId: string,
    accountId: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(`DELETE FROM local_accounts WHERE id = ? AND user_id = ?`, [
      accountId,
      userId,
    ]);
    if (queueItem) {
      const existing = await db.getFirstAsync<SqliteQueueRow>(
        `SELECT * FROM sync_queue WHERE user_id = ? AND entity_type = 'account' AND entity_id = ?`,
        [userId, accountId],
      );
      if (existing && existing.base_version === 0 && existing.operation === 'upsert') {
        await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, [existing.id]);
      } else {
        await this.enqueueInDb(queueItem);
      }
    }
  }

  async upsertLocalCategory(category: Category, queueItem?: SyncQueueItem): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `INSERT INTO local_categories (id, user_id, name, category_type, icon, color, is_default, created_at, updated_at, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         icon = excluded.icon,
         color = excluded.color,
         updated_at = excluded.updated_at,
         sync_status = excluded.sync_status`,
      [
        category.id,
        category.userId,
        category.name,
        category.categoryType,
        category.icon,
        category.color,
        category.isDefault ? 1 : 0,
        category.createdAt,
        category.updatedAt,
        queueItem ? queueItem.status : 'synced',
      ],
    );
    await this.enqueueInDb(queueItem);
  }

  async deleteLocalCategory(
    userId: string,
    categoryId: string,
    replacementCategoryId?: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    if (replacementCategoryId) {
      await db.runAsync(
        `UPDATE local_transactions SET category_id = ? WHERE user_id = ? AND category_id = ?`,
        [replacementCategoryId, userId, categoryId],
      );
      await db.runAsync(
        `UPDATE local_budgets SET category_id = ? WHERE user_id = ? AND category_id = ?`,
        [replacementCategoryId, userId, categoryId],
      );
    }
    await db.runAsync(`DELETE FROM local_categories WHERE id = ? AND user_id = ?`, [
      categoryId,
      userId,
    ]);
    await this.enqueueInDb(queueItem);
  }

  async upsertLocalTransaction(tx: Transaction, queueItem?: SyncQueueItem): Promise<void> {
    const db = await getMoneyTrackDb();
    const existing = await db.getFirstAsync<SqliteTxRow>(
      `SELECT account_id, transfer_account_id FROM local_transactions WHERE id = ?`,
      [tx.id],
    );
    await db.runAsync(
      `INSERT INTO local_transactions (
        id, user_id, group_id, account_id, transfer_account_id, category_id, title, notes,
        transaction_type, classification, amount_minor, currency, reporting_currency,
        exchange_rate, converted_amount_minor, exchange_rate_at, principal_minor, interest_minor,
        receipt_url, destination_amount_minor, destination_currency, transfer_exchange_rate,
        recurring_rule_id, recurring_occurrence_date,
        occurred_at, version, deleted_at, created_at, updated_at, sync_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        account_id = excluded.account_id,
        transfer_account_id = excluded.transfer_account_id,
        category_id = excluded.category_id,
        title = excluded.title,
        notes = excluded.notes,
        transaction_type = excluded.transaction_type,
        classification = excluded.classification,
        amount_minor = excluded.amount_minor,
        currency = excluded.currency,
        reporting_currency = excluded.reporting_currency,
        exchange_rate = excluded.exchange_rate,
        converted_amount_minor = excluded.converted_amount_minor,
        exchange_rate_at = excluded.exchange_rate_at,
        principal_minor = excluded.principal_minor,
        interest_minor = excluded.interest_minor,
        receipt_url = excluded.receipt_url,
        destination_amount_minor = excluded.destination_amount_minor,
        destination_currency = excluded.destination_currency,
        transfer_exchange_rate = excluded.transfer_exchange_rate,
        recurring_rule_id = excluded.recurring_rule_id,
        recurring_occurrence_date = excluded.recurring_occurrence_date,
        occurred_at = excluded.occurred_at,
        version = excluded.version,
        deleted_at = excluded.deleted_at,
        updated_at = excluded.updated_at,
        sync_status = excluded.sync_status`,
      [
        tx.id,
        tx.userId,
        tx.groupId,
        tx.accountId,
        tx.transferAccountId,
        tx.categoryId,
        tx.title,
        tx.notes,
        tx.transactionType,
        tx.classification,
        tx.amountMinor,
        tx.currency,
        tx.reportingCurrency,
        tx.exchangeRate,
        tx.convertedAmountMinor,
        tx.exchangeRateAt,
        tx.principalMinor,
        tx.interestMinor,
        tx.receiptUrl,
        tx.destinationAmountMinor,
        tx.destinationCurrency,
        tx.transferExchangeRate,
        tx.recurringRuleId,
        tx.recurringOccurrenceDate,
        tx.occurredAt,
        tx.version,
        tx.deletedAt,
        tx.createdAt,
        tx.updatedAt,
        queueItem ? queueItem.status : 'synced',
      ],
    );
    await this.recomputeLocalAccountBalances(tx.userId, [
      existing?.account_id,
      existing?.transfer_account_id,
      tx.accountId,
      tx.transferAccountId,
    ]);
    await this.enqueueInDb(queueItem);
  }

  async softDeleteLocalTransaction(
    userId: string,
    txId: string,
    deletedAt: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    const existing = await db.getFirstAsync<SqliteTxRow>(
      `SELECT account_id, transfer_account_id FROM local_transactions WHERE id = ? AND user_id = ?`,
      [txId, userId],
    );
    await db.runAsync(
      `UPDATE local_transactions SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      [deletedAt, deletedAt, txId, userId],
    );
    if (existing) {
      await this.recomputeLocalAccountBalances(userId, [
        existing.account_id,
        existing.transfer_account_id,
      ]);
    }
    if (queueItem) {
      const qExisting = await db.getFirstAsync<SqliteQueueRow>(
        `SELECT * FROM sync_queue WHERE user_id = ? AND entity_type = 'transaction' AND entity_id = ?`,
        [userId, txId],
      );
      if (qExisting && qExisting.base_version === 0 && qExisting.operation === 'upsert') {
        await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, [qExisting.id]);
      } else {
        await this.enqueueInDb(queueItem);
      }
    }
  }

  async upsertLocalBudget(budget: Budget, queueItem?: SyncQueueItem): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `INSERT INTO local_budgets (id, user_id, category_id, month_key, limit_minor, currency, created_at, updated_at, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         limit_minor = excluded.limit_minor,
         currency = excluded.currency,
         updated_at = excluded.updated_at,
         sync_status = excluded.sync_status`,
      [
        budget.id,
        budget.userId,
        budget.categoryId,
        budget.monthKey,
        budget.limitMinor,
        budget.currency,
        budget.createdAt,
        budget.updatedAt,
        queueItem ? queueItem.status : 'synced',
      ],
    );
    await this.enqueueInDb(queueItem);
  }

  async deleteLocalBudget(
    userId: string,
    budgetId: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(`DELETE FROM local_budgets WHERE id = ? AND user_id = ?`, [
      budgetId,
      userId,
    ]);
    if (queueItem) {
      const existing = await db.getFirstAsync<SqliteQueueRow>(
        `SELECT * FROM sync_queue WHERE user_id = ? AND entity_type = 'budget' AND entity_id = ?`,
        [userId, budgetId],
      );
      if (existing && existing.base_version === 0) {
        await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, [existing.id]);
      } else {
        await this.enqueueInDb(queueItem);
      }
    }
  }

  async upsertLocalSavingsGoal(goal: SavingsGoal, queueItem?: SyncQueueItem): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `INSERT INTO local_savings_goals (id, user_id, name, target_minor, currency, target_date, created_at, updated_at, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         target_minor = excluded.target_minor,
         currency = excluded.currency,
         target_date = excluded.target_date,
         updated_at = excluded.updated_at,
         sync_status = excluded.sync_status`,
      [
        goal.id,
        goal.userId,
        goal.name,
        goal.targetMinor,
        goal.currency,
        goal.targetDate,
        goal.createdAt,
        goal.updatedAt,
        queueItem ? queueItem.status : 'synced',
      ],
    );
    await this.enqueueInDb(queueItem);
  }

  async deleteLocalSavingsGoal(
    userId: string,
    goalId: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `DELETE FROM local_savings_contributions WHERE goal_id = ? AND user_id = ?`,
      [goalId, userId],
    );
    await db.runAsync(`DELETE FROM local_savings_goals WHERE id = ? AND user_id = ?`, [
      goalId,
      userId,
    ]);
    if (queueItem) {
      const existing = await db.getFirstAsync<SqliteQueueRow>(
        `SELECT * FROM sync_queue WHERE user_id = ? AND entity_type = 'savings_goal' AND entity_id = ?`,
        [userId, goalId],
      );
      if (existing && existing.base_version === 0) {
        await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, [existing.id]);
      } else {
        await this.enqueueInDb(queueItem);
      }
    }
  }

  async upsertLocalSavingsContribution(
    contribution: SavingsContribution,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `INSERT INTO local_savings_contributions (id, user_id, goal_id, account_id, transaction_id, amount_minor, currency, contributed_at, notes, created_at, updated_at, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         amount_minor = excluded.amount_minor,
         notes = excluded.notes,
         updated_at = excluded.updated_at,
         sync_status = excluded.sync_status`,
      [
        contribution.id,
        contribution.userId,
        contribution.goalId,
        contribution.accountId,
        contribution.transactionId,
        contribution.amountMinor,
        contribution.currency,
        contribution.contributedAt,
        contribution.notes,
        contribution.createdAt,
        contribution.updatedAt,
        queueItem ? queueItem.status : 'synced',
      ],
    );
    await this.enqueueInDb(queueItem);
  }

  async upsertLocalRecurringRule(
    rule: RecurringTransactionRule,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `INSERT INTO local_recurring_rules (
        id, user_id, account_id, category_id, title, notes, transaction_type, classification,
        amount_minor, currency, frequency, start_date, end_date, next_run_date,
        last_generated_for, is_active, reminder_enabled, created_at, updated_at, sync_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        account_id = excluded.account_id,
        category_id = excluded.category_id,
        title = excluded.title,
        notes = excluded.notes,
        transaction_type = excluded.transaction_type,
        classification = excluded.classification,
        amount_minor = excluded.amount_minor,
        currency = excluded.currency,
        frequency = excluded.frequency,
        start_date = excluded.start_date,
        end_date = excluded.end_date,
        next_run_date = excluded.next_run_date,
        last_generated_for = excluded.last_generated_for,
        is_active = excluded.is_active,
        reminder_enabled = excluded.reminder_enabled,
        updated_at = excluded.updated_at,
        sync_status = excluded.sync_status`,
      [
        rule.id,
        rule.userId,
        rule.accountId,
        rule.categoryId,
        rule.title,
        rule.notes,
        rule.transactionType,
        rule.classification,
        rule.amountMinor,
        rule.currency,
        rule.frequency,
        rule.startDate,
        rule.endDate,
        rule.nextRunDate,
        rule.lastGeneratedFor,
        rule.isActive ? 1 : 0,
        rule.reminderEnabled ? 1 : 0,
        rule.createdAt,
        rule.updatedAt,
        queueItem ? queueItem.status : 'synced',
      ],
    );
    await this.enqueueInDb(queueItem);
  }

  async deleteLocalRecurringRule(
    userId: string,
    ruleId: string,
    queueItem?: SyncQueueItem,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(`DELETE FROM local_recurring_rules WHERE id = ? AND user_id = ?`, [
      ruleId,
      userId,
    ]);
    if (queueItem) {
      const existing = await db.getFirstAsync<SqliteQueueRow>(
        `SELECT * FROM sync_queue WHERE user_id = ? AND entity_type = 'recurring_rule' AND entity_id = ?`,
        [userId, ruleId],
      );
      if (existing && existing.base_version === 0) {
        await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, [existing.id]);
      } else {
        await this.enqueueInDb(queueItem);
      }
    }
  }

  async clearUserLocalData(userId: string): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync(`DELETE FROM local_savings_contributions WHERE user_id = ?`, [userId]);
      await db.runAsync(`DELETE FROM local_savings_goals WHERE user_id = ?`, [userId]);
      await db.runAsync(`DELETE FROM local_budgets WHERE user_id = ?`, [userId]);
      await db.runAsync(`DELETE FROM local_transactions WHERE user_id = ?`, [userId]);
      await db.runAsync(`DELETE FROM local_recurring_rules WHERE user_id = ?`, [userId]);
      await db.runAsync(`DELETE FROM local_categories WHERE user_id = ?`, [userId]);
      await db.runAsync(`DELETE FROM local_accounts WHERE user_id = ?`, [userId]);
      await db.runAsync(`DELETE FROM sync_queue WHERE user_id = ?`, [userId]);
      await db.runAsync(`DELETE FROM sync_conflicts WHERE user_id = ?`, [userId]);
      await db.runAsync(`DELETE FROM sync_state WHERE user_id = ?`, [userId]);
    });
  }

  async markQueueItemSynced(
    userId: string,
    item: SyncQueueItem,
    newVersion?: number,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `DELETE FROM sync_queue WHERE user_id = ? AND entity_type = ? AND entity_id = ?`,
      [userId, item.entityType, item.entityId],
    );
    if (newVersion !== undefined) {
      if (item.entityType === 'account') {
        await db.runAsync(
          `UPDATE local_accounts SET version = ?, sync_status = 'synced' WHERE id = ?`,
          [newVersion, item.entityId],
        );
      } else if (item.entityType === 'transaction') {
        await db.runAsync(
          `UPDATE local_transactions SET version = ?, sync_status = 'synced' WHERE id = ?`,
          [newVersion, item.entityId],
        );
      }
    }
  }

  async markQueueItemFailed(
    userId: string,
    item: SyncQueueItem,
    errorMessage: string,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `UPDATE sync_queue SET status = 'failed', attempt_count = attempt_count + 1, last_error = ?, updated_at = ? WHERE user_id = ? AND entity_type = ? AND entity_id = ?`,
      [errorMessage, new Date().toISOString(), userId, item.entityType, item.entityId],
    );
  }

  async recordConflict(conflict: SyncConflict): Promise<void> {
    const db = await getMoneyTrackDb();
    await db.runAsync(
      `INSERT INTO sync_conflicts (id, user_id, entity_type, entity_id, local_payload_json, remote_payload_json, reason, detected_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         local_payload_json = excluded.local_payload_json,
         remote_payload_json = excluded.remote_payload_json,
         reason = excluded.reason,
         detected_at = excluded.detected_at`,
      [
        conflict.id,
        conflict.userId,
        conflict.entityType,
        conflict.entityId,
        conflict.localPayloadJson,
        conflict.remotePayloadJson,
        conflict.reason,
        conflict.detectedAt,
      ],
    );
  }

  async resolveConflictKeepCloud(userId: string, conflictId: string): Promise<void> {
    const db = await getMoneyTrackDb();
    const conflict = await db.getFirstAsync<SqliteConflictRow>(
      `SELECT * FROM sync_conflicts WHERE id = ? AND user_id = ?`,
      [conflictId, userId],
    );
    if (!conflict) return;

    const remoteObj = JSON.parse(conflict.remote_payload_json) as Record<string, unknown>;
    if (conflict.entity_type === 'transaction') {
      await this.upsertLocalTransaction(remoteObj as unknown as Transaction);
    } else if (conflict.entity_type === 'account') {
      await this.upsertLocalAccount(remoteObj as unknown as Account);
    }

    await db.runAsync(
      `DELETE FROM sync_queue WHERE user_id = ? AND entity_type = ? AND entity_id = ?`,
      [userId, conflict.entity_type, conflict.entity_id],
    );
    await db.runAsync(`DELETE FROM sync_conflicts WHERE id = ? AND user_id = ?`, [
      conflictId,
      userId,
    ]);
  }

  async resolveConflictForceLocal(userId: string, conflictId: string): Promise<void> {
    const db = await getMoneyTrackDb();
    const conflict = await db.getFirstAsync<SqliteConflictRow>(
      `SELECT * FROM sync_conflicts WHERE id = ? AND user_id = ?`,
      [conflictId, userId],
    );
    if (!conflict) return;

    const remoteObj = JSON.parse(conflict.remote_payload_json) as { version?: number };
    await db.runAsync(
      `UPDATE sync_queue SET base_version = COALESCE(?, base_version), status = 'pending', last_error = NULL, updated_at = ?
       WHERE user_id = ? AND entity_type = ? AND entity_id = ?`,
      [
        remoteObj.version ?? null,
        new Date().toISOString(),
        userId,
        conflict.entity_type,
        conflict.entity_id,
      ],
    );
    await db.runAsync(`DELETE FROM sync_conflicts WHERE id = ? AND user_id = ?`, [
      conflictId,
      userId,
    ]);
  }

  async mergeRemoteSnapshot(
    userId: string,
    remote: RemoteDataset,
    syncedAt: string,
  ): Promise<void> {
    const db = await getMoneyTrackDb();
    const snap = await this.loadSnapshot(userId);
    const protectedKeys = new Set<string>();
    for (const q of snap.queueItems) {
      protectedKeys.add(makeEntityStatusKey(q.entityType, q.entityId));
    }
    for (const c of snap.conflicts) {
      protectedKeys.add(makeEntityStatusKey(c.entityType, c.entityId));
    }

    await db.withTransactionAsync(async () => {
      const remoteAccountIds = new Set(remote.accounts.map((a) => a.id));
      for (const acc of snap.accounts) {
        if (
          !remoteAccountIds.has(acc.id) &&
          !protectedKeys.has(makeEntityStatusKey('account', acc.id))
        ) {
          await db.runAsync(`DELETE FROM local_accounts WHERE id = ? AND user_id = ?`, [
            acc.id,
            userId,
          ]);
        }
      }
      for (const acc of remote.accounts) {
        if (!protectedKeys.has(makeEntityStatusKey('account', acc.id))) {
          await this.upsertLocalAccount(acc);
        }
      }

      const remoteCatIds = new Set(remote.categories.map((c) => c.id));
      for (const cat of snap.categories) {
        if (
          !remoteCatIds.has(cat.id) &&
          !protectedKeys.has(makeEntityStatusKey('category', cat.id))
        ) {
          await db.runAsync(`DELETE FROM local_categories WHERE id = ? AND user_id = ?`, [
            cat.id,
            userId,
          ]);
        }
      }
      for (const cat of remote.categories) {
        if (!protectedKeys.has(makeEntityStatusKey('category', cat.id))) {
          await this.upsertLocalCategory(cat);
        }
      }

      const remoteTxIds = new Set(remote.transactions.map((t) => t.id));
      for (const tx of snap.transactions) {
        if (
          !remoteTxIds.has(tx.id) &&
          !protectedKeys.has(makeEntityStatusKey('transaction', tx.id))
        ) {
          await db.runAsync(`DELETE FROM local_transactions WHERE id = ? AND user_id = ?`, [
            tx.id,
            userId,
          ]);
        }
      }
      for (const tx of remote.transactions) {
        if (!protectedKeys.has(makeEntityStatusKey('transaction', tx.id))) {
          await this.upsertLocalTransaction(tx);
        }
      }

      const remoteBudgetIds = new Set(remote.budgets.map((b) => b.id));
      for (const b of snap.budgets) {
        if (
          !remoteBudgetIds.has(b.id) &&
          !protectedKeys.has(makeEntityStatusKey('budget', b.id))
        ) {
          await db.runAsync(`DELETE FROM local_budgets WHERE id = ? AND user_id = ?`, [
            b.id,
            userId,
          ]);
        }
      }
      for (const b of remote.budgets) {
        if (!protectedKeys.has(makeEntityStatusKey('budget', b.id))) {
          await this.upsertLocalBudget(b);
        }
      }

      const remoteGoalIds = new Set(remote.savingsGoals.map((g) => g.id));
      for (const g of snap.savingsGoals) {
        if (
          !remoteGoalIds.has(g.id) &&
          !protectedKeys.has(makeEntityStatusKey('savings_goal', g.id))
        ) {
          await db.runAsync(
            `DELETE FROM local_savings_goals WHERE id = ? AND user_id = ?`,
            [g.id, userId],
          );
        }
      }
      for (const g of remote.savingsGoals) {
        if (!protectedKeys.has(makeEntityStatusKey('savings_goal', g.id))) {
          await this.upsertLocalSavingsGoal(g);
        }
      }

      const remoteContribIds = new Set(remote.savingsContributions.map((c) => c.id));
      for (const c of snap.savingsContributions) {
        if (
          !remoteContribIds.has(c.id) &&
          !protectedKeys.has(makeEntityStatusKey('savings_contribution', c.id))
        ) {
          await db.runAsync(
            `DELETE FROM local_savings_contributions WHERE id = ? AND user_id = ?`,
            [c.id, userId],
          );
        }
      }
      for (const c of remote.savingsContributions) {
        if (!protectedKeys.has(makeEntityStatusKey('savings_contribution', c.id))) {
          await this.upsertLocalSavingsContribution(c);
        }
      }

      if (remote.recurringRules) {
        const remoteRuleIds = new Set(remote.recurringRules.map((r) => r.id));
        for (const r of snap.recurringRules) {
          if (
            !remoteRuleIds.has(r.id) &&
            !protectedKeys.has(makeEntityStatusKey('recurring_rule', r.id))
          ) {
            await db.runAsync(
              `DELETE FROM local_recurring_rules WHERE id = ? AND user_id = ?`,
              [r.id, userId],
            );
          }
        }
        for (const r of remote.recurringRules) {
          if (!protectedKeys.has(makeEntityStatusKey('recurring_rule', r.id))) {
            await this.upsertLocalRecurringRule(r);
          }
        }
      }

      await db.runAsync(
        `INSERT INTO sync_state (user_id, last_synced_at) VALUES (?, ?)
         ON CONFLICT(user_id) DO UPDATE SET last_synced_at = excluded.last_synced_at`,
        [userId, syncedAt],
      );
    });
  }
}

function mapSqliteAccount(r: SqliteAccountRow): Account {
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    accountType: r.account_type,
    currency: r.currency,
    openingBalanceMinor: Number(r.opening_balance_minor),
    currentBalanceMinor: Number(r.current_balance_minor),
    isArchived: Boolean(r.is_archived),
    institutionCode: r.institution_code ?? null,
    institutionName: r.institution_name ?? null,
    logoUrl: r.logo_url ?? null,
    version: Number(r.version),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapSqliteCategory(r: SqliteCategoryRow): Category {
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    categoryType: r.category_type,
    icon: r.icon,
    color: r.color,
    isDefault: Boolean(r.is_default),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapSqliteTx(r: SqliteTxRow): Transaction {
  return {
    id: r.id,
    userId: r.user_id,
    groupId: r.group_id,
    accountId: r.account_id,
    transferAccountId: r.transfer_account_id,
    categoryId: r.category_id,
    title: r.title,
    notes: r.notes,
    transactionType: r.transaction_type,
    classification: r.classification,
    amountMinor: Number(r.amount_minor),
    currency: r.currency,
    reportingCurrency: r.reporting_currency,
    exchangeRate: r.exchange_rate,
    convertedAmountMinor: Number(r.converted_amount_minor),
    exchangeRateAt: r.exchange_rate_at,
    principalMinor: r.principal_minor !== null ? Number(r.principal_minor) : null,
    interestMinor: r.interest_minor !== null ? Number(r.interest_minor) : null,
    receiptUrl: r.receipt_url,
    destinationAmountMinor:
      r.destination_amount_minor !== null ? Number(r.destination_amount_minor) : null,
    destinationCurrency: r.destination_currency,
    transferExchangeRate: r.transfer_exchange_rate,
    recurringRuleId: r.recurring_rule_id ?? null,
    recurringOccurrenceDate: r.recurring_occurrence_date ?? null,
    occurredAt: r.occurred_at,
    version: Number(r.version),
    deletedAt: r.deleted_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapSqliteBudget(r: SqliteBudgetRow): Budget {
  return {
    id: r.id,
    userId: r.user_id,
    categoryId: r.category_id,
    monthKey: r.month_key,
    limitMinor: Number(r.limit_minor),
    currency: r.currency,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapSqliteGoal(r: SqliteGoalRow): SavingsGoal {
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    targetMinor: Number(r.target_minor),
    currency: r.currency,
    targetDate: r.target_date,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapSqliteContrib(r: SqliteContribRow): SavingsContribution {
  return {
    id: r.id,
    userId: r.user_id,
    goalId: r.goal_id,
    accountId: r.account_id,
    transactionId: r.transaction_id,
    amountMinor: Number(r.amount_minor),
    currency: r.currency,
    contributedAt: r.contributed_at,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapSqliteRecurring(r: SqliteRecurringRow): RecurringTransactionRule {
  return {
    id: r.id,
    userId: r.user_id,
    accountId: r.account_id,
    categoryId: r.category_id,
    title: r.title,
    notes: r.notes,
    transactionType: r.transaction_type,
    classification: r.classification,
    amountMinor: Number(r.amount_minor),
    currency: r.currency,
    frequency: r.frequency,
    startDate: r.start_date,
    endDate: r.end_date,
    nextRunDate: r.next_run_date,
    lastGeneratedFor: r.last_generated_for,
    isActive: Boolean(r.is_active),
    reminderEnabled: Boolean(r.reminder_enabled),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}
