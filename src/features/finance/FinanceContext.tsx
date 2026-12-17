import * as Network from 'expo-network';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  getLocalFinanceRepository,
  type LocalSnapshot,
} from '@/db/localRepository';
import { runCloudSync } from '@/db/syncEngine';
import { useAuth } from '@/features/auth/AuthContext';
import { usePreferences } from '@/features/settings/PreferencesContext';
import { buildExchangeRateSnapshot } from '@/finance/currency';
import { combineDateAndTimeToIso, formatLocalIsoDate } from '@/finance/periods';
import { computeDueRecurringOccurrences } from '@/finance/recurring';
import { listMyGroups } from '@/services/finance/groupService';
import { syncRecurringReminders } from '@/services/notifications/reminderService';
import { getSupabaseClient } from '@/services/supabase/client';
import { mapSupabaseError } from '@/services/supabase/errors';
import type {
  Account,
  Budget,
  Category,
  CreateAccountInput,
  CreateCategoryInput,
  CreateSavingsContributionInput,
  RecurringTransactionRule,
  SaveBudgetInput,
  SaveRecurringRuleInput,
  SaveSavingsGoalInput,
  SaveTransactionInput,
  SavingsContribution,
  SavingsGoal,
  Transaction,
  UpdateAccountInput,
  UpdateCategoryInput,
} from '@/types/finance';
import type { FinancialGroup } from '@/types/groups';
import type { SyncConflict, SyncQueueItem, SyncStateSummary, SyncStatus } from '@/types/sync';
import { generateUuid } from '@/utils/uuid';

export interface FinanceMutationResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface FinanceContextValue {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  savingsContributions: SavingsContribution[];
  recurringRules: RecurringTransactionRule[];
  groups: FinancialGroup[];
  entitySyncStatus: Record<string, SyncStatus>;
  conflicts: SyncConflict[];
  syncState: SyncStateSummary;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refreshAll: () => Promise<void>;
  refreshGroups: () => Promise<void>;
  syncNow: () => Promise<void>;
  resolveConflictKeepCloud: (conflictId: string) => Promise<void>;
  resolveConflictForceLocal: (conflictId: string) => Promise<void>;
  addAccount: (input: CreateAccountInput) => Promise<FinanceMutationResult<Account>>;
  editAccount: (
    accountId: string,
    input: UpdateAccountInput,
  ) => Promise<FinanceMutationResult<Account>>;
  removeAccount: (accountId: string) => Promise<FinanceMutationResult>;
  addCategory: (input: CreateCategoryInput) => Promise<FinanceMutationResult<Category>>;
  editCategory: (
    categoryId: string,
    input: UpdateCategoryInput,
  ) => Promise<FinanceMutationResult<Category>>;
  getCategoryUsageCount: (categoryId: string) => Promise<number>;
  removeCategory: (
    categoryId: string,
    replacementCategoryId?: string,
  ) => Promise<FinanceMutationResult>;
  addTransaction: (input: SaveTransactionInput) => Promise<FinanceMutationResult<Transaction>>;
  editTransaction: (
    transactionId: string,
    currentVersion: number,
    input: SaveTransactionInput,
  ) => Promise<FinanceMutationResult<Transaction>>;
  removeTransaction: (transactionId: string) => Promise<FinanceMutationResult>;
  saveBudget: (input: SaveBudgetInput) => Promise<FinanceMutationResult<Budget>>;
  editBudget: (
    budgetId: string,
    limitMinor: number,
    currency: string,
  ) => Promise<FinanceMutationResult<Budget>>;
  removeBudget: (budgetId: string) => Promise<FinanceMutationResult>;
  addSavingsGoal: (input: SaveSavingsGoalInput) => Promise<FinanceMutationResult<SavingsGoal>>;
  editSavingsGoal: (
    goalId: string,
    input: SaveSavingsGoalInput,
  ) => Promise<FinanceMutationResult<SavingsGoal>>;
  removeSavingsGoal: (goalId: string) => Promise<FinanceMutationResult>;
  addSavingsContribution: (
    input: CreateSavingsContributionInput,
    transferInput?: SaveTransactionInput,
  ) => Promise<FinanceMutationResult<SavingsContribution>>;
  addRecurringRule: (
    input: SaveRecurringRuleInput,
  ) => Promise<FinanceMutationResult<RecurringTransactionRule>>;
  editRecurringRule: (
    ruleId: string,
    input: SaveRecurringRuleInput,
  ) => Promise<FinanceMutationResult<RecurringTransactionRule>>;
  removeRecurringRule: (ruleId: string) => Promise<FinanceMutationResult>;
  processDueRecurringRules: () => Promise<number>;
  clearLocalUserData: () => Promise<void>;
}

