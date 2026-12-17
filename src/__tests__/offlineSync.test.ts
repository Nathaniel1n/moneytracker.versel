import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';

import { InMemoryFinanceRepository } from '@/db/localRepository';
import { runCloudSync } from '@/db/syncEngine';
import type { Account, Transaction } from '@/types/finance';
import type { SyncQueueItem } from '@/types/sync';

let mockUuidCounter = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => {
    mockUuidCounter += 1;
    return `00000000-0000-4000-8000-${String(mockUuidCounter).padStart(12, '0')}`;
  }),
}));

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc-1',
    userId: 'user-1',
    name: 'Cash',
    accountType: 'cash',
    currency: 'GHS',
    openingBalanceMinor: 100000,
    currentBalanceMinor: 100000,
    isArchived: false,
    version: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    userId: 'user-1',
    groupId: null,
    accountId: 'acc-1',
    transferAccountId: null,
    categoryId: 'cat-food',
    title: 'Groceries',
    notes: null,
    transactionType: 'expense',
    classification: 'standard',
    amountMinor: 25000,
    currency: 'GHS',
    reportingCurrency: 'GHS',
    exchangeRate: '1',
    convertedAmountMinor: 25000,
    exchangeRateAt: '2026-12-10T10:00:00Z',
    principalMinor: null,
    interestMinor: null,
    receiptUrl: null,
    destinationAmountMinor: null,
    destinationCurrency: null,
    transferExchangeRate: null,
    recurringRuleId: null,
    recurringOccurrenceDate: null,
    occurredAt: '2026-12-10T10:00:00Z',
    version: 1,
    deletedAt: null,
    createdAt: '2026-12-10T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
    ...overrides,
  };
}

function makeQueueItem(
  entityType: SyncQueueItem['entityType'],
  entityId: string,
  operation: SyncQueueItem['operation'],
  payload: unknown,
  baseVersion: number,
): SyncQueueItem {
  return {
    id: `q-${entityType}-${entityId}`,
    userId: 'user-1',
    entityType,
    entityId,
    operation,
    payloadJson: JSON.stringify(payload),
    baseVersion,
    status: 'pending',
    attemptCount: 0,
    lastError: null,
    createdAt: '2026-12-14T10:00:00Z',
    updatedAt: '2026-12-14T10:00:00Z',
  };
}

describe('Phase 7 Offline Storage & Queue Coalescing', () => {
  let repo: InMemoryFinanceRepository;

  beforeEach(() => {
    repo = new InMemoryFinanceRepository();
    mockUuidCounter = 0;
  });

  it('adds, edits, and deletes transactions offline while keeping local balances accurate', async () => {
    const acc = makeAccount();
    await repo.upsertLocalAccount(
      acc,
      makeQueueItem('account', acc.id, 'upsert', acc, 0),
    );

    const tx = makeTx({ id: 'tx-offline-1', amountMinor: 25000 });
    await repo.upsertLocalTransaction(
      tx,
      makeQueueItem('transaction', tx.id, 'upsert', tx, 0),
    );

    let snap = await repo.loadSnapshot('user-1');
    expect(snap.accounts[0]?.currentBalanceMinor).toBe(75000);
    expect(snap.queueItems).toHaveLength(2);

    // Edit the offline transaction before sync — queue must coalesce to 1 item per entity
    const edited = { ...tx, amountMinor: 40000 };
    await repo.upsertLocalTransaction(
      edited,
      makeQueueItem('transaction', tx.id, 'upsert', edited, 0),
    );
    snap = await repo.loadSnapshot('user-1');
    expect(snap.accounts[0]?.currentBalanceMinor).toBe(60000);
    expect(snap.queueItems).toHaveLength(2);

    // Soft-delete unsynced transaction — removes pending queue entry and restores balance
    await repo.softDeleteLocalTransaction(
      'user-1',
      tx.id,
      '2026-12-14T11:00:00Z',
      makeQueueItem('transaction', tx.id, 'delete', { id: tx.id }, 0),
    );
    snap = await repo.loadSnapshot('user-1');
    expect(snap.transactions).toHaveLength(0);
    expect(snap.accounts[0]?.currentBalanceMinor).toBe(100000);
    expect(snap.queueItems).toHaveLength(1); // Only account remains
  });

  it('protects unsynced local changes from being overwritten during remote pull merge', async () => {
    const syncedTx = makeTx({ id: 'tx-synced', title: 'Local Edited Title', version: 1 });
    await repo.upsertLocalTransaction(
      syncedTx,
      makeQueueItem('transaction', syncedTx.id, 'upsert', syncedTx, 1),
    );

    await repo.mergeRemoteSnapshot(
      'user-1',
      {
        accounts: [makeAccount()],
        categories: [],
        transactions: [makeTx({ id: 'tx-synced', title: 'Stale Cloud Title', version: 1 })],
        budgets: [],
        savingsGoals: [],
        savingsContributions: [],
      },
      '2026-12-14T12:00:00Z',
    );

    const snap = await repo.loadSnapshot('user-1');
    expect(snap.transactions[0]?.title).toBe('Local Edited Title');
  });
});

