import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AccountLogo,
  AppText,
  AppTextInput,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  ScreenContainer,
} from '@/components/ui';
import { DEFAULT_CURRENCY_CODE, SUPPORTED_CURRENCIES } from '@/constants/app';
import {
  ALL_FINANCIAL_INSTITUTIONS,
  getInstitutionLogoUrl,
  getInstitutionsForAccountType,
  resolveCustomLogoUrl,
  type FinancialInstitutionPreset,
} from '@/constants/institutions';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import { getCurrencyDecimals } from '@/finance/currency';
import { minorUnitsToMajorString, parseMajorToMinorUnits } from '@/finance/money';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import type { Account, AccountType } from '@/types/finance';
import { formatMinorUnits } from '@/utils/format';
import { validateRequiredText } from '@/utils/validation';

const ACCOUNT_TYPES: readonly { key: AccountType; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'cash', label: 'Cash', icon: 'cash-outline' },
  { key: 'bank', label: 'Bank', icon: 'business-outline' },
  { key: 'mobile_money', label: 'Mobile Money', icon: 'phone-portrait-outline' },
  { key: 'savings', label: 'Savings', icon: 'shield-outline' },
  { key: 'other', label: 'Other', icon: 'wallet-outline' },
];

/**
 * Manage personal financial accounts (Cash, Bank, Mobile Money, Savings, Other).
 */
