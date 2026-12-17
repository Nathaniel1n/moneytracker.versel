export type SyncStatus = 'pending' | 'synced' | 'failed';

export type SyncEntityType =
  | 'account'
  | 'category'
  | 'transaction'
  | 'budget'
  | 'savings_goal'
  | 'savings_contribution'
  | 'recurring_rule';

export type SyncOperation = 'upsert' | 'delete';

export interface SyncQueueItem {
  id: string;
  userId: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  payloadJson: string;
  baseVersion: number;
  status: SyncStatus;
  attemptCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SyncConflict {
  id: string;
  userId: string;
  entityType: SyncEntityType;
  entityId: string;
  localPayloadJson: string;
  remotePayloadJson: string;
  reason: string;
  detectedAt: string;
}

export interface SyncStateSummary {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  conflictCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}
