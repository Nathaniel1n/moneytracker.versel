import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  AppTextInput,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  ScreenContainer,
} from '@/components/ui';
import { DEFAULT_CURRENCY_CODE, SUPPORTED_CURRENCIES } from '@/constants/app';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import { acceptGroupInvitation, createGroup } from '@/services/finance/groupService';
import { getSupabaseClient } from '@/services/supabase/client';
import { mapSupabaseError } from '@/services/supabase/errors';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import { validateRequiredText } from '@/utils/validation';

/**
 * Shared Financial Groups hub: list groups, create new groups, or accept an invitation token.
 */
export default function GroupsScreen() {
  const { colors } = useAppTheme();
  const { user, profile } = useAuth();
  const { groups, syncState, refreshGroups } = useFinance();
  const router = useRouter();
  const client = getSupabaseClient();

  const defaultCurrency = profile?.preferredCurrency ?? DEFAULT_CURRENCY_CODE;

  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupCurrency, setGroupCurrency] = useState(defaultCurrency);
  const [nameError, setNameError] = useState<string | undefined>();
  const [inviteToken, setInviteToken] = useState('');
  const [tokenError, setTokenError] = useState<string | undefined>();
  const [actionError, setActionError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  async function handleCreateGroup() {
    setActionError(undefined);
    const check = validateRequiredText(groupName, 'Group name', 80);
    setNameError(check.error);
    if (!check.valid) return;

    if (!client || !user || !syncState.isOnline) {
      setActionError('An online connection to Supabase is required to create a shared group.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createGroup(client, user.id, groupName, groupCurrency);
      await refreshGroups();
      setShowCreate(false);
      setGroupName('');
      router.push({ pathname: '/group/[id]', params: { id: created.id } });
    } catch (err) {
      setActionError(mapSupabaseError(err, 'Unable to create group.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinGroup() {
    setActionError(undefined);
    const check = validateRequiredText(inviteToken, 'Invitation token', 128);
    setTokenError(check.error);
    if (!check.valid) return;

    if (!client || !user || !syncState.isOnline) {
      setActionError('An online connection is required to validate and accept an invitation.');
      return;
    }

    setSubmitting(true);
    try {
      const joinedGroupId = await acceptGroupInvitation(client, inviteToken);
      await refreshGroups();
      setShowJoin(false);
      setInviteToken('');
      router.push({ pathname: '/group/[id]', params: { id: joinedGroupId } });
    } catch (err) {
      setActionError(mapSupabaseError(err, 'Unable to accept invitation.'));
    } finally {
      setSubmitting(false);
    }
  }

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
          <AppText variant="title">Shared Groups</AppText>
          <AppText variant="caption" color="textSecondary">
            Couples, households, families & roommates
          </AppText>
        </View>
      </View>

      {!syncState.isOnline ? (
        <ErrorBanner
          title="Offline mode"
          message="Group creation, invitations, and live shared ledgers require an active internet connection."
        />
      ) : null}

      {actionError ? <ErrorBanner title="Group action failed" message={actionError} /> : null}

      <View style={styles.topActions}>
        <Button
          label={showCreate ? 'Close' : 'Create Group'}
          icon={showCreate ? 'close-outline' : 'add-outline'}
          onPress={() => {
            setShowCreate((prev) => !prev);
            setShowJoin(false);
          }}
          style={styles.topBtn}
        />
        <Button
          label={showJoin ? 'Close' : 'Join with Token'}
          variant="outline"
          icon={showJoin ? 'close-outline' : 'ticket-outline'}
          onPress={() => {
            setShowJoin((prev) => !prev);
            setShowCreate(false);
          }}
          style={styles.topBtn}
        />
      </View>

      {showCreate ? (
        <Card padding="lg">
          <View style={styles.formStack}>
            <AppText variant="heading">New Shared Group</AppText>
            <AppTextInput
              label="Group Name"
              value={groupName}
              onChangeText={(value) => {
                setGroupName(value);
                if (nameError) setNameError(undefined);
              }}
              error={nameError}
              placeholder="e.g. Household Expenses"
              editable={!submitting}
            />

            <View style={styles.fieldGroup}>
              <AppText variant="label" color="textSecondary">
                GROUP CURRENCY
              </AppText>
              <View style={styles.pillWrap}>
                {SUPPORTED_CURRENCIES.map((cur) => {
                  const selected = groupCurrency === cur.code;
                  return (
                    <Pressable
                      key={cur.code}
                      onPress={() => setGroupCurrency(cur.code)}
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
            </View>

            <Button
              label="Create Shared Group"
              onPress={() => {
                void handleCreateGroup();
              }}
              loading={submitting}
              fullWidth
            />
          </View>
        </Card>
      ) : null}

      {showJoin ? (
        <Card padding="lg">
          <View style={styles.formStack}>
            <AppText variant="heading">Accept Group Invitation</AppText>
            <AppText variant="caption" color="textSecondary">
              Enter the invitation token shared with your account email. Tokens are validated and
              checked for expiration in PostgreSQL.
            </AppText>
            <AppTextInput
              label="Invitation Token"
              value={inviteToken}
              onChangeText={(value) => {
                setInviteToken(value);
                if (tokenError) setTokenError(undefined);
              }}
              error={tokenError}
              placeholder="Paste invitation token"
              autoCapitalize="none"
              editable={!submitting}
            />
            <Button
              label="Join Group"
              onPress={() => {
                void handleJoinGroup();
              }}
              loading={submitting}
              fullWidth
            />
          </View>
        </Card>
      ) : null}

      {groups.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="No shared groups yet"
          description="Create an optional group for your household, partner, or roommates. Your private transactions always remain strictly private unless you explicitly assign them to a group."
          actionLabel="Create First Group"
          actionIcon="add-outline"
          onAction={() => setShowCreate(true)}
        />
      ) : (
        <View style={styles.listStack}>
          {groups.map((grp) => (
            <Pressable
              key={grp.id}
              onPress={() => router.push({ pathname: '/group/[id]', params: { id: grp.id } })}
              style={({ pressed }) => [pressed && { opacity: 0.85 }]}>
              <Card padding="base">
                <View style={styles.groupRow}>
                  <View style={[styles.groupIcon, { backgroundColor: colors.primarySoft }]}>
                    <Ionicons name="people-outline" size={20} color={colors.primary} />
                  </View>
                  <View style={styles.groupInfo}>
                    <AppText variant="subheading">{grp.name}</AppText>
                    <AppText variant="caption" color="textSecondary">
                      Group Currency: {grp.currency}
                    </AppText>
                  </View>
                  <Badge
                    label={grp.myRole.toUpperCase()}
                    tone={grp.myRole === 'owner' ? 'primary' : 'neutral'}
                  />
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </View>
              </Card>
            </Pressable>
          ))}
        </View>
      )}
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
  topActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  topBtn: {
    flex: 1,
  },
  formStack: {
    gap: Spacing.md,
  },
  fieldGroup: {
    gap: Spacing.xs,
  },
  pillWrap: {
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
  listStack: {
    gap: Spacing.sm,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  groupIcon: {
    width: 42,
    height: 42,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupInfo: {
    flex: 1,
    gap: 2,
  },
});