const EMPTY_SNAPSHOT: LocalSnapshot = {
  accounts: [],
  categories: [],
  transactions: [],
  budgets: [],
  savingsGoals: [],
  savingsContributions: [],
  recurringRules: [],
  queueItems: [],
  conflicts: [],
  entitySyncStatus: {},
  lastSyncedAt: null,
};

const FinanceContext = createContext<FinanceContextValue | null>(null);

function makeQueueItem(params: {
  userId: string;
  entityType: SyncQueueItem['entityType'];
  entityId: string;
  operation: SyncQueueItem['operation'];
  payload: unknown;
  baseVersion: number;
}): SyncQueueItem {
  const now = new Date().toISOString();
  return {
    id: generateUuid(),
    userId: params.userId,
    entityType: params.entityType,
    entityId: params.entityId,
    operation: params.operation,
    payloadJson: JSON.stringify(params.payload),
    baseVersion: params.baseVersion,
    status: 'pending',
    attemptCount: 0,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth();
  const { remindersEnabled } = usePreferences();
  const client = getSupabaseClient();
  const repo = useMemo(() => getLocalFinanceRepository(), []);

  const [snapshot, setSnapshot] = useState<LocalSnapshot>(EMPTY_SNAPSHOT);
  const [groups, setGroups] = useState<FinancialGroup[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncLastError, setSyncLastError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const syncInFlightRef = useRef(false);
  const wasOnlineRef = useRef(true);

  const reloadFromLocal = useCallback(
    async (userId: string) => {
      const nextSnap = await repo.loadSnapshot(userId);
      setSnapshot(nextSnap);
      return nextSnap;
    },
    [repo],
  );

  const refreshGroups = useCallback(async () => {
    if (!client || status !== 'authenticated' || !user || !isOnline) {
      return;
    }
    try {
      const loaded = await listMyGroups(client, user.id);
      setGroups(loaded);
    } catch {
      // Preserve last known groups if temporarily offline
    }
  }, [client, status, user, isOnline]);

  const runSyncCycle = useCallback(
    async (targetUserId: string, onlineFlag: boolean) => {
      if (!client || !onlineFlag || syncInFlightRef.current) {
        return;
      }

      syncInFlightRef.current = true;
      setIsSyncing(true);
      setSyncLastError(null);

      try {
        const result = await runCloudSync({
          client,
          repo,
          userId: targetUserId,
        });
        await reloadFromLocal(targetUserId);
        try {
          const loadedGroups = await listMyGroups(client, targetUserId);
          setGroups(loadedGroups);
        } catch {
          // Ignore group fetch error if offline
        }
        if (result.lastError) {
          setSyncLastError(result.lastError);
        }
      } catch (err) {
        setSyncLastError(mapSupabaseError(err, 'Synchronization failed.'));
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
      }
    },
    [client, repo, reloadFromLocal],
  );

  // Monitor network connectivity and automatically sync when returning online
  const buildLocalTxFromInput = useCallback(
    (id: string, version: number, createdAt: string, input: SaveTransactionInput): Transaction => {
      const isTransfer = input.transactionType === 'transfer';
      const snap = buildExchangeRateSnapshot({
        amountMinor: input.amountMinor,
        sourceCurrency: input.currency,
        reportingCurrency: input.reportingCurrency,
        exchangeRate: input.exchangeRate,
        exchangeRateAt: input.exchangeRateAt,
      });

      return {
        id,
        userId: user?.id ?? '',
        groupId: input.groupId ?? null,
        accountId: input.accountId,
        transferAccountId: isTransfer ? input.transferAccountId ?? null : null,
        categoryId: isTransfer ? null : input.categoryId ?? null,
        title: input.title.trim(),
        notes: input.notes?.trim() || null,
        transactionType: input.transactionType,
        classification: input.classification,
        amountMinor: input.amountMinor,
        currency: input.currency.trim().toUpperCase(),
        reportingCurrency: snap.reportingCurrency,
        exchangeRate: snap.exchangeRate,
        convertedAmountMinor: input.convertedAmountMinor ?? snap.convertedAmountMinor,
        exchangeRateAt: snap.exchangeRateAt,
        principalMinor: input.principalMinor ?? null,
        interestMinor: input.interestMinor ?? null,
        receiptUrl: input.receiptUrl?.trim() || null,
        destinationAmountMinor: isTransfer ? input.destinationAmountMinor ?? null : null,
        destinationCurrency: isTransfer
          ? input.destinationCurrency?.trim().toUpperCase() ?? null
          : null,
        transferExchangeRate: isTransfer ? input.transferExchangeRate ?? null : null,
        recurringRuleId: input.recurringRuleId ?? null,
        recurringOccurrenceDate: input.recurringOccurrenceDate ?? null,
        occurredAt: input.occurredAt,
        version,
        deletedAt: null,
        createdAt,
        updatedAt: new Date().toISOString(),
      };
    },
    [user],
  );

  const processDueRecurringRules = useCallback(async (): Promise<number> => {
    if (!user) return 0;
    const snap = await repo.loadSnapshot(user.id);
    const today = formatLocalIsoDate(new Date());
    let generatedCount = 0;

    for (const rule of snap.recurringRules) {
      const due = computeDueRecurringOccurrences(rule, today, snap.transactions);
      if (
        due.dueDates.length === 0 &&
        due.nextRunDate === rule.nextRunDate &&
        !due.shouldDeactivate
      ) {
        continue;
      }

      for (const occurrenceDate of due.dueDates) {
        const now = new Date().toISOString();
        const tx = buildLocalTxFromInput(generateUuid(), 1, now, {
          title: rule.title,
          notes: rule.notes ?? `Recurring (${rule.frequency})`,
          transactionType: rule.transactionType,
          classification: rule.classification,
          amountMinor: rule.amountMinor,
          currency: rule.currency,
          reportingCurrency: rule.currency,
          exchangeRate: '1',
          convertedAmountMinor: rule.amountMinor,
          accountId: rule.accountId,
          categoryId: rule.categoryId,
          recurringRuleId: rule.id,
          recurringOccurrenceDate: occurrenceDate,
          occurredAt: combineDateAndTimeToIso(occurrenceDate, '09:00'),
        });

        await repo.upsertLocalTransaction(
          tx,
          makeQueueItem({
            userId: user.id,
            entityType: 'transaction',
            entityId: tx.id,
            operation: 'upsert',
            payload: tx,
            baseVersion: 0,
          }),
        );
        generatedCount += 1;
      }

      const updatedRule: RecurringTransactionRule = {
        ...rule,
        nextRunDate: due.nextRunDate,
        lastGeneratedFor: due.lastGeneratedFor,
        isActive: due.shouldDeactivate ? false : rule.isActive,
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertLocalRecurringRule(
        updatedRule,
        makeQueueItem({
          userId: user.id,
          entityType: 'recurring_rule',
          entityId: updatedRule.id,
          operation: 'upsert',
          payload: updatedRule,
          baseVersion: 1,
        }),
      );
    }

    const refreshed = await reloadFromLocal(user.id);
    void syncRecurringReminders(refreshed.recurringRules, remindersEnabled);
    if (generatedCount > 0 && isOnline && client) {
      void runSyncCycle(user.id, true);
    }
    return generatedCount;
  }, [
    user,
    repo,
    buildLocalTxFromInput,
    reloadFromLocal,
    remindersEnabled,
    isOnline,
    client,
    runSyncCycle,
  ]);

  useEffect(() => {
    let isMounted = true;

    async function checkInitialNetwork() {
      try {
        const state = await Network.getNetworkStateAsync();
        if (!isMounted) return;
        const online = Boolean(state.isConnected && state.isInternetReachable !== false);
        wasOnlineRef.current = online;
        setIsOnline(online);
      } catch {
        // Default to online assumption if network status API is unavailable
      }
    }

    void checkInitialNetwork();

    const subscription = Network.addNetworkStateListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      const justCameOnline = !wasOnlineRef.current && online;
      wasOnlineRef.current = online;
      setIsOnline(online);

      if (justCameOnline && status === 'authenticated' && user) {
        void runSyncCycle(user.id, true);
      }
    });

    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, [status, user, runSyncCycle]);

  // Initial local SQLite load + background cloud sync
  useEffect(() => {
    if (status !== 'authenticated' || !user) {
      return;
    }

    let isMounted = true;

    async function bootstrapData() {
      if (!user) return;
      try {
        await reloadFromLocal(user.id);
        if (!isMounted) return;
        setError(null);
      } catch (err) {
        if (!isMounted) return;
        setError(mapSupabaseError(err, 'Unable to read local offline database.'));
      } finally {
        if (isMounted) {
          setLoadedUserId(user.id);
        }
      }

      if (isMounted && client && wasOnlineRef.current) {
        await runSyncCycle(user.id, true);
      }
      if (isMounted) {
        await processDueRecurringRules();
      }
    }

    void bootstrapData();

    return () => {
      isMounted = false;
    };
  }, [status, user, client, reloadFromLocal, runSyncCycle, processDueRecurringRules]);

  const syncNow = useCallback(async () => {
    if (!user || status !== 'authenticated') return;
    await runSyncCycle(user.id, isOnline);
  }, [user, status, isOnline, runSyncCycle]);

  const refreshAll = useCallback(async () => {
    if (!user || status !== 'authenticated') return;
    setRefreshing(true);
    setError(null);
    try {
      await reloadFromLocal(user.id);
      if (isOnline && client) {
        await runSyncCycle(user.id, true);
      }
    } catch (err) {
      setError(mapSupabaseError(err, 'Unable to refresh data.'));
    } finally {
      setRefreshing(false);
    }
  }, [user, status, isOnline, client, reloadFromLocal, runSyncCycle]);

  const resolveConflictKeepCloud = useCallback(
    async (conflictId: string) => {
      if (!user) return;
      await repo.resolveConflictKeepCloud(user.id, conflictId);
      await reloadFromLocal(user.id);
    },
    [user, repo, reloadFromLocal],
  );

  const resolveConflictForceLocal = useCallback(
    async (conflictId: string) => {
      if (!user) return;
      await repo.resolveConflictForceLocal(user.id, conflictId);
      await reloadFromLocal(user.id);
      if (isOnline && client) {
        await runSyncCycle(user.id, true);
      }
    },
    [user, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const addAccount = useCallback(
    async (input: CreateAccountInput): Promise<FinanceMutationResult<Account>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      try {
        const now = new Date().toISOString();
        const account: Account = {
          id: generateUuid(),
          userId: user.id,
          name: input.name.trim(),
          accountType: input.accountType,
          currency: input.currency.trim().toUpperCase(),
          openingBalanceMinor: input.openingBalanceMinor,
          currentBalanceMinor: input.openingBalanceMinor,
          isArchived: false,
          institutionCode: input.institutionCode ?? null,
          institutionName: input.institutionName ?? null,
          logoUrl: input.logoUrl ?? null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        };

        await repo.upsertLocalAccount(
          account,
          makeQueueItem({
            userId: user.id,
            entityType: 'account',
            entityId: account.id,
            operation: 'upsert',
            payload: account,
            baseVersion: 0,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: account };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to create account.') };
      }
    },
    [user, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const editAccount = useCallback(
    async (
      accountId: string,
      input: UpdateAccountInput,
    ): Promise<FinanceMutationResult<Account>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      const existing = snapshot.accounts.find((a) => a.id === accountId);
      if (!existing) return { ok: false, error: 'Account not found.' };

      try {
        const now = new Date().toISOString();
        const updated: Account = {
          ...existing,
          name: input.name !== undefined ? input.name.trim() : existing.name,
          accountType: input.accountType ?? existing.accountType,
          currency:
            input.currency !== undefined
              ? input.currency.trim().toUpperCase()
              : existing.currency,
          openingBalanceMinor: input.openingBalanceMinor ?? existing.openingBalanceMinor,
          isArchived: input.isArchived ?? existing.isArchived,
          institutionCode:
            input.institutionCode !== undefined
              ? input.institutionCode
              : (existing.institutionCode ?? null),
          institutionName:
            input.institutionName !== undefined
              ? input.institutionName
              : (existing.institutionName ?? null),
          logoUrl:
            input.logoUrl !== undefined ? input.logoUrl : (existing.logoUrl ?? null),
          updatedAt: now,
        };

        await repo.upsertLocalAccount(
          updated,
          makeQueueItem({
            userId: user.id,
            entityType: 'account',
            entityId: updated.id,
            operation: 'upsert',
            payload: updated,
            baseVersion: existing.version,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: updated };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to update account.') };
      }
    },
    [user, snapshot.accounts, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const removeAccount = useCallback(
    async (accountId: string): Promise<FinanceMutationResult> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      const usageCount = snapshot.transactions.filter(
        (t) => !t.deletedAt && (t.accountId === accountId || t.transferAccountId === accountId),
      ).length;
      if (usageCount > 0) {
        return {
          ok: false,
          error: `This account has ${usageCount} transaction(s). Archive it instead of deleting so your ledger stays accurate.`,
        };
      }
      const existing = snapshot.accounts.find((a) => a.id === accountId);

      try {
        await repo.deleteLocalAccount(
          user.id,
          accountId,
          makeQueueItem({
            userId: user.id,
            entityType: 'account',
            entityId: accountId,
            operation: 'delete',
            payload: { id: accountId },
            baseVersion: existing?.version ?? 1,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to delete account.') };
      }
    },
    [user, snapshot.transactions, snapshot.accounts, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const addCategory = useCallback(
    async (input: CreateCategoryInput): Promise<FinanceMutationResult<Category>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      try {
        const now = new Date().toISOString();
        const category: Category = {
          id: generateUuid(),
          userId: user.id,
          name: input.name.trim(),
          categoryType: input.categoryType,
          icon: input.icon,
          color: input.color ?? null,
          isDefault: false,
          createdAt: now,
          updatedAt: now,
        };
        await repo.upsertLocalCategory(
          category,
          makeQueueItem({
            userId: user.id,
            entityType: 'category',
            entityId: category.id,
            operation: 'upsert',
            payload: category,
            baseVersion: 0,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: category };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to create category.') };
      }
    },
    [user, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const editCategory = useCallback(
    async (
      categoryId: string,
      input: UpdateCategoryInput,
    ): Promise<FinanceMutationResult<Category>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      const existing = snapshot.categories.find((c) => c.id === categoryId);
      if (!existing) return { ok: false, error: 'Category not found.' };

      try {
        const updated: Category = {
          ...existing,
          name: input.name !== undefined ? input.name.trim() : existing.name,
          icon: input.icon ?? existing.icon,
          color: input.color !== undefined ? input.color : existing.color,
          updatedAt: new Date().toISOString(),
        };
        await repo.upsertLocalCategory(
          updated,
          makeQueueItem({
            userId: user.id,
            entityType: 'category',
            entityId: updated.id,
            operation: 'upsert',
            payload: updated,
            baseVersion: 1,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: updated };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to update category.') };
      }
    },
    [user, snapshot.categories, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const getCategoryUsageCount = useCallback(
    async (categoryId: string): Promise<number> => {
      return snapshot.transactions.filter(
        (tx) => !tx.deletedAt && tx.categoryId === categoryId,
      ).length;
    },
    [snapshot.transactions],
  );

  const removeCategory = useCallback(
    async (categoryId: string, replacementCategoryId?: string): Promise<FinanceMutationResult> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      const usageCount = await getCategoryUsageCount(categoryId);
      if (usageCount > 0 && !replacementCategoryId) {
        return {
          ok: false,
          error: `This category is used by ${usageCount} transaction(s). Select a replacement category first.`,
        };
      }
      try {
        await repo.deleteLocalCategory(
          user.id,
          categoryId,
          replacementCategoryId,
          makeQueueItem({
            userId: user.id,
            entityType: 'category',
            entityId: categoryId,
            operation: 'delete',
            payload: { id: categoryId, replacementCategoryId },
            baseVersion: 1,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to delete category.') };
      }
    },
    [user, getCategoryUsageCount, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const addTransaction = useCallback(
    async (input: SaveTransactionInput): Promise<FinanceMutationResult<Transaction>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      try {
        const now = new Date().toISOString();
        const tx = buildLocalTxFromInput(generateUuid(), 1, now, input);
        await repo.upsertLocalTransaction(
          tx,
          makeQueueItem({
            userId: user.id,
            entityType: 'transaction',
            entityId: tx.id,
            operation: 'upsert',
            payload: tx,
            baseVersion: 0,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: tx };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to save transaction.') };
      }
    },
    [user, buildLocalTxFromInput, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const editTransaction = useCallback(
    async (
      transactionId: string,
      currentVersion: number,
      input: SaveTransactionInput,
    ): Promise<FinanceMutationResult<Transaction>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      const existing = snapshot.transactions.find((t) => t.id === transactionId);
      if (!existing) return { ok: false, error: 'Transaction not found.' };

      try {
        const updated = buildLocalTxFromInput(
          transactionId,
          currentVersion,
          existing.createdAt,
          input,
        );
        await repo.upsertLocalTransaction(
          updated,
          makeQueueItem({
            userId: user.id,
            entityType: 'transaction',
            entityId: updated.id,
            operation: 'upsert',
            payload: updated,
            baseVersion: currentVersion,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: updated };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to update transaction.') };
      }
    },
    [user, snapshot.transactions, buildLocalTxFromInput, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const removeTransaction = useCallback(
    async (transactionId: string): Promise<FinanceMutationResult> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      const existing = snapshot.transactions.find((t) => t.id === transactionId);
      if (!existing) return { ok: false, error: 'Transaction not found.' };

      try {
        const deletedAt = new Date().toISOString();
        await repo.softDeleteLocalTransaction(
          user.id,
          transactionId,
          deletedAt,
          makeQueueItem({
            userId: user.id,
            entityType: 'transaction',
            entityId: transactionId,
            operation: 'delete',
            payload: { id: transactionId, deletedAt },
            baseVersion: existing.version,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to delete transaction.') };
      }
    },
    [user, snapshot.transactions, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const saveBudget = useCallback(
    async (input: SaveBudgetInput): Promise<FinanceMutationResult<Budget>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      try {
        const now = new Date().toISOString();
        const existing = snapshot.budgets.find(
          (b) => b.categoryId === input.categoryId && b.monthKey === input.monthKey,
        );
        const budget: Budget = {
          id: existing?.id ?? generateUuid(),
          userId: user.id,
          categoryId: input.categoryId,
          monthKey: input.monthKey,
          limitMinor: input.limitMinor,
          currency: input.currency.trim().toUpperCase(),
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        await repo.upsertLocalBudget(
          budget,
          makeQueueItem({
            userId: user.id,
            entityType: 'budget',
            entityId: budget.id,
            operation: 'upsert',
            payload: budget,
            baseVersion: existing ? 1 : 0,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: budget };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to save budget.') };
      }
    },
    [user, snapshot.budgets, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const editBudget = useCallback(
    async (
      budgetId: string,
      limitMinor: number,
      currency: string,
    ): Promise<FinanceMutationResult<Budget>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      const existing = snapshot.budgets.find((b) => b.id === budgetId);
      if (!existing) return { ok: false, error: 'Budget not found.' };

      try {
        const updated: Budget = {
          ...existing,
          limitMinor,
          currency: currency.trim().toUpperCase(),
          updatedAt: new Date().toISOString(),
        };
        await repo.upsertLocalBudget(
          updated,
          makeQueueItem({
            userId: user.id,
            entityType: 'budget',
            entityId: updated.id,
            operation: 'upsert',
            payload: updated,
            baseVersion: 1,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: updated };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to update budget.') };
      }
    },
    [user, snapshot.budgets, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const removeBudget = useCallback(
    async (budgetId: string): Promise<FinanceMutationResult> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      try {
        await repo.deleteLocalBudget(
          user.id,
          budgetId,
          makeQueueItem({
            userId: user.id,
            entityType: 'budget',
            entityId: budgetId,
            operation: 'delete',
            payload: { id: budgetId },
            baseVersion: 1,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to delete budget.') };
      }
    },
    [user, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const addSavingsGoal = useCallback(
    async (input: SaveSavingsGoalInput): Promise<FinanceMutationResult<SavingsGoal>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      try {
        const now = new Date().toISOString();
        const goal: SavingsGoal = {
          id: generateUuid(),
          userId: user.id,
          name: input.name.trim(),
          targetMinor: input.targetMinor,
          currency: input.currency.trim().toUpperCase(),
          targetDate: input.targetDate ?? null,
          createdAt: now,
          updatedAt: now,
        };
        await repo.upsertLocalSavingsGoal(
          goal,
          makeQueueItem({
            userId: user.id,
            entityType: 'savings_goal',
            entityId: goal.id,
            operation: 'upsert',
            payload: goal,
            baseVersion: 0,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: goal };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to create savings goal.') };
      }
    },
    [user, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const editSavingsGoal = useCallback(
    async (
      goalId: string,
      input: SaveSavingsGoalInput,
    ): Promise<FinanceMutationResult<SavingsGoal>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      const existing = snapshot.savingsGoals.find((g) => g.id === goalId);
      if (!existing) return { ok: false, error: 'Savings goal not found.' };

      try {
        const updated: SavingsGoal = {
          ...existing,
          name: input.name.trim(),
          targetMinor: input.targetMinor,
          currency: input.currency.trim().toUpperCase(),
          targetDate: input.targetDate ?? null,
          updatedAt: new Date().toISOString(),
        };
        await repo.upsertLocalSavingsGoal(
          updated,
          makeQueueItem({
            userId: user.id,
            entityType: 'savings_goal',
            entityId: updated.id,
            operation: 'upsert',
            payload: updated,
            baseVersion: 1,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: updated };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to update savings goal.') };
      }
    },
    [user, snapshot.savingsGoals, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const removeSavingsGoal = useCallback(
    async (goalId: string): Promise<FinanceMutationResult> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      try {
        await repo.deleteLocalSavingsGoal(
          user.id,
          goalId,
          makeQueueItem({
            userId: user.id,
            entityType: 'savings_goal',
            entityId: goalId,
            operation: 'delete',
            payload: { id: goalId },
            baseVersion: 1,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to delete savings goal.') };
      }
    },
    [user, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const addSavingsContribution = useCallback(
    async (
      input: CreateSavingsContributionInput,
      transferInput?: SaveTransactionInput,
    ): Promise<FinanceMutationResult<SavingsContribution>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      try {
        const now = new Date().toISOString();
        let linkedTxId = input.transactionId ?? null;

        if (transferInput) {
          const transferTx = buildLocalTxFromInput(generateUuid(), 1, now, transferInput);
          linkedTxId = transferTx.id;
          await repo.upsertLocalTransaction(
            transferTx,
            makeQueueItem({
              userId: user.id,
              entityType: 'transaction',
              entityId: transferTx.id,
              operation: 'upsert',
              payload: transferTx,
              baseVersion: 0,
            }),
          );
        }

        const contribution: SavingsContribution = {
          id: generateUuid(),
          userId: user.id,
          goalId: input.goalId,
          accountId: input.accountId ?? null,
          transactionId: linkedTxId,
          amountMinor: input.amountMinor,
          currency: input.currency.trim().toUpperCase(),
          contributedAt: input.contributedAt,
          notes: input.notes?.trim() || null,
          createdAt: now,
          updatedAt: now,
        };

        await repo.upsertLocalSavingsContribution(
          contribution,
          makeQueueItem({
            userId: user.id,
            entityType: 'savings_contribution',
            entityId: contribution.id,
            operation: 'upsert',
            payload: contribution,
            baseVersion: 0,
          }),
        );
        await reloadFromLocal(user.id);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: contribution };
      } catch (err) {
        return {
          ok: false,
          error: mapSupabaseError(err, 'Unable to record savings contribution.'),
        };
      }
    },
    [user, buildLocalTxFromInput, repo, reloadFromLocal, isOnline, client, runSyncCycle],
  );

  const addRecurringRule = useCallback(
    async (
      input: SaveRecurringRuleInput,
    ): Promise<FinanceMutationResult<RecurringTransactionRule>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      try {
        const now = new Date().toISOString();
        const rule: RecurringTransactionRule = {
          id: generateUuid(),
          userId: user.id,
          accountId: input.accountId,
          categoryId: input.categoryId ?? null,
          title: input.title.trim(),
          notes: input.notes?.trim() || null,
          transactionType: input.transactionType,
          classification: input.classification ?? 'standard',
          amountMinor: input.amountMinor,
          currency: input.currency.trim().toUpperCase(),
          frequency: input.frequency,
          startDate: input.startDate,
          endDate: input.endDate ?? null,
          nextRunDate: input.startDate,
          lastGeneratedFor: null,
          isActive: input.isActive ?? true,
          reminderEnabled: input.reminderEnabled,
          createdAt: now,
          updatedAt: now,
        };
        await repo.upsertLocalRecurringRule(
          rule,
          makeQueueItem({
            userId: user.id,
            entityType: 'recurring_rule',
            entityId: rule.id,
            operation: 'upsert',
            payload: rule,
            baseVersion: 0,
          }),
        );
        await processDueRecurringRules();
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: rule };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to create recurring rule.') };
      }
    },
    [user, repo, processDueRecurringRules, isOnline, client, runSyncCycle],
  );

  const editRecurringRule = useCallback(
    async (
      ruleId: string,
      input: SaveRecurringRuleInput,
    ): Promise<FinanceMutationResult<RecurringTransactionRule>> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      const existing = snapshot.recurringRules.find((r) => r.id === ruleId);
      if (!existing) return { ok: false, error: 'Recurring rule not found.' };

      try {
        const updated: RecurringTransactionRule = {
          ...existing,
          accountId: input.accountId,
          categoryId: input.categoryId ?? null,
          title: input.title.trim(),
          notes: input.notes?.trim() || null,
          transactionType: input.transactionType,
          classification: input.classification ?? existing.classification,
          amountMinor: input.amountMinor,
          currency: input.currency.trim().toUpperCase(),
          frequency: input.frequency,
          startDate: input.startDate,
          endDate: input.endDate ?? null,
          isActive: input.isActive ?? existing.isActive,
          reminderEnabled: input.reminderEnabled,
          updatedAt: new Date().toISOString(),
        };
        await repo.upsertLocalRecurringRule(
          updated,
          makeQueueItem({
            userId: user.id,
            entityType: 'recurring_rule',
            entityId: updated.id,
            operation: 'upsert',
            payload: updated,
            baseVersion: 1,
          }),
        );
        const snap = await reloadFromLocal(user.id);
        void syncRecurringReminders(snap.recurringRules, remindersEnabled);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true, data: updated };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to update recurring rule.') };
      }
    },
    [
      user,
      snapshot.recurringRules,
      repo,
      reloadFromLocal,
      remindersEnabled,
      isOnline,
      client,
      runSyncCycle,
    ],
  );

  const removeRecurringRule = useCallback(
    async (ruleId: string): Promise<FinanceMutationResult> => {
      if (!user) return { ok: false, error: 'You must be signed in.' };
      try {
        await repo.deleteLocalRecurringRule(
          user.id,
          ruleId,
          makeQueueItem({
            userId: user.id,
            entityType: 'recurring_rule',
            entityId: ruleId,
            operation: 'delete',
            payload: { id: ruleId },
            baseVersion: 1,
          }),
        );
        const snap = await reloadFromLocal(user.id);
        void syncRecurringReminders(snap.recurringRules, remindersEnabled);
        if (isOnline && client) void runSyncCycle(user.id, true);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapSupabaseError(err, 'Unable to delete recurring rule.') };
      }
    },
    [user, repo, reloadFromLocal, remindersEnabled, isOnline, client, runSyncCycle],
  );

  const clearLocalUserData = useCallback(async () => {
    if (!user) return;
    await repo.clearUserLocalData(user.id);
    setSnapshot(EMPTY_SNAPSHOT);
    setGroups([]);
  }, [user, repo]);

  const value = useMemo<FinanceContextValue>(() => {
    const isSignedIn = status === 'authenticated' && Boolean(user);
    const loading = isSignedIn && user !== null && loadedUserId !== user.id;

    let pendingCount = 0;
    let failedCount = 0;
    for (const q of snapshot.queueItems) {
      if (q.status === 'pending') pendingCount += 1;
      else if (q.status === 'failed') failedCount += 1;
    }

    const syncState: SyncStateSummary = {
      isOnline,
      isSyncing,
      pendingCount,
      failedCount,
      conflictCount: snapshot.conflicts.length,
      lastSyncedAt: snapshot.lastSyncedAt,
      lastError: syncLastError,
    };

    return {
      accounts: isSignedIn ? snapshot.accounts : [],
      categories: isSignedIn ? snapshot.categories : [],
      transactions: isSignedIn ? snapshot.transactions : [],
      budgets: isSignedIn ? snapshot.budgets : [],
      savingsGoals: isSignedIn ? snapshot.savingsGoals : [],
      savingsContributions: isSignedIn ? snapshot.savingsContributions : [],
      recurringRules: isSignedIn ? snapshot.recurringRules : [],
      groups: isSignedIn ? groups : [],
      entitySyncStatus: isSignedIn ? snapshot.entitySyncStatus : {},
      conflicts: isSignedIn ? snapshot.conflicts : [],
      syncState,
      loading,
      refreshing,
      error,
      refreshAll,
      refreshGroups,
      syncNow,
      resolveConflictKeepCloud,
      resolveConflictForceLocal,
      addAccount,
      editAccount,
      removeAccount,
      addCategory,
      editCategory,
      getCategoryUsageCount,
      removeCategory,
      addTransaction,
      editTransaction,
      removeTransaction,
      saveBudget,
      editBudget,
      removeBudget,
      addSavingsGoal,
      editSavingsGoal,
      removeSavingsGoal,
      addSavingsContribution,
      addRecurringRule,
      editRecurringRule,
      removeRecurringRule,
      processDueRecurringRules,
      clearLocalUserData,
    };
  }, [
    status,
    user,
    loadedUserId,
    snapshot,
    groups,
    isOnline,
    isSyncing,
    syncLastError,
    refreshing,
    error,
    refreshAll,
    refreshGroups,
    syncNow,
    resolveConflictKeepCloud,
    resolveConflictForceLocal,
    addAccount,
    editAccount,
    removeAccount,
    addCategory,
    editCategory,
    getCategoryUsageCount,
    removeCategory,
    addTransaction,
    editTransaction,
    removeTransaction,
    saveBudget,
    editBudget,
    removeBudget,
    addSavingsGoal,
    editSavingsGoal,
    removeSavingsGoal,
    addSavingsContribution,
    addRecurringRule,
    editRecurringRule,
    removeRecurringRule,
    processDueRecurringRules,
    clearLocalUserData,
  ]);

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

/**
 * Accesses offline-first SQLite financial data, cloud sync status, and mutations.
 */
export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error('useFinance must be used inside FinanceProvider');
  }
  return ctx;
}
