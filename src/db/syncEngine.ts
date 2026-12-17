import type { SupabaseClient } from '@supabase/supabase-js';

import type { LocalFinanceRepository, RemoteDataset } from '@/db/localRepository';
import { listAccounts } from '@/services/finance/accountService';
import { listBudgets } from '@/services/finance/budgetService';
import { listAndEnsureCategories } from '@/services/finance/categoryService';
import { listRecurringRules } from '@/services/finance/recurringService';
import {
  listSavingsContributions,
  listSavingsGoals,
} from '@/services/finance/savingsService';
import { listTransactions } from '@/services/finance/transactionService';
import { mapSupabaseError } from '@/services/supabase/errors';
import type {
  Account,
  Budget,
  Category,
  RecurringTransactionRule,
  SavingsContribution,
  SavingsGoal,
  Transaction,
} from '@/types/finance';
import type { SyncEntityType, SyncQueueItem } from '@/types/sync';
import { generateUuid } from '@/utils/uuid';

export interface SyncRunResult {
  pushedCount: number;
  failedCount: number;
  conflictCount: number;
  pulledRemote: boolean;
  lastError: string | null;
}

const ENTITY_PUSH_ORDER: Record<SyncEntityType, number> = {
  account: 0,
  category: 1,
  savings_goal: 2,
  budget: 3,
  recurring_rule: 3,
  transaction: 4,
  savings_contribution: 5,
};

