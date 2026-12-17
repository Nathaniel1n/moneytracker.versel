import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppText, Badge, Button, Card } from '@/components/ui';
import { useFinance } from '@/features/finance/FinanceContext';
import { Radii, Spacing, useAppTheme } from '@/theme';

export interface SyncStatusBannerProps {
  showConflictDetails?: boolean;
}

/**
 * Displays live offline/online status, pending/failed queue counts, manual sync/retry,
 * and deliberate conflict resolution controls.
 */
export function SyncStatusBanner({ showConflictDetails = false }: SyncStatusBannerProps) {
  const { colors } = useAppTheme();
  const {
    syncState,
    conflicts,
    syncNow,
    resolveConflictKeepCloud,
    resolveConflictForceLocal,
  } = useFinance();

  const statusMeta = (() => {
    if (syncState.isSyncing) {
      return {
        label: 'Synchronizing...',
        icon: 'sync-outline' as const,
        bg: colors.primarySoft,
        fg: colors.primary,
        tone: 'primary' as const,
      };
    }
    if (syncState.conflictCount > 0 || syncState.failedCount > 0) {
      return {
        label:
          syncState.conflictCount > 0
            ? `${syncState.conflictCount} sync conflict(s) · ${syncState.failedCount} failed`
            : `${syncState.failedCount} item(s) failed to sync`,
        icon: 'alert-circle-outline' as const,
        bg: colors.dangerSoft,
        fg: colors.danger,
        tone: 'expense' as const,
      };
    }
    if (!syncState.isOnline) {
      return {
        label:
          syncState.pendingCount > 0
            ? `Offline · ${syncState.pendingCount} pending change(s)`
            : 'Offline Mode · Local SQLite active',
        icon: 'cloud-offline-outline' as const,
        bg: colors.warningSoft,
        fg: colors.warning,
        tone: 'warning' as const,
      };
    }
    if (syncState.pendingCount > 0) {
      return {
        label: `${syncState.pendingCount} change(s) pending sync`,
        icon: 'cloud-upload-outline' as const,
        bg: colors.warningSoft,
        fg: colors.warning,
        tone: 'warning' as const,
      };
    }
    return {
      label: syncState.lastSyncedAt ? 'Cloud & SQLite synced' : 'Local SQLite ready',
      icon: 'cloud-done-outline' as const,
      bg: colors.incomeSoft,
      fg: colors.income,
      tone: 'income' as const,
    };
  })();

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.pillBar,
          { backgroundColor: statusMeta.bg, borderColor: colors.border },
        ]}>
        <View style={styles.leftRow}>
          {syncState.isSyncing ? (
            <ActivityIndicator size="small" color={statusMeta.fg} />
          ) : (
            <Ionicons name={statusMeta.icon} size={17} color={statusMeta.fg} />
          )}
          <AppText variant="caption" style={{ color: statusMeta.fg, fontWeight: '600', flex: 1 }}>
            {statusMeta.label}
          </AppText>
        </View>

        {syncState.isOnline && !syncState.isSyncing ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Synchronize now"
            onPress={() => {
              void syncNow();
            }}
            style={styles.syncButton}>
            <AppText variant="label" style={{ color: statusMeta.fg }}>
              {syncState.failedCount > 0 ? 'Retry' : 'Sync'}
            </AppText>
          </Pressable>
        ) : null}
      </View>

      {showConflictDetails && syncState.lastError ? (
        <AppText variant="caption" color="danger">
          Last sync notice: {syncState.lastError}
        </AppText>
      ) : null}

      {showConflictDetails && conflicts.length > 0 ? (
        <View style={styles.conflictsStack}>
          {conflicts.map((conflict) => (
            <Card key={conflict.id} padding="md" style={{ borderColor: colors.danger }}>
              <View style={styles.conflictHeader}>
                <Badge label={`${conflict.entityType} conflict`} tone="expense" />
                <AppText variant="caption" color="textMuted">
                  {conflict.detectedAt.slice(0, 10)}
                </AppText>
              </View>
              <AppText variant="body" style={styles.conflictReason}>
                {conflict.reason}
              </AppText>
              <View style={styles.conflictActions}>
                <Button
                  label="Keep Cloud"
                  variant="outline"
                  onPress={() => {
                    void resolveConflictKeepCloud(conflict.id);
                  }}
                  style={styles.conflictBtn}
                />
                <Button
                  label="Overwrite with Mine"
                  variant="primary"
                  onPress={() => {
                    void resolveConflictForceLocal(conflict.id);
                  }}
                  style={styles.conflictBtn}
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.sm,
  },
  pillBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  syncButton: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs + 2,
  },
  conflictsStack: {
    gap: Spacing.sm,
  },
  conflictHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  conflictReason: {
    marginBottom: Spacing.sm,
  },
  conflictActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  conflictBtn: {
    flex: 1,
  },
});
