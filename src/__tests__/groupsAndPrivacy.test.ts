import { describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';

import {
  canAssignRole,
  canEditOrDeleteGroupTransaction,
  canInviteToGroup,
  canManageGroupSettings,
  canRemoveGroupMember,
  computeGroupSpendingReport,
} from '@/finance/groups';
import {
  acceptGroupInvitation,
  createGroupInvitation,
} from '@/services/finance/groupService';
import type { SharedGroupTransaction } from '@/types/groups';

function makeSharedTx(
  overrides: Partial<SharedGroupTransaction> = {},
): SharedGroupTransaction {
  return {
    id: 'stx-1',
    userId: 'alice',
    creatorName: 'Alice',
    groupId: 'grp-1',
    accountId: 'acc-alice',
    transferAccountId: null,
    categoryId: 'cat-util',
    categoryName: 'Utilities',
    title: 'Electricity',
    notes: null,
    transactionType: 'expense',
    classification: 'standard',
    amountMinor: 20000,
    currency: 'GHS',
    reportingCurrency: 'GHS',
    exchangeRate: '1',
    convertedAmountMinor: 20000,
    exchangeRateAt: '2026-12-10T10:00:00Z',
    occurredAt: '2026-12-10T10:00:00Z',
    version: 1,
    createdAt: '2026-12-10T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
    ...overrides,
  };
}

describe('Phase 8 Group Role Permissions', () => {
  it('enforces owner, admin, and member capabilities', () => {
    expect(canInviteToGroup('owner')).toBe(true);
    expect(canInviteToGroup('admin')).toBe(true);
    expect(canInviteToGroup('member')).toBe(false);

    expect(canAssignRole('owner', 'admin')).toBe(true);
    expect(canAssignRole('admin', 'admin')).toBe(false);
    expect(canAssignRole('admin', 'member')).toBe(true);

    expect(canManageGroupSettings('owner')).toBe(true);
    expect(canManageGroupSettings('admin')).toBe(false);

    expect(canRemoveGroupMember('owner', 'alice', 'bob', 'member')).toBe(true);
    expect(canRemoveGroupMember('owner', 'alice', 'alice', 'owner')).toBe(false);
    expect(canRemoveGroupMember('member', 'bob', 'bob', 'member')).toBe(true); // Leave
    expect(canRemoveGroupMember('member', 'bob', 'charlie', 'member')).toBe(false);

    expect(canEditOrDeleteGroupTransaction('member', 'bob', 'bob')).toBe(true);
    expect(canEditOrDeleteGroupTransaction('member', 'bob', 'alice')).toBe(false);
    expect(canEditOrDeleteGroupTransaction('admin', 'carol', 'alice')).toBe(true);
  });
});

describe('Phase 8 Group Spending Reports', () => {
  it('aggregates shared member contributions and category breakdowns accurately', () => {
    const txs: SharedGroupTransaction[] = [
      makeSharedTx({
        id: '1',
        userId: 'alice',
        creatorName: 'Alice',
        categoryName: 'Utilities',
        amountMinor: 30000,
      }),
      makeSharedTx({
        id: '2',
        userId: 'bob',
        creatorName: 'Bob',
        categoryName: 'Food',
        amountMinor: 50000,
      }),
      makeSharedTx({
        id: '3',
        userId: 'bob',
        creatorName: 'Bob',
        transactionType: 'income',
        classification: 'refund',
        categoryName: 'Food',
        amountMinor: 10000,
      }),
      makeSharedTx({
        id: '4',
        userId: 'alice',
        creatorName: 'Alice',
        transactionType: 'transfer',
        amountMinor: 90000,
      }),
    ];

    const report = computeGroupSpendingReport(txs, 'GHS');
    expect(report.totalExpensesMinor).toBe(70000); // 300 + (500 - 100)
    expect(report.memberBreakdown).toEqual([
      { userId: 'bob', memberName: 'Bob', expensesMinor: 40000, incomeMinor: 0 },
      { userId: 'alice', memberName: 'Alice', expensesMinor: 30000, incomeMinor: 0 },
    ]);
    expect(report.categoryBreakdown).toEqual([
      { categoryName: 'Food', amountMinor: 40000, percentage: 57 },
      { categoryName: 'Utilities', amountMinor: 30000, percentage: 43 },
    ]);
  });
});

describe('Phase 8 Invitation RPC Validation', () => {
  it('creates expiring invitations and forwards PostgreSQL validation errors on invalid/expired tokens', async () => {
    const mockClient = {
      rpc: jest.fn(async (fnName: string, args: Record<string, unknown>) => {
        if (fnName === 'create_group_invitation') {
          return {
            data: [
              {
                invitation_id: 'inv-1',
                raw_token: 'secure-hex-token',
                expires_at: '2026-12-17T10:00:00Z',
              },
            ],
            error: null,
          };
        }
        if (fnName === 'accept_group_invitation') {
          if (args.p_raw_token === 'expired-token') {
            return { data: null, error: { message: 'Invitation has expired' } };
          }
          return { data: 'grp-1', error: null };
        }
        return { data: null, error: null };
      }),
    } as unknown as SupabaseClient;

    const created = await createGroupInvitation(
      mockClient,
      'grp-1',
      'Bob@Example.com',
      'member',
      72,
    );
    expect(created.rawToken).toBe('secure-hex-token');

    await expect(acceptGroupInvitation(mockClient, 'expired-token')).rejects.toEqual({
      message: 'Invitation has expired',
    });
    await expect(acceptGroupInvitation(mockClient, 'secure-hex-token')).resolves.toBe(
      'grp-1',
    );
  });
});