describe('Phase 7 Cloud Synchronization, Idempotency & Conflict Detection', () => {
  let repo: InMemoryFinanceRepository;

  beforeEach(() => {
    repo = new InMemoryFinanceRepository();
    mockUuidCounter = 0;
  });

  it('pushes pending records in dependency order without duplicates and handles retry after network failure', async () => {
    const acc = makeAccount({ id: 'acc-new' });
    const tx = makeTx({ id: 'tx-new', accountId: 'acc-new' });

    await repo.upsertLocalAccount(acc, makeQueueItem('account', acc.id, 'upsert', acc, 0));
    await repo.upsertLocalTransaction(
      tx,
      makeQueueItem('transaction', tx.id, 'upsert', tx, 0),
    );

    const upsertedTables: string[] = [];
    const upsertedIds = new Set<string>();
    let shouldFailTxOnce = true;

    const mockClient = {
      from: jest.fn((table: string) => ({
        upsert: jest.fn(async (payload: { id: string }) => {
          if (table === 'transactions' && shouldFailTxOnce) {
            shouldFailTxOnce = false;
            return { error: { message: 'Network request failed' } };
          }
          upsertedTables.push(table);
          upsertedIds.add(`${table}:${payload.id}`);
          return { error: null };
        }),
      })),
    } as unknown as SupabaseClient;

    const pullRemoteFn = jest.fn(async () => ({
      accounts: [acc],
      categories: [],
      transactions: [tx],
      budgets: [],
      savingsGoals: [],
      savingsContributions: [],
    }));

    // First sync: account succeeds, transaction fails mid-flight due to network interruption
    const firstRun = await runCloudSync({
      client: mockClient,
      repo,
      userId: 'user-1',
      pullRemoteFn,
    });
    expect(firstRun.pushedCount).toBe(1);
    expect(firstRun.failedCount).toBe(1);

    let snap = await repo.loadSnapshot('user-1');
    expect(snap.queueItems).toHaveLength(1);
    expect(snap.queueItems[0]?.status).toBe('failed');
    expect(snap.transactions).toHaveLength(1); // Local data preserved

    // Second sync (retry): transaction pushes cleanly with exact same UUID -> no duplicates
    const secondRun = await runCloudSync({
      client: mockClient,
      repo,
      userId: 'user-1',
      pullRemoteFn,
    });
    expect(secondRun.pushedCount).toBe(1);
    expect(secondRun.failedCount).toBe(0);
    expect(upsertedTables).toEqual(['accounts', 'transactions']);
    expect(upsertedIds.size).toBe(2);

    snap = await repo.loadSnapshot('user-1');
    expect(snap.queueItems).toHaveLength(0);
    expect(snap.lastSyncedAt).not.toBeNull();
  });

  it('detects version conflicts instead of blindly overwriting newer cloud data, and allows deliberate resolution', async () => {
    const localEditedTx = makeTx({
      id: 'tx-conflict',
      title: 'Phone Offline Edit',
      amountMinor: 30000,
      version: 1,
    });
    await repo.upsertLocalTransaction(
      localEditedTx,
      makeQueueItem('transaction', localEditedTx.id, 'upsert', localEditedTx, 1),
    );

    const remoteNewerRow = {
      id: 'tx-conflict',
      user_id: 'user-1',
      group_id: null,
      account_id: 'acc-1',
      transfer_account_id: null,
      category_id: 'cat-food',
      title: 'Tablet Newer Cloud Edit',
      notes: null,
      transaction_type: 'expense',
      classification: 'standard',
      amount_minor: 45000,
      currency: 'GHS',
      reporting_currency: 'GHS',
      exchange_rate: '1',
      converted_amount_minor: 45000,
      exchange_rate_at: '2026-12-10T10:00:00Z',
      principal_minor: null,
      interest_minor: null,
      receipt_url: null,
      destination_amount_minor: null,
      destination_currency: null,
      transfer_exchange_rate: null,
      occurred_at: '2026-12-10T10:00:00Z',
      version: 2, // Newer than baseVersion=1!
      deleted_at: null,
      created_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-14T11:30:00Z',
    };

    const upsertSpy = jest.fn(async () => ({ error: null }));
    const mockClient = {
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            eq: jest.fn(() => ({
              maybeSingle: jest.fn(async () => ({ data: remoteNewerRow, error: null })),
            })),
          })),
        })),
        upsert: upsertSpy,
      })),
    } as unknown as SupabaseClient;

    const pullRemoteFn = jest.fn(async () => ({
      accounts: [makeAccount()],
      categories: [],
      transactions: [makeTx({ id: 'tx-conflict', title: 'Tablet Newer Cloud Edit', version: 2 })],
      budgets: [],
      savingsGoals: [],
      savingsContributions: [],
    }));

    const result = await runCloudSync({
      client: mockClient,
      repo,
      userId: 'user-1',
      pullRemoteFn,
    });

    expect(result.conflictCount).toBe(1);
    expect(upsertSpy).not.toHaveBeenCalled(); // Did NOT overwrite newer cloud data!

    let snap = await repo.loadSnapshot('user-1');
    expect(snap.conflicts).toHaveLength(1);
    expect(snap.transactions[0]?.title).toBe('Phone Offline Edit');

    // User chooses "Keep Cloud"
    await repo.resolveConflictKeepCloud('user-1', snap.conflicts[0]!.id);
    snap = await repo.loadSnapshot('user-1');
    expect(snap.conflicts).toHaveLength(0);
    expect(snap.queueItems).toHaveLength(0);
    expect(snap.transactions[0]?.title).toBe('Tablet Newer Cloud Edit');
  });
});
