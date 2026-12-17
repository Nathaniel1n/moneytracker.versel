import type { TransactionClassification, TransactionType } from '@/types/finance';

export type GroupRole = 'owner' | 'admin' | 'member';

export interface FinancialGroup {
  id: string;
  name: string;
  ownerId: string;
  currency: string;
  myRole: GroupRole;
  createdAt: string;
  updatedAt: string;
}

export interface GroupMemberProfile {
  memberId: string;
  groupId: string;
  userId: string;
  role: GroupRole;
  fullName: string;
  avatarUrl: string | null;
  joinedAt: string;
}

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface GroupInvitation {
  id: string;
  groupId: string;
  invitedBy: string;
  inviteeEmail: string;
  role: 'admin' | 'member';
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
}

export interface CreatedInvitationResult {
  invitationId: string;
  rawToken: string;
  expiresAt: string;
}

export interface SharedGroupTransaction {
  id: string;
  userId: string;
  creatorName: string;
  groupId: string;
  accountId: string;
  transferAccountId: string | null;
  categoryId: string | null;
  categoryName: string;
  title: string;
  notes: string | null;
  transactionType: TransactionType;
  classification: TransactionClassification;
  amountMinor: number;
  currency: string;
  reportingCurrency: string;
  exchangeRate: string;
  convertedAmountMinor: number;
  exchangeRateAt: string;
  occurredAt: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}
