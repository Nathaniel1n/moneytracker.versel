import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { ThemeSelectorCard } from '@/components/features/ThemeSelectorCard';
import {
  AppText,
  AppTextInput,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorBanner,
  ScreenContainer,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import { usePreferences } from '@/features/settings/PreferencesContext';
import { generateTransactionsCsv } from '@/finance/csvExport';
import { formatLocalIsoDate } from '@/finance/periods';
import { exportCsvFile } from '@/services/export/csvService';
import {
  getReminderPermissionStatus,
  requestReminderPermission,
  syncRecurringReminders,
  type ReminderPermissionStatus,
} from '@/services/notifications/reminderService';
import { getSupabaseClient } from '@/services/supabase/client';
import { mapSupabaseError } from '@/services/supabase/errors';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import { validatePassword, validatePasswordConfirmation } from '@/utils/authValidation';

/**
 * Complete MoneyTrack Settings screen: notifications, privacy mask, data export,
 * account navigation, sign out, and confirmed account deletion.
 */
export default function SettingsScreen() {
  const { colors } = useAppTheme();
  const { user, updateProfile, updatePassword, signOut } = useAuth();
  const {
    accounts,
    categories,
    transactions,
    recurringRules,
    clearLocalUserData,
  } = useFinance();
  const {
    remindersEnabled,
    hideBalances,
    setRemindersEnabled,
    setHideBalances,
  } = usePreferences();
  const router = useRouter();
  const client = getSupabaseClient();

  const [permStatus, setPermStatus] =
    useState<ReminderPermissionStatus>('undetermined');
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const [showDeleteBox, setShowDeleteBox] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [confirmDeleteModal, setConfirmDeleteModal] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [showPasswordBox, setShowPasswordBox] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | undefined>();
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    void getReminderPermissionStatus().then(setPermStatus);
  }, []);

  async function handleToggleReminders(nextValue: boolean) {
    setError(null);
    if (nextValue) {
      const nextPerm = await requestReminderPermission();
      setPermStatus(nextPerm);
      if (nextPerm === 'denied') {
        setError(
          'Notification permission is denied in OS settings. Enable notifications for MoneyTrack in device settings to receive reminders.',
        );
      }
    }
    await setRemindersEnabled(nextValue);
    await syncRecurringReminders(recurringRules, nextValue);
  }

  async function handleExportAllCsv() {
    setError(null);
    setExportMessage(null);
    setExporting(true);
    try {
      const csv = generateTransactionsCsv(transactions, accounts, categories);
      const result = await exportCsvFile(
        `moneytrack-full-export-${formatLocalIsoDate(new Date())}.csv`,
        csv,
        'Export All MoneyTrack Transactions',
      );
      if (!result.ok) {
        setError(result.error ?? 'Unable to export data.');
        return;
      }
      setExportMessage(result.message ?? 'Data exported successfully.');
    } finally {
      setExporting(false);
    }
  }

  async function handleChangePassword() {
    setError(null);
    setExportMessage(null);

    const passwordResult = validatePassword(newPassword);
    const confirmResult = validatePasswordConfirmation(newPassword, confirmNewPassword);
    setPasswordError(passwordResult.error);
    setConfirmPasswordError(confirmResult.error);

    if (!passwordResult.valid || !confirmResult.valid) {
      return;
    }

    setSavingPassword(true);
    try {
      const result = await updatePassword(newPassword);
      if (!result.ok) {
        setError(result.error ?? 'Unable to update password.');
        return;
      }
      setNewPassword('');
      setConfirmNewPassword('');
      setShowPasswordBox(false);
      setExportMessage('Password updated successfully.');
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleDeleteAccount() {
    if (!client || !user) return;
    setError(null);
    setDeletingAccount(true);
    try {
      const { error: rpcError } = await client.rpc('delete_my_account');
      if (rpcError) throw rpcError;

      await clearLocalUserData();
      await AsyncStorage.removeItem(`moneytrack.cached_profile.${user.id}`);
      await signOut();
      setConfirmDeleteModal(false);
    } catch (err) {
      setError(
        mapSupabaseError(
          err,
          'Unable to delete account. Ensure Migration 6 has been applied on Supabase.',
        ),
      );
      setConfirmDeleteModal(false);
    } finally {
      setDeletingAccount(false);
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
          <AppText variant="title">Settings</AppText>
          <AppText variant="caption" color="textSecondary">
            Notifications, privacy, exports & account security
          </AppText>
        </View>
      </View>

      {error ? <ErrorBanner title="Settings error" message={error} /> : null}

      {exportMessage ? (
        <View
          style={[
            styles.successBox,
            { backgroundColor: colors.successSoft, borderColor: colors.success },
          ]}>
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
          <AppText variant="caption" style={{ color: colors.success }}>
            {exportMessage}
          </AppText>
        </View>
      ) : null}

      <ThemeSelectorCard
        onPreferenceChange={(nextPref) => {
          void updateProfile({ themePreference: nextPref });
        }}
      />

      <Card padding="base">
        <AppText variant="heading" style={styles.sectionTitle}>
          Notifications & Reminders
        </AppText>
        <View style={styles.switchRow}>
          <View style={styles.switchInfo}>
            <AppText variant="bodyMedium">Recurring Payment Reminders</AppText>
            <AppText variant="caption" color="textSecondary">
              Permission status: {permStatus} (test on physical device to verify delivery)
            </AppText>
          </View>
          <Switch
            value={remindersEnabled}
            onValueChange={(v) => {
              void handleToggleReminders(v);
            }}
            trackColor={{ false: colors.surfaceMuted, true: colors.primary }}
          />
        </View>
      </Card>

      <Card padding="base">
        <AppText variant="heading" style={styles.sectionTitle}>
          Privacy & Security
        </AppText>
        <View style={[styles.switchRow, styles.rowBorder, { borderBottomColor: colors.border }]}>
          <View style={styles.switchInfo}>
            <AppText variant="bodyMedium">Hide Dashboard Balances</AppText>
            <AppText variant="caption" color="textSecondary">
              Masks balance figures on the Home screen in public places
            </AppText>
          </View>
          <Switch
            value={hideBalances}
            onValueChange={(v) => {
              void setHideBalances(v);
            }}
            trackColor={{ false: colors.surfaceMuted, true: colors.primary }}
          />
        </View>

        <View style={styles.securityList}>
          <Badge label="SecureStore JWT Sessions" tone="income" icon="lock-closed-outline" />
          <Badge label="PostgreSQL RLS Enforced" tone="primary" icon="shield-checkmark-outline" />
        </View>
      </Card>

      <Card padding="base">
        <AppText variant="heading" style={styles.sectionTitle}>
          Financial Management & Data Export
        </AppText>
        <View style={styles.linksStack}>
          <Button
            label="Manage Accounts"
            variant="outline"
            icon="wallet-outline"
            onPress={() => router.push('/accounts')}
            fullWidth
          />
          <Button
            label="Manage Categories"
            variant="outline"
            icon="pricetags-outline"
            onPress={() => router.push('/categories')}
            fullWidth
          />
          <Button
            label="Recurring Transactions"
            variant="outline"
            icon="repeat-outline"
            onPress={() => router.push('/recurring')}
            fullWidth
          />
          <Button
            label="Shared Financial Groups"
            variant="outline"
            icon="people-outline"
            onPress={() => router.push('/groups')}
            fullWidth
          />
          <Button
            label="Export All Transactions (CSV)"
            variant="secondary"
            icon="download-outline"
            loading={exporting}
            onPress={() => {
              void handleExportAllCsv();
            }}
            fullWidth
          />
        </View>
      </Card>

      <Card padding="base">
        <View style={styles.dangerZone}>
          <AppText variant="heading">Password &amp; Security</AppText>
          <AppText variant="caption" color="textSecondary">
            Update your account password directly while signed in.
          </AppText>

          {!showPasswordBox ? (
            <Button
              label="Change Password"
              variant="outline"
              icon="lock-closed-outline"
              onPress={() => setShowPasswordBox(true)}
              fullWidth
            />
          ) : (
            <View style={styles.deleteConfirmStack}>
              <AppTextInput
                label="New Password"
                value={newPassword}
                onChangeText={(value) => {
                  setNewPassword(value);
                  if (passwordError) setPasswordError(undefined);
                }}
                error={passwordError}
                helperText="At least 8 characters including a letter and a number."
                placeholder="Enter new password"
                isPassword
                autoCapitalize="none"
                leftIcon="lock-closed-outline"
                editable={!savingPassword}
              />
              <AppTextInput
                label="Confirm New Password"
                value={confirmNewPassword}
                onChangeText={(value) => {
                  setConfirmNewPassword(value);
                  if (confirmPasswordError) setConfirmPasswordError(undefined);
                }}
                error={confirmPasswordError}
                placeholder="Re-enter new password"
                isPassword
                autoCapitalize="none"
                leftIcon="shield-checkmark-outline"
                editable={!savingPassword}
              />
              <View style={styles.deleteActions}>
                <Button
                  label="Cancel"
                  variant="outline"
                  onPress={() => {
                    setShowPasswordBox(false);
                    setNewPassword('');
                    setConfirmNewPassword('');
                    setPasswordError(undefined);
                    setConfirmPasswordError(undefined);
                  }}
                  style={styles.deleteBtn}
                />
                <Button
                  label="Save Password"
                  loading={savingPassword}
                  onPress={() => {
                    void handleChangePassword();
                  }}
                  style={styles.deleteBtn}
                />
              </View>
            </View>
          )}
        </View>
      </Card>

      <Button
        label="Sign Out"
        variant="outline"
        icon="log-out-outline"
        onPress={() => setConfirmSignOut(true)}
        fullWidth
      />

      <Card padding="base" style={{ borderColor: colors.danger }}>
        <View style={styles.dangerZone}>
          <AppText variant="heading" style={{ color: colors.danger }}>
            Delete Account
          </AppText>
          <AppText variant="caption" color="textSecondary">
            Permanently deletes your MoneyTrack login, accounts, transactions, budgets, savings
            goals, and local SQLite cache. Export your CSV data first if needed.
          </AppText>

          {!showDeleteBox ? (
            <Button
              label="Request Account Deletion"
              variant="danger"
              icon="trash-outline"
              onPress={() => setShowDeleteBox(true)}
              fullWidth
            />
          ) : (
            <View style={styles.deleteConfirmStack}>
              <AppTextInput
                label='Type "DELETE" to confirm'
                value={deleteConfirmText}
                onChangeText={setDeleteConfirmText}
                placeholder="DELETE"
                autoCapitalize="characters"
              />
              <View style={styles.deleteActions}>
                <Button
                  label="Cancel"
                  variant="outline"
                  onPress={() => {
                    setShowDeleteBox(false);
                    setDeleteConfirmText('');
                  }}
                  style={styles.deleteBtn}
                />
                <Button
                  label="Delete Forever"
                  variant="danger"
                  disabled={deleteConfirmText.trim() !== 'DELETE'}
                  onPress={() => setConfirmDeleteModal(true)}
                  style={styles.deleteBtn}
                />
              </View>
            </View>
          )}
        </View>
      </Card>

      <ConfirmDialog
        visible={confirmSignOut}
        title="Sign out of MoneyTrack?"
        message="You will need to sign in again to synchronize with the cloud."
        confirmLabel="Sign Out"
        destructive
        loading={signingOut}
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={async () => {
          setSigningOut(true);
          try {
            await signOut();
          } finally {
            setSigningOut(false);
            setConfirmSignOut(false);
          }
        }}
      />

      <ConfirmDialog
        visible={confirmDeleteModal}
        title="Permanently delete your account?"
        message="This action cannot be undone. All cloud and local financial data for this account will be erased."
        confirmLabel="Erase Account"
        destructive
        loading={deletingAccount}
        onCancel={() => setConfirmDeleteModal(false)}
        onConfirm={() => {
          void handleDeleteAccount();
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
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    padding: Spacing.sm,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  sectionTitle: {
    marginBottom: Spacing.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  rowBorder: {
    paddingBottom: Spacing.md,
    marginBottom: Spacing.md,
    borderBottomWidth: 1,
  },
  switchInfo: {
    flex: 1,
    gap: 2,
  },
  securityList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  linksStack: {
    gap: Spacing.sm,
  },
  dangerZone: {
    gap: Spacing.sm,
  },
  deleteConfirmStack: {
    gap: Spacing.sm,
  },
  deleteActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  deleteBtn: {
    flex: 1,
  },
});
