import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SyncStatusBanner } from '@/components/features/SyncStatusBanner';
import { ThemeSelectorCard } from '@/components/features/ThemeSelectorCard';
import { ScreenHeader } from '@/components/layout/ScreenHeader';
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
import { DEFAULT_CURRENCY_CODE, SUPPORTED_CURRENCIES } from '@/constants/app';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import { Radii, Spacing, useAppTheme } from '@/theme';
import { validateFullName } from '@/utils/authValidation';

/**
 * Profile & Settings screen connected to Supabase `public.profiles` and theme preferences.
 */
export default function ProfileScreen() {
  const { colors } = useAppTheme();
  const { user, profile, updateProfile, signOut } = useAuth();
  const { groups, recurringRules } = useFinance();
  const router = useRouter();

  const [draftFullName, setDraftFullName] = useState<string | null>(null);
  const [draftCurrency, setDraftCurrency] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | undefined>();
  const [saveError, setSaveError] = useState<string | undefined>();
  const [saveSuccess, setSaveSuccess] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [confirmSignOutVisible, setConfirmSignOutVisible] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const fullName = draftFullName ?? profile?.fullName ?? '';
  const preferredCurrency = draftCurrency ?? profile?.preferredCurrency ?? DEFAULT_CURRENCY_CODE;

  async function handleSaveProfile() {
    setSaveError(undefined);
    setSaveSuccess(undefined);

    const validation = validateFullName(fullName);
    setNameError(validation.error);
    if (!validation.valid) {
      return;
    }

    setSaving(true);
    try {
      const result = await updateProfile({
        fullName: fullName.trim(),
        preferredCurrency,
      });
      if (!result.ok) {
        setSaveError(result.error);
        return;
      }
      setDraftFullName(null);
      setDraftCurrency(null);
      setSaveSuccess(result.message ?? 'Profile saved.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
      setConfirmSignOutVisible(false);
    }
  }

  const displayName = profile?.fullName || user?.user_metadata?.full_name || 'MoneyTrack User';
  const displayEmail = profile?.email || user?.email || '';

  return (
    <ScreenContainer bottomPadding={160}>
      <ScreenHeader title="Profile & Settings" subtitle="Account, preferences, and security" />

      <Card padding="lg">
        <View style={styles.profileHeader}>
          <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="person" size={24} color={colors.primary} />
          </View>
          <View style={styles.profileMeta}>
            <AppText variant="heading" numberOfLines={1}>
              {displayName}
            </AppText>
            <AppText variant="caption" color="textSecondary" numberOfLines={1}>
              {displayEmail}
            </AppText>
          </View>
          <Badge label="Signed In" tone="income" />
        </View>

        <View style={styles.formSection}>
          {saveError ? <ErrorBanner title="Could not save profile" message={saveError} /> : null}
          {saveSuccess ? (
            <View
              style={[
                styles.successBanner,
                { backgroundColor: colors.successSoft, borderColor: colors.success },
              ]}>
              <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
              <AppText variant="caption" style={{ color: colors.success }}>
                {saveSuccess}
              </AppText>
            </View>
          ) : null}

          <AppTextInput
            label="Full Name"
            value={fullName}
            onChangeText={(value) => {
              setDraftFullName(value);
              if (nameError) setNameError(undefined);
            }}
            error={nameError}
            placeholder="Your full name"
            leftIcon="person-outline"
            editable={!saving}
          />

          <View style={styles.currencyBlock}>
            <AppText variant="label" color="textSecondary">
              PREFERRED CURRENCY
            </AppText>
            <View style={styles.currencyRow}>
              {SUPPORTED_CURRENCIES.map((currency) => {
                const selected = preferredCurrency === currency.code;
                return (
                  <Pressable
                    key={currency.code}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setDraftCurrency(currency.code)}
                    style={[
                      styles.currencyPill,
                      {
                        backgroundColor: selected ? colors.primary : colors.surfaceMuted,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}>
                    <AppText
                      variant="caption"
                      style={{
                        color: selected ? colors.onPrimary : colors.text,
                        fontWeight: selected ? '700' : '500',
                      }}>
                      {currency.code}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Button
            label="Save Profile"
            onPress={() => {
              void handleSaveProfile();
            }}
            loading={saving}
            fullWidth
          />
        </View>
      </Card>

      <ThemeSelectorCard
        onPreferenceChange={(nextPref) => {
          void updateProfile({ themePreference: nextPref });
        }}
      />

      <Card padding="base">
        <AppText variant="heading" style={styles.sectionTitle}>
          Offline Storage & Cloud Sync
        </AppText>
        <SyncStatusBanner showConflictDetails />
      </Card>

      <Card padding="base">
        <AppText variant="heading" style={styles.sectionTitle}>
          Tools & Settings
        </AppText>

        <Pressable
          onPress={() => router.push('/groups')}
          style={[styles.row, { borderBottomColor: colors.border }]}>
          <View style={[styles.rowIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="people-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.rowText}>
            <AppText variant="bodyMedium">Shared Financial Groups</AppText>
            <AppText variant="caption" color="textSecondary">
              {groups.length} active group(s) · Couples, households & invitations
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => router.push('/recurring')}
          style={[styles.row, { borderBottomColor: colors.border }]}>
          <View style={[styles.rowIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="repeat-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.rowText}>
            <AppText variant="bodyMedium">Recurring Transactions</AppText>
            <AppText variant="caption" color="textSecondary">
              {recurringRules.length} scheduled rule(s) · Bills, salary & reminders
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => router.push('/settings')}
          style={styles.lastRow}>
          <View style={[styles.rowIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="settings-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.rowText}>
            <AppText variant="bodyMedium">App Settings, Privacy & Data Export</AppText>
            <AppText variant="caption" color="textSecondary">
              Notifications, balance mask, CSV export & account deletion
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      </Card>

      <Button
        label="Sign Out"
        variant="outline"
        icon="log-out-outline"
        onPress={() => setConfirmSignOutVisible(true)}
        fullWidth
      />

      <ConfirmDialog
        visible={confirmSignOutVisible}
        title="Sign out of MoneyTrack?"
        message="You will need to sign in again to access your encrypted cloud data."
        confirmLabel="Sign Out"
        destructive
        loading={signingOut}
        onCancel={() => setConfirmSignOutVisible(false)}
        onConfirm={() => {
          void handleConfirmSignOut();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.base,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileMeta: {
    flex: 1,
    gap: 2,
  },
  formSection: {
    gap: Spacing.md,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  currencyBlock: {
    gap: Spacing.xs,
  },
  currencyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  currencyPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  sectionTitle: {
    marginBottom: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  lastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingTop: Spacing.md,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
});