function sortQueueForPush(items: readonly SyncQueueItem[]): SyncQueueItem[] {
  return [...items].sort((a, b) => {
    const opOrderA = a.operation === 'delete' ? 1 : 0;
    const opOrderB = b.operation === 'delete' ? 1 : 0;
    if (opOrderA !== opOrderB) return opOrderA - opOrderB;

    const typeA = ENTITY_PUSH_ORDER[a.entityType];
    const typeB = ENTITY_PUSH_ORDER[b.entityType];
    if (opOrderA === 1) {
      // Delete children before parents
      return typeB - typeA;
    }
    if (typeA !== typeB) return typeA - typeB;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

async function fetchRemoteAccountById(
  client: SupabaseClient,
  userId: string,
  accountId: string,
): Promise<Account | null> {
  const { data, error } = await client
    .from('accounts')
    .select(
      'id, user_id, name, account_type, currency, opening_balance_minor, current_balance_minor, is_archived, institution_code, institution_name, logo_url, version, created_at, updated_at',
    )
    .eq('id', accountId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    userId: data.user_id,
    name: data.name,
    accountType: data.account_type,
    currency: String(data.currency).trim(),
    openingBalanceMinor: Number(data.opening_balance_minor),
    currentBalanceMinor: Number(data.current_balance_minor),
    isArchived: Boolean(data.is_archived),
    institutionCode: data.institution_code ?? null,
    institutionName: data.institution_name ?? null,
    logoUrl: data.logo_url ?? null,
    version: Number(data.version),
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

async function fetchRemoteTransactionById(
  client: SupabaseClient,
  userId: string,
  txId: string,
): Promise<Transaction | null> {
  const { data, error } = await client
    .from('transactions')
    .select(
      'id, user_id, group_id, account_id, transfer_account_id, category_id, title, notes, transaction_type, classification, amount_minor, currency, reporting_currency, exchange_rate, converted_amount_minor, exchange_rate_at, principal_minor, interest_minor, receipt_url, destination_amount_minor, destination_currency, transfer_exchange_rate, recurring_rule_id, recurring_occurrence_date, occurred_at, version, deleted_at, created_at, updated_at',
    )
    .eq('id', txId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    userId: data.user_id,
    groupId: data.group_id,
    accountId: data.account_id,
    transferAccountId: data.transfer_account_id,
    categoryId: data.category_id,
    title: data.title,
    notes: data.notes,
    transactionType: data.transaction_type,
    classification: data.classification,
    amountMinor: Number(data.amount_minor),
    currency: String(data.currency).trim(),
    reportingCurrency: String(data.reporting_currency).trim(),
    exchangeRate: String(data.exchange_rate),
    convertedAmountMinor: Number(data.converted_amount_minor),
    exchangeRateAt: data.exchange_rate_at,
    principalMinor: data.principal_minor !== null ? Number(data.principal_minor) : null,
    interestMinor: data.interest_minor !== null ? Number(data.interest_minor) : null,
    receiptUrl: data.receipt_url,
    destinationAmountMinor:
      data.destination_amount_minor !== null ? Number(data.destination_amount_minor) : null,
    destinationCurrency: data.destination_currency
      ? String(data.destination_currency).trim()
      : null,
    transferExchangeRate:
      data.transfer_exchange_rate !== null ? String(data.transfer_exchange_rate) : null,
    recurringRuleId: data.recurring_rule_id ?? null,
    recurringOccurrenceDate: data.recurring_occurrence_date ?? null,
    occurredAt: data.occurred_at,
    version: Number(data.version),
    deletedAt: data.deleted_at,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

/**
 * Processes the local outbox queue idempotently and merges remote Supabase changes
 * without blindly overwriting newer cloud versions or unsynced local edits.
 */
export async function runCloudSync(params: {
  client: SupabaseClient;
  repo: LocalFinanceRepository;
  userId: string;
  pullRemoteFn?: (client: SupabaseClient, userId: string) => Promise<RemoteDataset>;
}): Promise<SyncRunResult> {
  const { client, repo, userId } = params;
  const snapshot = await repo.loadSnapshot(userId);
  const itemsToPush = sortQueueForPush(
    snapshot.queueItems.filter((item) => item.status === 'pending' || item.status === 'failed'),
  );

  let pushedCount = 0;
  let failedCount = 0;
  let conflictCount = 0;
  let lastError: string | null = null;

  for (const item of itemsToPush) {
    try {
      if (item.entityType === 'account') {
        if (item.operation === 'delete') {
          const { error } = await client
            .from('accounts')
            .delete()
            .eq('id', item.entityId)
            .eq('user_id', userId);
          if (error) throw error;
          await repo.markQueueItemSynced(userId, item);
          pushedCount += 1;
          continue;
        }

        const acc = JSON.parse(item.payloadJson) as Account;
        if (item.baseVersion > 0) {
          const remote = await fetchRemoteAccountById(client, userId, acc.id);
          if (remote && remote.version > item.baseVersion) {
            const reason = `Cloud account "${remote.name}" is at v${remote.version} (local edit based on v${item.baseVersion}).`;
            await repo.recordConflict({
              id: generateUuid(),
              userId,
              entityType: 'account',
              entityId: acc.id,
              localPayloadJson: item.payloadJson,
              remotePayloadJson: JSON.stringify(remote),
              reason,
              detectedAt: new Date().toISOString(),
            });
            await repo.markQueueItemFailed(userId, item, reason);
            conflictCount += 1;
            failedCount += 1;
            lastError = reason;
            continue;
          }
        }

        const nextVersion = item.baseVersion > 0 ? item.baseVersion + 1 : 1;
        const { error } = await client.from('accounts').upsert(
          {
            id: acc.id,
            user_id: userId,
            name: acc.name,
            account_type: acc.accountType,
            currency: acc.currency,
            opening_balance_minor: acc.openingBalanceMinor,
            current_balance_minor: acc.currentBalanceMinor,
            is_archived: acc.isArchived,
            institution_code: acc.institutionCode ?? null,
            institution_name: acc.institutionName ?? null,
            logo_url: acc.logoUrl ?? null,
            version: nextVersion,
          },
          { onConflict: 'id' },
        );
        if (error) throw error;
        await repo.markQueueItemSynced(userId, item, nextVersion);
        pushedCount += 1;
      } else if (item.entityType === 'category') {
        if (item.operation === 'delete') {
          const payload = JSON.parse(item.payloadJson) as {
            replacementCategoryId?: string;
          };
          if (payload.replacementCategoryId) {
            const { error } = await client.rpc('reassign_and_delete_category', {
              target_category_id: item.entityId,
              replacement_category_id: payload.replacementCategoryId,
            });
            if (error) throw error;
          } else {
            const { error } = await client
              .from('categories')
              .delete()
              .eq('id', item.entityId)
              .eq('user_id', userId);
            if (error) throw error;
          }
          await repo.markQueueItemSynced(userId, item);
          pushedCount += 1;
          continue;
        }

        const cat = JSON.parse(item.payloadJson) as Category;
        const { error } = await client.from('categories').upsert(
          {
            id: cat.id,
            user_id: userId,
            name: cat.name,
            category_type: cat.categoryType,
            icon: cat.icon,
            color: cat.color,
            is_default: cat.isDefault,
          },
          { onConflict: 'id' },
        );
        if (error) throw error;
        await repo.markQueueItemSynced(userId, item);
        pushedCount += 1;
      } else if (item.entityType === 'transaction') {
        if (item.operation === 'delete') {
          const payload = JSON.parse(item.payloadJson) as { deletedAt: string };
          if (item.baseVersion > 0) {
            const remote = await fetchRemoteTransactionById(client, userId, item.entityId);
            if (remote && remote.version > item.baseVersion) {
              const reason = `Cloud transaction "${remote.title}" was modified on another device (v${remote.version} vs local v${item.baseVersion}).`;
              await repo.recordConflict({
                id: generateUuid(),
                userId,
                entityType: 'transaction',
                entityId: item.entityId,
                localPayloadJson: item.payloadJson,
                remotePayloadJson: JSON.stringify(remote),
                reason,
                detectedAt: new Date().toISOString(),
              });
              await repo.markQueueItemFailed(userId, item, reason);
              conflictCount += 1;
              failedCount += 1;
              lastError = reason;
              continue;
            }
          }
          const { error } = await client
            .from('transactions')
            .update({
              deleted_at: payload.deletedAt,
              version: item.baseVersion + 1,
            })
            .eq('id', item.entityId)
            .eq('user_id', userId);
          if (error) throw error;
          await repo.markQueueItemSynced(userId, item);
          pushedCount += 1;
          continue;
        }

        const tx = JSON.parse(item.payloadJson) as Transaction;
        if (item.baseVersion > 0) {
          const remote = await fetchRemoteTransactionById(client, userId, tx.id);
          if (remote && remote.version > item.baseVersion) {
            const reason = `Cloud transaction "${remote.title}" is at v${remote.version} (local edit based on v${item.baseVersion}).`;
            await repo.recordConflict({
              id: generateUuid(),
              userId,
              entityType: 'transaction',
              entityId: tx.id,
              localPayloadJson: item.payloadJson,
              remotePayloadJson: JSON.stringify(remote),
              reason,
              detectedAt: new Date().toISOString(),
            });
            await repo.markQueueItemFailed(userId, item, reason);
            conflictCount += 1;
            failedCount += 1;
            lastError = reason;
            continue;
          }
        }

        const nextVersion = item.baseVersion > 0 ? item.baseVersion + 1 : 1;
        const { error } = await client.from('transactions').upsert(
          {
            id: tx.id,
            user_id: userId,
            group_id: tx.groupId,
            account_id: tx.accountId,
            transfer_account_id: tx.transferAccountId,
            category_id: tx.categoryId,
            title: tx.title,
            notes: tx.notes,
            transaction_type: tx.transactionType,
            classification: tx.classification,
            amount_minor: tx.amountMinor,
            currency: tx.currency,
            reporting_currency: tx.reportingCurrency,
            exchange_rate: tx.exchangeRate,
            converted_amount_minor: tx.convertedAmountMinor,
            exchange_rate_at: tx.exchangeRateAt,
            principal_minor: tx.principalMinor,
            interest_minor: tx.interestMinor,
            receipt_url: tx.receiptUrl,
            destination_amount_minor: tx.destinationAmountMinor,
            destination_currency: tx.destinationCurrency,
            transfer_exchange_rate: tx.transferExchangeRate,
            recurring_rule_id: tx.recurringRuleId,
            recurring_occurrence_date: tx.recurringOccurrenceDate,
            occurred_at: tx.occurredAt,
            version: nextVersion,
            deleted_at: tx.deletedAt,
          },
          { onConflict: 'id' },
        );
        if (error) throw error;
        await repo.markQueueItemSynced(userId, item, nextVersion);
        pushedCount += 1;
      } else if (item.entityType === 'budget') {
        if (item.operation === 'delete') {
          const { error } = await client
            .from('budgets')
            .delete()
            .eq('id', item.entityId)
            .eq('user_id', userId);
          if (error) throw error;
          await repo.markQueueItemSynced(userId, item);
          pushedCount += 1;
          continue;
        }

        const budget = JSON.parse(item.payloadJson) as Budget;
        const { error } = await client.from('budgets').upsert(
          {
            id: budget.id,
            user_id: userId,
            category_id: budget.categoryId,
            month_key: budget.monthKey,
            limit_minor: budget.limitMinor,
            currency: budget.currency,
          },
          { onConflict: 'id' },
        );
        if (error) throw error;
        await repo.markQueueItemSynced(userId, item);
        pushedCount += 1;
      } else if (item.entityType === 'savings_goal') {
        if (item.operation === 'delete') {
          const { error } = await client
            .from('savings_goals')
            .delete()
            .eq('id', item.entityId)
            .eq('user_id', userId);
          if (error) throw error;
          await repo.markQueueItemSynced(userId, item);
          pushedCount += 1;
          continue;
        }

        const goal = JSON.parse(item.payloadJson) as SavingsGoal;
        const { error } = await client.from('savings_goals').upsert(
          {
            id: goal.id,
            user_id: userId,
            name: goal.name,
            target_minor: goal.targetMinor,
            currency: goal.currency,
            target_date: goal.targetDate,
          },
          { onConflict: 'id' },
        );
        if (error) throw error;
        await repo.markQueueItemSynced(userId, item);
        pushedCount += 1;
      } else if (item.entityType === 'savings_contribution') {
        const contrib = JSON.parse(item.payloadJson) as SavingsContribution;
        const { error } = await client.from('savings_contributions').upsert(
          {
            id: contrib.id,
            user_id: userId,
            goal_id: contrib.goalId,
            account_id: contrib.accountId,
            transaction_id: contrib.transactionId,
            amount_minor: contrib.amountMinor,
            currency: contrib.currency,
            contributed_at: contrib.contributedAt,
            notes: contrib.notes,
          },
          { onConflict: 'id' },
        );
        if (error) throw error;
        await repo.markQueueItemSynced(userId, item);
        pushedCount += 1;
      } else if (item.entityType === 'recurring_rule') {
        if (item.operation === 'delete') {
          const { error } = await client
            .from('recurring_transactions')
            .delete()
            .eq('id', item.entityId)
            .eq('user_id', userId);
          if (error) throw error;
          await repo.markQueueItemSynced(userId, item);
          pushedCount += 1;
          continue;
        }

        const rule = JSON.parse(item.payloadJson) as RecurringTransactionRule;
        const { error } = await client.from('recurring_transactions').upsert(
          {
            id: rule.id,
            user_id: userId,
            account_id: rule.accountId,
            category_id: rule.categoryId,
            title: rule.title,
            notes: rule.notes,
            transaction_type: rule.transactionType,
            classification: rule.classification,
            amount_minor: rule.amountMinor,
            currency: rule.currency,
            frequency: rule.frequency,
            start_date: rule.startDate,
            end_date: rule.endDate,
            next_run_date: rule.nextRunDate,
            last_generated_for: rule.lastGeneratedFor,
            is_active: rule.isActive,
            reminder_enabled: rule.reminderEnabled,
          },
          { onConflict: 'id' },
        );
        if (error) throw error;
        await repo.markQueueItemSynced(userId, item);
        pushedCount += 1;
      }
    } catch (err) {
      const msg = mapSupabaseError(err, 'Synchronization failed.');
      await repo.markQueueItemFailed(userId, item, msg);
      failedCount += 1;
      lastError = msg;
    }
  }

  let pulledRemote = false;
  try {
    const pullFn =
      params.pullRemoteFn ??
      (async (sbClient, uid) => {
        const [
          accounts,
          categories,
          transactions,
          budgets,
          savingsGoals,
          savingsContributions,
          recurringRules,
        ] = await Promise.all([
          listAccounts(sbClient, uid),
          listAndEnsureCategories(sbClient, uid),
          listTransactions(sbClient, uid),
          listBudgets(sbClient, uid),
          listSavingsGoals(sbClient, uid),
          listSavingsContributions(sbClient, uid),
          listRecurringRules(sbClient, uid),
        ]);
        return {
          accounts,
          categories,
          transactions,
          budgets,
          savingsGoals,
          savingsContributions,
          recurringRules,
        };
      });

    const remoteData = await pullFn(client, userId);
    const syncedAt = new Date().toISOString();
    await repo.mergeRemoteSnapshot(userId, remoteData, syncedAt);
    pulledRemote = true;
  } catch (err) {
    lastError = lastError ?? mapSupabaseError(err, 'Unable to fetch remote updates.');
  }

  return {
    pushedCount,
    failedCount,
    conflictCount,
    pulledRemote,
    lastError,
  };
}
