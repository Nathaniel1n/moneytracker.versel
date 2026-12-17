import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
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
import { useFinance } from '@/features/finance/FinanceContext';
import { usePreferences } from '@/features/settings/PreferencesContext';
import { getCurrencyDecimals } from '@/finance/currency';
import { minorUnitsToMajorString, parseMajorToMinorUnits } from '@/finance/money';
import { formatLocalIsoDate } from '@/finance/periods';
import {
  getReminderPermissionStatus,
  requestReminderPermission,
} from '@/services/notifications/reminderService';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import type { RecurrenceFrequency, RecurringTransactionRule } from '@/types/finance';
import { formatMinorUnits } from '@/utils/format';
import { validateIsoDate, validateRequiredText } from '@/utils/validation';

const FREQUENCIES: readonly { key: RecurrenceFrequency; label: string }[] = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

/**
 * Manage recurring income and expenses (Salary, Rent, Subscriptions, Utilities, Loan payments).
 */
export default function RecurringTransactionsScreen() {
  const { colors } = useAppTheme();
  const {
    accounts,
    categories,
    recurringRules,
    addRecurringRule,
    editRecurringRule,
    removeRecurringRule,
  } = useFinance();
  const { remindersEnabled, setRemindersEnabled } = usePreferences();
  const router = useRouter();

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.isArchived), [accounts]);

  const [showForm, setShowForm] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringTransactionRule | null>(null);
  const [transactionType, setTransactionType] = useState<'expense' | 'income'>('expense');
  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [accountId, setAccountId] = useState(activeAccounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState('');
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('monthly');
  const [startDate, setStartDate] = useState(() => formatLocalIsoDate(new Date()));
  const [endDate, setEndDate] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(false);

  const [titleError, setTitleError] = useState<string | undefined>();
  const [amountError, setAmountError] = useState<string | undefined>();
  const [startError, setStartError] = useState<string | undefined>();
  const [endError, setEndError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState<RecurringTransactionRule | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.categoryType === transactionType),
    [categories, transactionType],
  );

  const selectedAccount =
    activeAccounts.find((a) => a.id === accountId) ?? activeAccounts[0];
  const effectiveCategoryId = filteredCategories.some((c) => c.id === categoryId)
    ? categoryId
    : filteredCategories[0]?.id ?? null;

  function openCreate() {
    setEditingRule(null);
    setTransactionType('expense');
    setTitle('');
    setAmountText('');
    setAccountId(activeAccounts[0]?.id ?? '');
    setCategoryId('');
    setFrequency('monthly');
    setStartDate(formatLocalIsoDate(new Date()));
    setEndDate('');
    setReminderEnabled(false);
    setTitleError(undefined);
    setAmountError(undefined);
    setStartError(undefined);
    setEndError(undefined);
    setFormError(undefined);
    setShowForm(true);
  }

  function openEdit(rule: RecurringTransactionRule) {
    setEditingRule(rule);
    setTransactionType(rule.transactionType);
    setTitle(rule.title);
    setAmountText(
      minorUnitsToMajorString(rule.amountMinor, getCurrencyDecimals(rule.currency)),
    );
    setAccountId(rule.accountId);
    setCategoryId(rule.categoryId ?? '');
    setFrequency(rule.frequency);
    setStartDate(rule.startDate);
    setEndDate(rule.endDate ?? '');
    setReminderEnabled(rule.reminderEnabled);
    setTitleError(undefined);
    setAmountError(undefined);
    setStartError(undefined);
    setEndError(undefined);
    setFormError(undefined);
    setShowForm(true);
  }

  async function handleToggleReminderFlag(nextValue: boolean) {
    if (nextValue) {
      const perm = await getReminderPermissionStatus();
      if (perm !== 'granted') {
        const requested = await requestReminderPermission();
        if (requested === 'denied') {
          setFormError(
            'Notification permission is denied in device settings. Reminders can still be saved and enabled once permission is granted.',
          );
        }
      }
      if (!remindersEnabled) {
        await setRemindersEnabled(true);
      }
    }
    setReminderEnabled(nextValue);
  }

  async function handleSave() {
    setFormError(undefined);
    const titleCheck = validateRequiredText(title, 'Title', 120);
    setTitleError(titleCheck.error);

    if (!selectedAccount) {
      setFormError('Create an account before adding recurring transactions.');
      return;
    }

    const decimals = getCurrencyDecimals(selectedAccount.currency);
    const parsedAmount = parseMajorToMinorUnits(amountText, decimals);
    setAmountError(parsedAmount === null ? 'Enter an amount greater than zero.' : undefined);

    const startCheck = validateIsoDate(startDate);
    setStartError(startCheck.error);

    const trimmedEnd = endDate.trim();
    let endValid = true;
    if (trimmedEnd.length > 0) {
      const endCheck = validateIsoDate(trimmedEnd);
      if (!endCheck.valid) {
        setEndError(endCheck.error);
        endValid = false;
      } else if (trimmedEnd < startDate.trim()) {
        setEndError('End date cannot be earlier than start date.');
        endValid = false;
      } else {
        setEndError(undefined);
      }
    } else {
      setEndError(undefined);
    }

    if (!titleCheck.valid || parsedAmount === null || !startCheck.valid || !endValid) {
      return;
    }

    setSaving(true);
    try {
      const payload = {
        accountId: selectedAccount.id,
        categoryId: effectiveCategoryId,
        title: title.trim(),
        transactionType,
        amountMinor: parsedAmount,
        currency: selectedAccount.currency,
        frequency,
        startDate: startDate.trim(),
        endDate: trimmedEnd.length > 0 ? trimmedEnd : null,
        reminderEnabled,
        isActive: editingRule ? editingRule.isActive : true,
      };

      const result = editingRule
        ? await editRecurringRule(editingRule.id, payload)
        : await addRecurringRule(payload);

      if (!result.ok) {
        setFormError(result.error ?? 'Unable to save recurring transaction.');
        return;
      }

      setShowForm(false);
      setEditingRule(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingTarget) return;
    setDeleting(true);
    try {
      await removeRecurringRule(deletingTarget.id);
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
          <AppText variant="title">Recurring</AppText>
          <AppText variant="caption" color="textSecondary">
            Salary, rent, subscriptions & scheduled bills
          </AppText>
        </View>
        <Button
          label={showForm ? 'Close' : 'Add'}
          icon={showForm ? 'close-outline' : 'add-outline'}
          onPress={() => (showForm ? setShowForm(false) : openCreate())}
        />
      </View>

      {formError ? <ErrorBanner title="Recurring rule error" message={formError} /> : null}

      {showForm ? (
        <Card padding="lg">
          <View style={styles.formStack}>
            <AppText variant="heading">
              {editingRule ? 'Edit Recurring Rule' : 'New Recurring Transaction'}
            </AppText>

            <View style={styles.pillWrap}>
              {(['expense', 'income'] as const).map((t) => {
                const selected = transactionType === t;
                return (
                  <Pressable
                    key={t}
                    onPress={() => setTransactionType(t)}
                    style={[
                      styles.pill,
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
                      {t === 'expense' ? 'Expense' : 'Income'}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>

            <AppTextInput
              label="Title"
              value={title}
              onChangeText={(v) => {
                setTitle(v);
                if (titleError) setTitleError(undefined);
              }}
              error={titleError}
              placeholder="e.g. Monthly Rent, Internet Subscription"
            />

            <AppTextInput
              label={`Amount (${selectedAccount?.currency ?? 'GHS'})`}
              value={amountText}
              onChangeText={(v) => {
                setAmountText(v);
                if (amountError) setAmountError(undefined);
              }}
              error={amountError}
              placeholder="0.00"
              keyboardType="decimal-pad"
            />

            {activeAccounts.length > 0 ? (
              <View style={styles.fieldGroup}>
                <AppText variant="label" color="textSecondary">
                  ACCOUNT
                </AppText>
                <View style={styles.pillWrap}>
                  {activeAccounts.map((acc) => {
                    const selected = acc.id === selectedAccount?.id;
                    return (
                      <Pressable
                        key={acc.id}
                        onPress={() => setAccountId(acc.id)}
                        style={[
                          styles.pill,
                          {
                            backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                            borderColor: selected ? colors.primary : colors.border,
                          },
                        ]}>
                        <AppText variant="caption">
                          {acc.name} ({acc.currency})
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <AppText variant="label" color="textSecondary">
                CATEGORY
              </AppText>
              <View style={styles.pillWrap}>
                {filteredCategories.map((cat) => {
                  const selected = cat.id === effectiveCategoryId;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setCategoryId(cat.id)}
                      style={[
                        styles.pill,
                        {
                          backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                          borderColor: selected ? colors.primary : colors.border,
                        },
                      ]}>
                      <AppText variant="caption">{cat.name}</AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <AppText variant="label" color="textSecondary">
                FREQUENCY
              </AppText>
              <View style={styles.pillWrap}>
                {FREQUENCIES.map((freq) => {
                  const selected = frequency === freq.key;
                  return (
                    <Pressable
                      key={freq.key}
                      onPress={() => setFrequency(freq.key)}
                      style={[
                        styles.pill,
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
                        {freq.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.splitRow}>
              <View style={styles.halfCol}>
                <AppTextInput
                  label="Start Date"
                  value={startDate}
                  onChangeText={setStartDate}
                  error={startError}
                  placeholder="YYYY-MM-DD"
                />
              </View>
              <View style={styles.halfCol}>
                <AppTextInput
                  label="End Date (optional)"
                  value={endDate}
                  onChangeText={setEndDate}
                  error={endError}
                  placeholder="YYYY-MM-DD"
                />
              </View>
            </View>

            <Pressable
              onPress={() => {
                void handleToggleReminderFlag(!reminderEnabled);
              }}
              style={styles.checkboxRow}>
              <Ionicons
                name={reminderEnabled ? 'checkbox' : 'square-outline'}
                size={20}
                color={reminderEnabled ? colors.primary : colors.textSecondary}
              />
              <AppText variant="caption" style={styles.checkboxText}>
                Schedule local payment reminder on due dates
              </AppText>
            </Pressable>

            <Button
              label={editingRule ? 'Save Rule' : 'Create Recurring Rule'}
              loading={saving}
              onPress={() => {
                void handleSave();
              }}
              fullWidth
            />
          </View>
        </Card>
      ) : null}

      {recurringRules.length === 0 ? (
        <EmptyState
          icon="repeat-outline"
          title="No recurring transactions"
          description="Automate salary, rent, subscriptions, utilities, and loan payments without duplicates across app restarts or sync."
          actionLabel="Add Recurring Rule"
          actionIcon="add-outline"
          onAction={openCreate}
        />
      ) : (
        <View style={styles.listStack}>
          {recurringRules.map((rule) => {
            const isIncome = rule.transactionType === 'income';
            return (
              <Card key={rule.id} padding="base">
                <View style={styles.ruleTop}>
                  <View style={styles.ruleInfo}>
                    <AppText variant="subheading">{rule.title}</AppText>
                    <AppText variant="caption" color="textSecondary">
                      {rule.frequency.toUpperCase()} · Next due: {rule.nextRunDate}
                      {rule.endDate ? ` · Ends ${rule.endDate}` : ''}
                    </AppText>
                  </View>
                  <AppText
                    variant="heading"
                    tabularNums
                    style={{ color: isIncome ? colors.income : colors.expense }}>
                    {isIncome ? '+' : '-'}
                    {formatMinorUnits(rule.amountMinor, rule.currency)}
                  </AppText>
                </View>

                <View style={styles.badgeRow}>
                  <Badge
                    label={rule.isActive ? 'Active' : 'Paused'}
                    tone={rule.isActive ? 'income' : 'neutral'}
                  />
                  {rule.reminderEnabled ? (
                    <Badge label="Reminder On" tone="primary" icon="notifications-outline" />
                  ) : null}
                </View>

                <View style={[styles.rowActions, { borderTopColor: colors.border }]}>
                  <Pressable
                    onPress={() => {
                      void editRecurringRule(rule.id, {
                        accountId: rule.accountId,
                        categoryId: rule.categoryId,
                        title: rule.title,
                        notes: rule.notes,
                        transactionType: rule.transactionType,
                        classification: rule.classification,
                        amountMinor: rule.amountMinor,
                        currency: rule.currency,
                        frequency: rule.frequency,
                        startDate: rule.startDate,
                        endDate: rule.endDate,
                        reminderEnabled: rule.reminderEnabled,
                        isActive: !rule.isActive,
                      });
                    }}>
                    <AppText variant="caption" color="textSecondary">
                      {rule.isActive ? 'Pause' : 'Resume'}
                    </AppText>
                  </Pressable>
                  <Pressable onPress={() => openEdit(rule)}>
                    <AppText variant="caption" style={{ color: colors.primary, fontWeight: '600' }}>
                      Edit
                    </AppText>
                  </Pressable>
                  <Pressable onPress={() => setDeletingTarget(rule)}>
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
        title="Delete recurring rule?"
        message={`Delete "${deletingTarget?.title ?? ''}"? Previously generated transactions will stay in your ledger.`}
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
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  splitRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  halfCol: {
    flex: 1,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  checkboxText: {
    flex: 1,
  },
  listStack: {
    gap: Spacing.md,
  },
  ruleTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  ruleInfo: {
    flex: 1,
    gap: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  rowActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.lg,
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
  },
});
