import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';

import {
  AppText,
  AppTextInput,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingState,
  ScreenContainer,
} from '@/components/ui';
import { SUPPORTED_CURRENCIES } from '@/constants/app';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import {
  canAssignRole,
  canEditOrDeleteGroupTransaction,
  canInviteToGroup,
  canManageGroupSettings,
  canRemoveGroupMember,
  computeGroupSpendingReport,
} from '@/finance/groups';
import { extractLocalDateKey, getPeriodDateRange } from '@/finance/periods';
import {
  createGroupInvitation,
  deleteGroup,
  listGroupInvitations,
  listGroupMembers,
  listGroupTransactions,
  removeGroupMember,
  revokeGroupInvitation,
  updateGroupMemberRole,
  updateGroupSettings,
} from '@/services/finance/groupService';
import { getSupabaseClient } from '@/services/supabase/client';
import { mapSupabaseError } from '@/services/supabase/errors';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import type { ReportingPeriodKey } from '@/types/finance';
import type {
  CreatedInvitationResult,
  GroupInvitation,
  GroupMemberProfile,
  SharedGroupTransaction,
} from '@/types/groups';
import { validateEmail } from '@/utils/authValidation';
import { formatMinorUnits } from '@/utils/format';
import { validateRequiredText } from '@/utils/validation';

type GroupTab = 'transactions' | 'reports' | 'members' | 'settings';

/**
 * Shared Group Detail screen enforcing role-based UI controls alongside PostgreSQL RLS.
 */
