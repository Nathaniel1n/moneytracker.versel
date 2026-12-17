import { Decimal } from 'decimal.js';

import { sumMinorUnitsExact } from '@/finance/currency';
import { extractLocalDateKey, type DateRangeBounds } from '@/finance/periods';
import type { GroupRole, SharedGroupTransaction } from '@/types/groups';

export interface GroupMemberContribution {
  userId: string;
  memberName: string;
  expensesMinor: number;
  incomeMinor: number;
}

export interface GroupCategoryBreakdownItem {
  categoryName: string;
  amountMinor: number;
  percentage: number;
}

export interface GroupSpendingReport {
  groupCurrency: string;
  totalExpensesMinor: number;
  totalIncomeMinor: number;
  netCashFlowMinor: number;
  transactionCount: number;
  unconvertedCurrencies: string[];
  memberBreakdown: GroupMemberContribution[];
  categoryBreakdown: GroupCategoryBreakdownItem[];
}

export function canInviteToGroup(role: GroupRole): boolean {
  return role === 'owner' || role === 'admin';
}

export function canAssignRole(actorRole: GroupRole, targetRole: GroupRole): boolean {
  if (actorRole === 'owner') return targetRole === 'admin' || targetRole === 'member';
  if (actorRole === 'admin') return targetRole === 'member';
  return false;
}

export function canRemoveGroupMember(
  actorRole: GroupRole,
  actorUserId: string,
  targetUserId: string,
  targetRole: GroupRole,
): boolean {
  if (targetRole === 'owner') return false;
  if (actorUserId === targetUserId) return true; // Non-owner may leave
  return actorRole === 'owner';
}

export function canManageGroupSettings(role: GroupRole): boolean {
  return role === 'owner';
}

export function canEditOrDeleteGroupTransaction(
  actorRole: GroupRole,
  actorUserId: string,
  txOwnerId: string,
): boolean {
  return actorRole === 'owner' || actorRole === 'admin' || actorUserId === txOwnerId;
}

function resolveGroupAmount(
  tx: SharedGroupTransaction,
  groupCurrency: string,
): number | null {
  if (tx.currency === groupCurrency) {
    return tx.amountMinor;
  }
  if (tx.reportingCurrency === groupCurrency && tx.convertedAmountMinor > 0) {
    return tx.convertedAmountMinor;
  }
  return null;
}

/**
 * Aggregates shared group transactions into member contributions, category totals,
 * and net group spending while excluding internal transfers and borrowed money.
 */
export function computeGroupSpendingReport(
  transactions: readonly SharedGroupTransaction[],
  groupCurrency: string,
  range?: DateRangeBounds,
): GroupSpendingReport {
  const incomeParts: number[] = [];
  const expenseParts: number[] = [];
  const refundParts: number[] = [];
  const unconverted = new Set<string>();
  const categoryMap = new Map<string, number>();
  const memberMap = new Map<string, { name: string; exp: number[]; inc: number[] }>();
  let txCount = 0;

  for (const tx of transactions) {
    if (range) {
      const dateKey = extractLocalDateKey(tx.occurredAt);
      if (dateKey < range.startDate || dateKey > range.endDate) continue;
    }

    if (tx.transactionType === 'transfer') continue;

    const amount = resolveGroupAmount(tx, groupCurrency);
    if (amount === null) {
      unconverted.add(tx.currency);
      continue;
    }

    txCount += 1;
    const memberBucket = memberMap.get(tx.userId) ?? {
      name: tx.creatorName,
      exp: [],
      inc: [],
    };

    if (tx.transactionType === 'income') {
      if (tx.classification === 'refund') {
        refundParts.push(amount);
        categoryMap.set(
          tx.categoryName,
          (categoryMap.get(tx.categoryName) ?? 0) - amount,
        );
        memberBucket.exp.push(-amount);
      } else if (tx.classification !== 'borrowed') {
        incomeParts.push(amount);
        memberBucket.inc.push(amount);
      }
    } else if (
      tx.transactionType === 'expense' &&
      tx.classification !== 'savings_transfer'
    ) {
      expenseParts.push(amount);
      categoryMap.set(tx.categoryName, (categoryMap.get(tx.categoryName) ?? 0) + amount);
      memberBucket.exp.push(amount);
    }

    memberMap.set(tx.userId, memberBucket);
  }

  const totalIncomeMinor = sumMinorUnitsExact(incomeParts);
  const grossExpenses = sumMinorUnitsExact(expenseParts);
  const totalRefunds = sumMinorUnitsExact(refundParts);
  const totalExpensesMinor = Math.max(0, grossExpenses - totalRefunds);

  const categoryBreakdown: GroupCategoryBreakdownItem[] = [];
  for (const [categoryName, rawAmount] of categoryMap.entries()) {
    if (rawAmount <= 0) continue;
    const percentage =
      totalExpensesMinor > 0
        ? new Decimal(rawAmount)
            .div(totalExpensesMinor)
            .mul(100)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
            .toNumber()
        : 0;
    categoryBreakdown.push({ categoryName, amountMinor: rawAmount, percentage });
  }
  categoryBreakdown.sort((a, b) => b.amountMinor - a.amountMinor);

  const memberBreakdown: GroupMemberContribution[] = Array.from(memberMap.entries())
    .map(([userId, data]) => ({
      userId,
      memberName: data.name,
      expensesMinor: Math.max(0, sumMinorUnitsExact(data.exp)),
      incomeMinor: sumMinorUnitsExact(data.inc),
    }))
    .sort((a, b) => b.expensesMinor - a.expensesMinor);

  return {
    groupCurrency,
    totalExpensesMinor,
    totalIncomeMinor,
    netCashFlowMinor: totalIncomeMinor - totalExpensesMinor,
    transactionCount: txCount,
    unconvertedCurrencies: Array.from(unconverted).sort(),
    memberBreakdown,
    categoryBreakdown,
  };
}