export default function AccountsScreen() {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const { accounts, addAccount, editAccount, removeAccount } = useFinance();
  const router = useRouter();

  const defaultCurrency = profile?.preferredCurrency ?? DEFAULT_CURRENCY_CODE;

  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('cash');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [openingBalanceText, setOpeningBalanceText] = useState('0.00');
  const [institutionCode, setInstitutionCode] = useState<string | null>(null);
  const [institutionName, setInstitutionName] = useState<string | null>(null);
  const [customLogoInput, setCustomLogoInput] = useState('');
  const [logoError, setLogoError] = useState<string | undefined>();
  const [nameError, setNameError] = useState<string | undefined>();
  const [balanceError, setBalanceError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState<Account | null>(null);
  const [deleting, setDeleting] = useState(false);

  const availableInstitutions = getInstitutionsForAccountType(accountType);
  const previewLogoUrl = customLogoInput.trim()
    ? resolveCustomLogoUrl(customLogoInput)
    : institutionCode
      ? (() => {
          const found = ALL_FINANCIAL_INSTITUTIONS.find((i) => i.code === institutionCode);
          return found ? getInstitutionLogoUrl(found) : null;
        })()
      : null;

  function openCreateForm() {
    setEditingAccount(null);
    setName('');
    setAccountType('cash');
    setCurrency(defaultCurrency);
    setOpeningBalanceText('0.00');
    setInstitutionCode(null);
    setInstitutionName(null);
    setCustomLogoInput('');
    setLogoError(undefined);
    setNameError(undefined);
    setBalanceError(undefined);
    setFormError(undefined);
    setShowForm(true);
  }

  function openEditForm(account: Account) {
    setEditingAccount(account);
    setName(account.name);
    setAccountType(account.accountType);
    setCurrency(account.currency);
    setOpeningBalanceText(minorUnitsToMajorString(account.openingBalanceMinor));
    setInstitutionCode(account.institutionCode ?? null);
    setInstitutionName(account.institutionName ?? null);
    setCustomLogoInput(account.institutionCode ? '' : (account.logoUrl ?? ''));
    setLogoError(undefined);
    setNameError(undefined);
    setBalanceError(undefined);
    setFormError(undefined);
    setShowForm(true);
  }

  function handleSelectAccountType(nextType: AccountType) {
    setAccountType(nextType);
    if (nextType === 'cash' || nextType === 'other') {
      setInstitutionCode(null);
      setInstitutionName(null);
    } else if (institutionCode) {
      const validForType = getInstitutionsForAccountType(nextType).some(
        (item) => item.code === institutionCode,
      );
      if (!validForType) {
        setInstitutionCode(null);
        setInstitutionName(null);
      }
    }
  }

  function handleSelectInstitution(preset: FinancialInstitutionPreset) {
    const isSame = institutionCode === preset.code;
    if (isSame) {
      setInstitutionCode(null);
      setInstitutionName(null);
      return;
    }
    const previousPresetNames = new Set(ALL_FINANCIAL_INSTITUTIONS.map((i) => i.name));
    if (!name.trim() || previousPresetNames.has(name.trim())) {
      setName(preset.name);
    }
    setInstitutionCode(preset.code);
    setInstitutionName(preset.name);
    setCustomLogoInput('');
    setLogoError(undefined);
  }

  async function handleSave() {
    setFormError(undefined);
    setLogoError(undefined);
    const nameCheck = validateRequiredText(name, 'Account name', 80);
    setNameError(nameCheck.error);

    let resolvedLogoUrl: string | null = null;
    if (customLogoInput.trim().length > 0) {
      resolvedLogoUrl = resolveCustomLogoUrl(customLogoInput);
      if (!resolvedLogoUrl) {
        setLogoError('Enter a valid website domain (e.g. gcbbank.com.gh) or HTTPS logo URL.');
        return;
      }
    } else if (institutionCode) {
      const preset = ALL_FINANCIAL_INSTITUTIONS.find((i) => i.code === institutionCode);
      resolvedLogoUrl = preset ? getInstitutionLogoUrl(preset) : null;
    }

    const currencyDecimals = getCurrencyDecimals(currency);
    const parsedOpening = parseMajorToMinorUnits(openingBalanceText, currencyDecimals, {
      allowZero: true,
      allowNegative: true,
    });
    setBalanceError(
      parsedOpening === null
        ? `Enter a valid opening balance (up to ${currencyDecimals} decimals).`
        : undefined,
    );

    if (!nameCheck.valid || parsedOpening === null) {
      return;
    }

    setSaving(true);
    try {
      const result = editingAccount
        ? await editAccount(editingAccount.id, {
            name: name.trim(),
            accountType,
            currency,
            openingBalanceMinor: parsedOpening,
            institutionCode,
            institutionName: institutionName ?? (customLogoInput.trim() ? name.trim() : null),
            logoUrl: resolvedLogoUrl,
          })
        : await addAccount({
            name: name.trim(),
            accountType,
            currency,
            openingBalanceMinor: parsedOpening,
            institutionCode,
            institutionName: institutionName ?? (customLogoInput.trim() ? name.trim() : null),
            logoUrl: resolvedLogoUrl,
          });

      if (!result.ok) {
        setFormError(result.error ?? 'Unable to save account.');
        return;
      }

      setShowForm(false);
      setEditingAccount(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingTarget) return;
    setDeleting(true);
    try {
      const result = await removeAccount(deletingTarget.id);
      if (!result.ok) {
        setFormError(result.error ?? 'Unable to delete account.');
      }
    } finally {
      setDeleting(false);
      setDeletingTarget(null);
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
          <AppText variant="title">Accounts</AppText>
          <AppText variant="caption" color="textSecondary">
            Cash, bank, mobile money, and savings balances
          </AppText>
        </View>
        <Button
          label={showForm ? 'Close' : 'Add'}
          icon={showForm ? 'close-outline' : 'add-outline'}
          onPress={() => (showForm ? setShowForm(false) : openCreateForm())}
        />
      </View>

      {formError ? <ErrorBanner title="Account action failed" message={formError} /> : null}

      {showForm ? (
        <Card padding="lg">
          <View style={styles.formStack}>
            <AppText variant="heading">
              {editingAccount ? 'Edit Account' : 'New Financial Account'}
            </AppText>

            <AppTextInput
              label="Account Name"
              value={name}
              onChangeText={(value) => {
                setName(value);
                if (nameError) setNameError(undefined);
              }}
              error={nameError}
              placeholder="e.g. MTN MoMo Wallet"
              leftIcon="wallet-outline"
              editable={!saving}
            />

            <View style={styles.fieldGroup}>
              <AppText variant="label" color="textSecondary">
                ACCOUNT TYPE
              </AppText>
              <View style={styles.pillWrap}>
                {ACCOUNT_TYPES.map((typeOption) => {
                  const selected = accountType === typeOption.key;
                  return (
                    <Pressable
                      key={typeOption.key}
                      onPress={() => handleSelectAccountType(typeOption.key)}
                      style={[
                        styles.pill,
                        {
                          backgroundColor: selected ? colors.primary : colors.surfaceMuted,
                          borderColor: selected ? colors.primary : colors.border,
                        },
                      ]}>
                      <Ionicons
                        name={typeOption.icon}
                        size={14}
                        color={selected ? colors.onPrimary : colors.textSecondary}
                      />
                      <AppText
                        variant="caption"
                        style={{
                          color: selected ? colors.onPrimary : colors.text,
                          fontWeight: selected ? '700' : '500',
                        }}>
                        {typeOption.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {availableInstitutions.length > 0 ? (
              <View style={styles.fieldGroup}>
                <View style={styles.providerHeaderRow}>
                  <AppText variant="label" color="textSecondary">
                    {accountType === 'mobile_money'
                      ? 'MOBILE MONEY PROVIDER & LOGO'
                      : 'BANK INSTITUTION & LOGO'}
                  </AppText>
                  <AccountLogo
                    accountType={accountType}
                    institutionCode={institutionCode}
                    institutionName={institutionName ?? name}
                    logoUrl={previewLogoUrl}
                    size={30}
                  />
                </View>
                <View style={styles.pillWrap}>
                  {availableInstitutions.map((inst) => {
                    const selected = institutionCode === inst.code;
                    return (
                      <Pressable
                        key={inst.code}
                        onPress={() => handleSelectInstitution(inst)}
                        style={[
                          styles.providerPill,
                          {
                            backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                            borderColor: selected ? colors.primary : colors.border,
                          },
                        ]}>
                        <AccountLogo
                          accountType={inst.accountType}
                          institutionCode={inst.code}
                          institutionName={inst.name}
                          logoUrl={getInstitutionLogoUrl(inst)}
                          size={20}
                        />
                        <AppText
                          variant="caption"
                          style={{
                            color: selected ? colors.primary : colors.text,
                            fontWeight: selected ? '700' : '500',
                          }}>
                          {inst.name}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
                <AppTextInput
                  label="Or Custom Bank / Wallet Website or Logo URL (optional)"
                  value={customLogoInput}
                  onChangeText={(value) => {
                    setCustomLogoInput(value);
                    if (value.trim()) {
                      setInstitutionCode(null);
                      setInstitutionName(null);
                    }
                    if (logoError) setLogoError(undefined);
                  }}
                  error={logoError}
                  helperText="Enter a domain like gcbbank.com.gh or an HTTPS logo URL to load its favicon."
                  placeholder="e.g. gcbbank.com.gh"
                  autoCapitalize="none"
                  leftIcon="globe-outline"
                  editable={!saving}
                />
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <AppText variant="label" color="textSecondary">
                CURRENCY
              </AppText>
              <View style={styles.pillWrap}>
                {SUPPORTED_CURRENCIES.map((cur) => {
                  const selected = currency === cur.code;
                  return (
                    <Pressable
                      key={cur.code}
                      onPress={() => setCurrency(cur.code)}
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

            <AppTextInput
              label={`Opening Balance (${currency})`}
              value={openingBalanceText}
              onChangeText={(value) => {
                setOpeningBalanceText(value);
                if (balanceError) setBalanceError(undefined);
              }}
              error={balanceError}
              placeholder="0.00"
              keyboardType="decimal-pad"
              leftIcon="cash-outline"
              editable={!saving}
            />

            <Button
              label={editingAccount ? 'Save Changes' : 'Create Account'}
              onPress={() => {
                void handleSave();
              }}
              loading={saving}
              fullWidth
            />
          </View>
        </Card>
      ) : null}

      {accounts.length === 0 ? (
        <EmptyState
          icon="wallet-outline"
          title="No accounts yet"
          description="Add your cash wallet, bank account, mobile money wallet, or savings account to start tracking real balances."
          actionLabel="Add First Account"
          actionIcon="add-outline"
          onAction={openCreateForm}
        />
      ) : (
        <View style={styles.listStack}>
          {accounts.map((account) => {
            const typeMeta = ACCOUNT_TYPES.find((t) => t.key === account.accountType);
            return (
              <Card key={account.id} padding="base">
                <View style={styles.accountRow}>
                  <AccountLogo
                    accountType={account.accountType}
                    institutionCode={account.institutionCode}
                    institutionName={account.institutionName}
                    logoUrl={account.logoUrl}
                    size={42}
                  />
                  <View style={styles.accountInfo}>
                    <View style={styles.nameBadgeRow}>
                      <AppText variant="subheading" numberOfLines={1}>
                        {account.name}
                      </AppText>
                      {account.isArchived ? <Badge label="Archived" tone="neutral" /> : null}
                    </View>
                    <AppText variant="caption" color="textSecondary">
                      {account.institutionName
                        ? `${account.institutionName} · `
                        : ''}
                      {typeMeta?.label ?? 'Other'} · Opening:{' '}
                      {formatMinorUnits(account.openingBalanceMinor, account.currency)}
                    </AppText>
                  </View>
                  <View style={styles.balanceCol}>
                    <AppText variant="heading" tabularNums>
                      {formatMinorUnits(account.currentBalanceMinor, account.currency)}
                    </AppText>
                    <AppText variant="caption" color="textMuted">
                      {account.currency}
                    </AppText>
                  </View>
                </View>

                <View style={[styles.rowActions, { borderTopColor: colors.border }]}>
                  <Pressable onPress={() => openEditForm(account)} style={styles.textAction}>
                    <AppText variant="caption" style={{ color: colors.primary, fontWeight: '600' }}>
                      Edit
                    </AppText>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      void editAccount(account.id, { isArchived: !account.isArchived });
                    }}
                    style={styles.textAction}>
                    <AppText variant="caption" color="textSecondary">
                      {account.isArchived ? 'Restore' : 'Archive'}
                    </AppText>
                  </Pressable>
                  <Pressable
                    onPress={() => setDeletingTarget(account)}
                    style={styles.textAction}>
                    <AppText variant="caption" style={{ color: colors.danger, fontWeight: '600' }}>
                      Delete
                    </AppText>
                  </Pressable>
                </View>
              </Card>
            );
          })}
        </View>
      )}

      <ConfirmDialog
        visible={deletingTarget !== null}
        title="Delete account?"
        message={`Delete "${deletingTarget?.name ?? ''}"? Accounts with existing transactions cannot be deleted and should be archived instead.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onCancel={() => setDeletingTarget(null)}
        onConfirm={() => {
          void handleConfirmDelete();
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  providerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  providerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  listStack: {
    gap: Spacing.md,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountInfo: {
    flex: 1,
    gap: 2,
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  balanceCol: {
    alignItems: 'flex-end',
  },
  rowActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.lg,
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
  },
  textAction: {
    paddingVertical: Spacing.xxs,
  },
});