export default function GroupDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const { groups, refreshGroups } = useFinance();
  const router = useRouter();
  const client = getSupabaseClient();

  const group = groups.find((g) => g.id === id);

  const [activeTab, setActiveTab] = useState<GroupTab>('transactions');
  const [members, setMembers] = useState<GroupMemberProfile[]>([]);
  const [invitations, setInvitations] = useState<GroupInvitation[]>([]);
  const [sharedTransactions, setSharedTransactions] = useState<SharedGroupTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Report period
  const [reportPeriod, setReportPeriod] = useState<ReportingPeriodKey>('month');

  // Invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'member'>('member');
  const [inviteError, setInviteError] = useState<string | undefined>();
  const [sendingInvite, setSendingInvite] = useState(false);
  const [latestCreatedInvite, setLatestCreatedInvite] =
    useState<CreatedInvitationResult | null>(null);

  // Settings form
  const [editName, setEditName] = useState(group?.name ?? '');
  const [editCurrency, setEditCurrency] = useState(group?.currency ?? 'GHS');
  const [savingSettings, setSavingSettings] = useState(false);

  // Confirmations
  const [removingMember, setRemovingMember] = useState<GroupMemberProfile | null>(null);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);
  const [mutating, setMutating] = useState(false);

  const loadGroupDetails = useCallback(async () => {
    if (!client || !id) return;
    setError(null);
    try {
      const [loadedMembers, loadedTxs] = await Promise.all([
        listGroupMembers(client, id),
        listGroupTransactions(client, id),
      ]);
      setMembers(loadedMembers);
      setSharedTransactions(loadedTxs);

      if (group && canInviteToGroup(group.myRole)) {
        const loadedInvites = await listGroupInvitations(client, id);
        setInvitations(loadedInvites);
      } else {
        setInvitations([]);
      }
    } catch (err) {
      setError(mapSupabaseError(err, 'Unable to load group details.'));
    } finally {
      setLoading(false);
    }
  }, [client, id, group]);

  useEffect(() => {
    if (!client || !id) return;
    let isMounted = true;

    async function fetchInitial() {
      if (!client || !id) return;
      try {
        const [loadedMembers, loadedTxs] = await Promise.all([
          listGroupMembers(client, id),
          listGroupTransactions(client, id),
        ]);
        if (!isMounted) return;
        setMembers(loadedMembers);
        setSharedTransactions(loadedTxs);
        setError(null);

        if (group && canInviteToGroup(group.myRole)) {
          const loadedInvites = await listGroupInvitations(client, id);
          if (isMounted) setInvitations(loadedInvites);
        } else if (isMounted) {
          setInvitations([]);
        }
      } catch (err) {
        if (isMounted) {
          setError(mapSupabaseError(err, 'Unable to load group details.'));
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    void fetchInitial();

    return () => {
      isMounted = false;
    };
  }, [client, id, group]);

  const reportRange = useMemo(
    () => getPeriodDateRange(reportPeriod, new Date()),
    [reportPeriod],
  );

  const groupReport = useMemo(
    () =>
      computeGroupSpendingReport(
        sharedTransactions,
        group?.currency ?? 'GHS',
        reportRange,
      ),
    [sharedTransactions, group?.currency, reportRange],
  );

  if (!group) {
    return (
      <ScreenContainer bottomPadding={Spacing.xxl}>
        <EmptyState
          icon="people-outline"
          title="Group not accessible"
          description="You do not belong to this group, or it has been deleted."
          actionLabel="Back to Groups"
          onAction={() => router.replace('/groups')}
        />
      </ScreenContainer>
    );
  }

  const myRole = group.myRole;
  const myUserId = user?.id ?? '';

  async function handleSendInvitation() {
    if (!client || !group) return;
    setInviteError(undefined);
    const emailCheck = validateEmail(inviteEmail);
    if (!emailCheck.valid) {
      setInviteError(emailCheck.error);
      return;
    }
    setSendingInvite(true);
    try {
      const created = await createGroupInvitation(
        client,
        group.id,
        inviteEmail,
        inviteRole,
        72,
      );
      setLatestCreatedInvite(created);
      setInviteEmail('');
      await loadGroupDetails();
    } catch (err) {
      setInviteError(mapSupabaseError(err, 'Unable to create invitation.'));
    } finally {
      setSendingInvite(false);
    }
  }

  async function handleConfirmRemoveMember() {
    if (!client || !removingMember || !group) return;
    setMutating(true);
    try {
      await removeGroupMember(client, removingMember.memberId);
      const isSelfLeaving = removingMember.userId === myUserId;
      setRemovingMember(null);
      await refreshGroups();
      if (isSelfLeaving) {
        router.replace('/groups');
      } else {
        await loadGroupDetails();
      }
    } catch (err) {
      setError(mapSupabaseError(err, 'Unable to remove member.'));
      setRemovingMember(null);
    } finally {
      setMutating(false);
    }
  }

  async function handleSaveSettings() {
    if (!client || !group) return;
    const nameCheck = validateRequiredText(editName, 'Group name', 80);
    if (!nameCheck.valid) {
      setError(nameCheck.error ?? 'Invalid group name.');
      return;
    }
    setSavingSettings(true);
    try {
      await updateGroupSettings(client, group.id, editName, editCurrency);
      await refreshGroups();
    } catch (err) {
      setError(mapSupabaseError(err, 'Unable to update group settings.'));
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleConfirmDeleteGroup() {
    if (!client || !group) return;
    setMutating(true);
    try {
      await deleteGroup(client, group.id);
      await refreshGroups();
      setConfirmDeleteGroup(false);
      router.replace('/groups');
    } catch (err) {
      setError(mapSupabaseError(err, 'Unable to delete group.'));
      setConfirmDeleteGroup(false);
    } finally {
      setMutating(false);
    }
  }

  const tabs: readonly { key: GroupTab; label: string }[] = canManageGroupSettings(myRole)
    ? [
        { key: 'transactions', label: 'Ledger' },
        { key: 'reports', label: 'Reports' },
        { key: 'members', label: 'Members' },
        { key: 'settings', label: 'Settings' },
      ]
    : [
        { key: 'transactions', label: 'Ledger' },
        { key: 'reports', label: 'Reports' },
        { key: 'members', label: 'Members' },
      ];

  return (
    <ScreenContainer bottomPadding={Spacing.xxl}>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <AppText variant="title" numberOfLines={1}>
            {group.name}
          </AppText>
          <AppText variant="caption" color="textSecondary">
            {group.currency} · Role: {myRole.toUpperCase()}
          </AppText>
        </View>
        <Button
          label="Add"
          icon="add-outline"
          onPress={() =>
            router.push({ pathname: '/add-transaction', params: { groupId: group.id } })
          }
        />
      </View>

      {error ? (
        <ErrorBanner
          title="Group error"
          message={error}
          onRetry={() => {
            void loadGroupDetails();
          }}
        />
      ) : null}

      <View
        style={[
          styles.segmented,
          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
        ]}>
        {tabs.map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              style={[
                styles.segment,
                selected && { backgroundColor: colors.surface, borderColor: colors.borderStrong },
              ]}>
              <AppText
                variant="caption"
                style={{
                  color: selected ? colors.text : colors.textSecondary,
                  fontWeight: selected ? '700' : '500',
                }}>
                {tab.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <LoadingState message="Loading shared group data..." />
      ) : activeTab === 'transactions' ? (
        sharedTransactions.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            title="No shared transactions yet"
            description="Only transactions explicitly assigned to this group appear here. Members' private transactions stay completely hidden."
            actionLabel="Add Shared Transaction"
            actionIcon="add-outline"
            onAction={() =>
              router.push({ pathname: '/add-transaction', params: { groupId: group.id } })
            }
          />
        ) : (
          <View style={styles.stack}>
            {sharedTransactions.map((tx) => {
              const isIncome = tx.transactionType === 'income';
              const isOwn = tx.userId === myUserId;
              const canEdit = canEditOrDeleteGroupTransaction(myRole, myUserId, tx.userId);
              return (
                <Pressable
                  key={tx.id}
                  disabled={!canEdit}
                  onPress={() => {
                    if (isOwn) {
                      router.push(`/transaction/${tx.id}`);
                    }
                  }}>
                  <Card padding="md">
                    <View style={styles.txRow}>
                      <View style={styles.txLeft}>
                        <AppText variant="bodyMedium">{tx.title}</AppText>
                        <AppText variant="caption" color="textSecondary">
                          {tx.creatorName} · {tx.categoryName} · {extractLocalDateKey(tx.occurredAt)}
                        </AppText>
                      </View>
                      <AppText
                        variant="bodyMedium"
                        tabularNums
                        style={{
                          color: isIncome ? colors.income : colors.expense,
                          fontWeight: '700',
                        }}>
                        {isIncome ? '+' : '-'}
                        {formatMinorUnits(tx.amountMinor, tx.currency)}
                      </AppText>
                    </View>
                  </Card>
                </Pressable>
              );
            })}
          </View>
        )
      ) : activeTab === 'reports' ? (
        <View style={styles.stack}>
          <View style={styles.pillRow}>
            {(
              [
                { key: 'week', label: 'This Week' },
                { key: 'month', label: 'This Month' },
                { key: 'year', label: 'This Year' },
              ] as const
            ).map((opt) => {
              const selected = reportPeriod === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setReportPeriod(opt.key)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: selected ? colors.primary : colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}>
                  <AppText
                    variant="caption"
                    style={{
                      color: selected ? colors.onPrimary : colors.textSecondary,
                      fontWeight: selected ? '700' : '500',
                    }}>
                    {opt.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <Card padding="lg">
            <AppText variant="caption" color="textSecondary">
              Group Spending · {reportRange.label}
            </AppText>
            <AppText variant="display" tabularNums style={{ color: colors.expense }}>
              {formatMinorUnits(groupReport.totalExpensesMinor, groupReport.groupCurrency)}
            </AppText>
            <AppText variant="caption" color="textSecondary" style={styles.subMargin}>
              Shared Income:{' '}
              {formatMinorUnits(groupReport.totalIncomeMinor, groupReport.groupCurrency)} ·{' '}
              {groupReport.transactionCount} transaction(s)
            </AppText>
            {groupReport.unconvertedCurrencies.length > 0 ? (
              <AppText variant="caption" color="warning" style={styles.subMargin}>
                Excludes unconverted {groupReport.unconvertedCurrencies.join(', ')} entries.
              </AppText>
            ) : null}
          </Card>

          <Card padding="base">
            <AppText variant="heading" style={styles.cardHeading}>
              Spending by Member
            </AppText>
            {groupReport.memberBreakdown.length === 0 ? (
              <AppText variant="caption" color="textSecondary">
                No shared spending recorded in this period.
              </AppText>
            ) : (
              <View style={styles.stack}>
                {groupReport.memberBreakdown.map((m) => (
                  <View key={m.userId} style={styles.perfRow}>
                    <AppText variant="bodyMedium" style={styles.perfName}>
                      {m.memberName}
                    </AppText>
                    <AppText variant="bodyMedium" tabularNums style={{ fontWeight: '700' }}>
                      {formatMinorUnits(m.expensesMinor, groupReport.groupCurrency)}
                    </AppText>
                  </View>
                ))}
              </View>
            )}
          </Card>

          <Card padding="base">
            <AppText variant="heading" style={styles.cardHeading}>
              Spending by Category
            </AppText>
            {groupReport.categoryBreakdown.length === 0 ? (
              <AppText variant="caption" color="textSecondary">
                No shared expenses recorded in this period.
              </AppText>
            ) : (
              <View style={styles.stack}>
                {groupReport.categoryBreakdown.map((c) => (
                  <View key={c.categoryName} style={styles.perfRow}>
                    <AppText variant="bodyMedium" style={styles.perfName}>
                      {c.categoryName}
                    </AppText>
                    <AppText variant="caption" tabularNums color="textSecondary">
                      {formatMinorUnits(c.amountMinor, groupReport.groupCurrency)} ({c.percentage}%)
                    </AppText>
                  </View>
                ))}
              </View>
            )}
          </Card>
        </View>
      ) : activeTab === 'members' ? (
        <View style={styles.stack}>
          {canInviteToGroup(myRole) ? (
            <Card padding="lg">
              <View style={styles.stack}>
                <AppText variant="heading">Invite Member</AppText>
                {inviteError ? <ErrorBanner title="Invite failed" message={inviteError} /> : null}
                {latestCreatedInvite ? (
                  <View
                    style={[
                      styles.tokenBox,
                      { backgroundColor: colors.successSoft, borderColor: colors.success },
                    ]}>
                    <AppText variant="label" style={{ color: colors.success }}>
                      INVITATION TOKEN (EXPIRES {latestCreatedInvite.expiresAt.slice(0, 10)})
                    </AppText>
                    <AppText variant="mono" selectable>
                      {latestCreatedInvite.rawToken}
                    </AppText>
                    <Button
                      label="Share Token"
                      variant="secondary"
                      icon="share-outline"
                      onPress={() => {
                        void Share.share({
                          message: `Join my "${group.name}" group on MoneyTrack using token: ${latestCreatedInvite.rawToken}`,
                        });
                      }}
                    />
                  </View>
                ) : null}

                <AppTextInput
                  label="Invitee Email Address"
                  value={inviteEmail}
                  onChangeText={setInviteEmail}
                  placeholder="member@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                />

                {canAssignRole(myRole, 'admin') ? (
                  <View style={styles.pillRow}>
                    {(['member', 'admin'] as const).map((r) => (
                      <Pressable
                        key={r}
                        onPress={() => setInviteRole(r)}
                        style={[
                          styles.pill,
                          {
                            backgroundColor:
                              inviteRole === r ? colors.primarySoft : colors.surfaceMuted,
                            borderColor: inviteRole === r ? colors.primary : colors.border,
                          },
                        ]}>
                        <AppText
                          variant="caption"
                          style={{
                            color: inviteRole === r ? colors.primary : colors.text,
                            fontWeight: inviteRole === r ? '700' : '500',
                          }}>
                          Role: {r.toUpperCase()}
                        </AppText>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                <Button
                  label="Generate Expiring Invite Token"
                  loading={sendingInvite}
                  onPress={() => {
                    void handleSendInvitation();
                  }}
                  fullWidth
                />
              </View>
            </Card>
          ) : null}

          <Card padding="base">
            <AppText variant="heading" style={styles.cardHeading}>
              Members ({members.length})
            </AppText>
            <View style={styles.stack}>
              {members.map((m) => {
                const canRemove = canRemoveGroupMember(myRole, myUserId, m.userId, m.role);
                const canPromote =
                  myRole === 'owner' && m.userId !== myUserId && m.role !== 'owner';
                return (
                  <View key={m.memberId} style={[styles.memberRow, { borderColor: colors.border }]}>
                    <View style={styles.memberInfo}>
                      <AppText variant="bodyMedium">
                        {m.fullName}
                        {m.userId === myUserId ? ' (You)' : ''}
                      </AppText>
                      <Badge
                        label={m.role.toUpperCase()}
                        tone={m.role === 'owner' ? 'primary' : 'neutral'}
                      />
                    </View>
                    {canPromote ? (
                      <Pressable
                        onPress={() => {
                          if (!client) return;
                          const nextRole = m.role === 'admin' ? 'member' : 'admin';
                          void updateGroupMemberRole(client, m.memberId, nextRole).then(() =>
                            loadGroupDetails(),
                          );
                        }}>
                        <AppText variant="caption" style={{ color: colors.primary }}>
                          {m.role === 'admin' ? 'Make Member' : 'Make Admin'}
                        </AppText>
                      </Pressable>
                    ) : null}
                    {canRemove ? (
                      <Pressable onPress={() => setRemovingMember(m)}>
                        <AppText variant="caption" style={{ color: colors.danger, fontWeight: '600' }}>
                          {m.userId === myUserId ? 'Leave' : 'Remove'}
                        </AppText>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </Card>

          {invitations.length > 0 ? (
            <Card padding="base">
              <AppText variant="heading" style={styles.cardHeading}>
                Invitations
              </AppText>
              <View style={styles.stack}>
                {invitations.map((inv) => (
                  <View key={inv.id} style={styles.perfRow}>
                    <View style={styles.perfName}>
                      <AppText variant="caption">{inv.inviteeEmail}</AppText>
                      <AppText variant="caption" color="textMuted">
                        {inv.role} · {inv.status}
                      </AppText>
                    </View>
                    {inv.status === 'pending' && canInviteToGroup(myRole) ? (
                      <Pressable
                        onPress={() => {
                          if (!client) return;
                          void revokeGroupInvitation(client, inv.id).then(() =>
                            loadGroupDetails(),
                          );
                        }}>
                        <AppText variant="caption" style={{ color: colors.danger }}>
                          Revoke
                        </AppText>
                      </Pressable>
                    ) : null}
                  </View>
                ))}
              </View>
            </Card>
          ) : null}
        </View>
      ) : (
        <View style={styles.stack}>
          <Card padding="lg">
            <View style={styles.stack}>
              <AppText variant="heading">Group Settings</AppText>
              <AppTextInput
                label="Group Name"
                value={editName}
                onChangeText={setEditName}
              />
              <View style={styles.pillRow}>
                {SUPPORTED_CURRENCIES.map((cur) => {
                  const selected = editCurrency === cur.code;
                  return (
                    <Pressable
                      key={cur.code}
                      onPress={() => setEditCurrency(cur.code)}
                      style={[
                        styles.pill,
                        {
                          backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                          borderColor: selected ? colors.primary : colors.border,
                        },
                      ]}>
                      <AppText
                        variant="caption"
                        style={{
                          color: selected ? colors.primary : colors.text,
                          fontWeight: selected ? '700' : '500',
                        }}>
                        {cur.code}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
              <Button
                label="Save Group Settings"
                loading={savingSettings}
                onPress={() => {
                  void handleSaveSettings();
                }}
                fullWidth
              />
            </View>
          </Card>

          <Button
            label="Delete Group"
            variant="danger"
            icon="trash-outline"
            onPress={() => setConfirmDeleteGroup(true)}
            fullWidth
          />
        </View>
      )}

      <ConfirmDialog
        visible={removingMember !== null}
        title={removingMember?.userId === myUserId ? 'Leave group?' : 'Remove member?'}
        message={`Removing "${removingMember?.fullName ?? ''}" immediately revokes their database access to this group's shared transactions and reports.`}
        confirmLabel={removingMember?.userId === myUserId ? 'Leave' : 'Remove'}
        destructive
        loading={mutating}
        onCancel={() => setRemovingMember(null)}
        onConfirm={() => {
          void handleConfirmRemoveMember();
        }}
      />

      <ConfirmDialog
        visible={confirmDeleteGroup}
        title="Delete group?"
        message={`Delete "${group.name}"? Group membership and invitations will be removed.`}
        confirmLabel="Delete Group"
        destructive
        loading={mutating}
        onCancel={() => setConfirmDeleteGroup(false)}
        onConfirm={() => {
          void handleConfirmDeleteGroup();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingTop: Spacing.xs,
  },
  backBtn: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  segmented: {
    flexDirection: 'row',
    padding: Spacing.xs,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  segment: {
    flex: 1,
    minHeight: Layout.minTouchTarget - 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  stack: {
    gap: Spacing.md,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  txLeft: {
    flex: 1,
    gap: 2,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  pill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  subMargin: {
    marginTop: Spacing.xs,
  },
  cardHeading: {
    marginBottom: Spacing.sm,
  },
  perfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  perfName: {
    flex: 1,
  },
  tokenBox: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
  },
  memberInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
});
