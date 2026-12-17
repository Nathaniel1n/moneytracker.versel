import { Ionicons } from '@expo/vector-icons';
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
} from '@/components/ui';
import { DEFAULT_CURRENCY_CODE, SUPPORTED_CURRENCIES } from '@/constants/app';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import {
  convertMinorUnitsWithRate,
  getCurrencyDecimals,
  validateExchangeRate,
} from '@/finance/currency';
import { minorUnitsToMajorString, parseMajorToMinorUnits } from '@/finance/money';
import { formatLocalIsoDate } from '@/finance/periods';
import { computeSavingsGoalProgressList, type SavingsGoalProgress } from '@/finance/savings';
import { Radii, Spacing, useAppTheme } from '@/theme';
import type { SavingsGoal, SaveTransactionInput } from '@/types/finance';
import { formatMinorUnits } from '@/utils/format';
import { validateIsoDate, validateRequiredText } from '@/utils/validation';

/**
 * Savings goals and contributions manager.
 * Distinguishes savings transfers from expenses cleanly.
 */
export function SavingsGoalsSection() {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const {
    accounts,
    savingsGoals,
    savingsContributions,
    addSavingsGoal,
    editSavingsGoal,
    removeSavingsGoal,
    addSavingsContribution,
  } = useFinance();

  const defaultCurrency = profile?.preferredCurrency ?? DEFAULT_CURRENCY_CODE;
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.isArchived), [accounts]);

  const [showGoalForm, setShowGoalForm] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalName, setGoalName] = useState('');
  const [targetAmountText, setTargetAmountText] = useState('');
  const [goalCurrency, setGoalCurrency] = useState(defaultCurrency);
  const [targetDateText, setTargetDateText] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  const [targetError, setTargetError] = useState<string | undefined>();
  const [dateError, setDateError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [savingGoal, setSavingGoal] = useState(false);

  const [contributingGoalId, setContributingGoalId] = useState<string | null>(null);
  const [contribAmountText, setContribAmountText] = useState('');
  const [contribNotes, setContribNotes] = useState('');
  const [recordAsTransfer, setRecordAsTransfer] = useState(false);
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [destAccountId, setDestAccountId] = useState('');
  const [transferRateText, setTransferRateText] = useState('');
  const [contribError, setContribError] = useState<string | undefined>();
  const [savingContrib, setSavingContrib] = useState(false);

  const [deletingTarget, setDeletingTarget] = useState<SavingsGoalProgress | null>(null);
  const [deleting, setDeleting] = useState(false);

  const goalProgressList = useMemo(
    () => computeSavingsGoalProgressList(savingsGoals, savingsContributions),
    [savingsGoals, savingsContributions],
  );

  function openCreateGoal() {
    setEditingGoal(null);
    setGoalName('');
    setTargetAmountText('');
    setGoalCurrency(defaultCurrency);
    setTargetDateText('');
    setNameError(undefined);
    setTargetError(undefined);
    setDateError(undefined);
    setFormError(undefined);
    setShowGoalForm(true);
  }

  function openEditGoal(goal: SavingsGoal) {
    setEditingGoal(goal);
    setGoalName(goal.name);
    setTargetAmountText(
      minorUnitsToMajorString(goal.targetMinor, getCurrencyDecimals(goal.currency)),
    );
    setGoalCurrency(goal.currency);
    setTargetDateText(goal.targetDate ?? '');
    setNameError(undefined);
    setTargetError(undefined);
    setDateError(undefined);
    setFormError(undefined);
    setShowGoalForm(true);
  }

  function openContribute(goal: SavingsGoal) {
    setContributingGoalId(goal.id);
    setContribAmountText('');
    setContribNotes('');
    setContribError(undefined);
    const savingsAcc = activeAccounts.find((a) => a.accountType === 'savings');
    const nonSavingsAcc = activeAccounts.find((a) => a.id !== savingsAcc?.id) ?? activeAccounts[0];
    setSourceAccountId(nonSavingsAcc?.id ?? '');
    setDestAccountId(
      savingsAcc?.id ?? activeAccounts.find((a) => a.id !== nonSavingsAcc?.id)?.id ?? '',
    );
    setRecordAsTransfer(false);
    setTransferRateText('');
  }

  async function handleSaveGoal() {
    setFormError(undefined);
    const nameCheck = validateRequiredText(goalName, 'Goal name', 80);
    setNameError(nameCheck.error);

    const decimals = getCurrencyDecimals(goalCurrency);
    const parsedTarget = parseMajorToMinorUnits(targetAmountText, decimals);
    setTargetError(parsedTarget === null ? 'Enter a target amount greater than zero.' : undefined);

    const trimmedDate = targetDateText.trim();
    if (trimmedDate.length > 0) {
      const dateCheck = validateIsoDate(trimmedDate);
      setDateError(dateCheck.error);
      if (!dateCheck.valid) return;
    } else {
      setDateError(undefined);
    }

    if (!nameCheck.valid || parsedTarget === null) return;

    setSavingGoal(true);
    try {
      const payload = {
        name: goalName.trim(),
        targetMinor: parsedTarget,
        currency: goalCurrency,
        targetDate: trimmedDate.length > 0 ? trimmedDate : null,
      };

      const result = editingGoal
        ? await editSavingsGoal(editingGoal.id, payload)
        : await addSavingsGoal(payload);

      if (!result.ok) {
        setFormError(result.error ?? 'Unable to save savings goal.');
        return;
      }

      setShowGoalForm(false);
      setEditingGoal(null);
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleContribute(goal: SavingsGoal) {
    setContribError(undefined);
    const goalDecimals = getCurrencyDecimals(goal.currency);
    const parsedGoalAmount = parseMajorToMinorUnits(contribAmountText, goalDecimals);
    if (parsedGoalAmount === null) {
      setContribError('Enter a contribution amount greater than zero.');
      return;
    }

    let transferInput: SaveTransactionInput | undefined;
    let linkedAccountId: string | null = null;

    if (recordAsTransfer) {
      const srcAcc = activeAccounts.find((a) => a.id === sourceAccountId);
      const dstAcc = activeAccounts.find((a) => a.id === destAccountId);

      if (!srcAcc || !dstAcc || srcAcc.id === dstAcc.id) {
        setContribError('Select two different accounts for a savings transfer.');
        return;
      }

      let sourceDebitMinor = parsedGoalAmount;
      let destCreditMinor = parsedGoalAmount;
      let transferRate: string | null = null;

      if (srcAcc.currency !== dstAcc.currency) {
        const rateCheck = validateExchangeRate(transferRateText);
        if (!rateCheck.valid || !rateCheck.normalized) {
          setContribError(rateCheck.error ?? 'Enter the exchange rate for this transfer.');
          return;
        }
        transferRate = rateCheck.normalized;
        destCreditMinor = convertMinorUnitsWithRate(
          sourceDebitMinor,
          srcAcc.currency,
          dstAcc.currency,
          transferRate,
        );
      }

      if (dstAcc.currency === goal.currency && srcAcc.currency !== goal.currency) {
        // User entered contribution in goal/dest currency; keep destCreditMinor synced if needed
        destCreditMinor = parsedGoalAmount;
      }

      linkedAccountId = dstAcc.id;
      transferInput = {
        title: `Savings: ${goal.name}`,
        notes: contribNotes.trim() || `Contribution toward ${goal.name}`,
        transactionType: 'transfer',
        classification: 'savings_transfer',
        amountMinor: sourceDebitMinor,
        currency: srcAcc.currency,
        reportingCurrency: srcAcc.currency,
        exchangeRate: '1',
        convertedAmountMinor: sourceDebitMinor,
        accountId: srcAcc.id,
        transferAccountId: dstAcc.id,
        destinationAmountMinor: srcAcc.currency === dstAcc.currency ? null : destCreditMinor,
        destinationCurrency: dstAcc.currency,
        transferExchangeRate: transferRate,
        occurredAt: new Date().toISOString(),
      };
    }

    setSavingContrib(true);
    try {
      const result = await addSavingsContribution(
        {
          goalId: goal.id,
          amountMinor: parsedGoalAmount,
          currency: goal.currency,
          contributedAt: new Date().toISOString(),
          notes: contribNotes.trim() || null,
          accountId: linkedAccountId,
        },
        transferInput,
      );

      if (!result.ok) {
        setContribError(result.error ?? 'Unable to record contribution.');
        return;
      }

      setContributingGoalId(null);
    } finally {
      setSavingContrib(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingTarget) return;
    setDeleting(true);
    try {
      const result = await removeSavingsGoal(deletingTarget.goal.id);
      if (!result.ok) {
        setFormError(result.error ?? 'Unable to delete goal.');
      }
    } finally {
      setDeleting(false);
      setDeletingTarget(null);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.actionHeader}>
        <AppText variant="heading">Savings Goals</AppText>
        <Button
          label={showGoalForm ? 'Close' : 'New Goal'}
          icon={showGoalForm ? 'close-outline' : 'add-outline'}
          onPress={() => (showGoalForm ? setShowGoalForm(false) : openCreateGoal())}
        />
      </View>

      {formError ? <ErrorBanner title="Savings goal error" message={formError} /> : null}

      {showGoalForm ? (
        <Card padding="lg">
          <View style={styles.formStack}>
            <AppText variant="heading">
              {editingGoal ? 'Edit Savings Goal' : 'Create Savings Goal'}
            </AppText>

            <AppTextInput
              label="Goal Name"
              value={goalName}
              onChangeText={(value) => {
                setGoalName(value);
                if (nameError) setNameError(undefined);
              }}
              error={nameError}
              placeholder="e.g. Emergency Fund, New Laptop"
              editable={!savingGoal}
            />

            <View style={styles.fieldGroup}>
              <AppText variant="label" color="textSecondary">
                CURRENCY
              </AppText>
              <View style={styles.pillWrap}>
                {SUPPORTED_CURRENCIES.map((cur) => {
                  const selected = goalCurrency === cur.code;
                  return (
                    <Pressable
                      key={cur.code}
                      onPress={() => setGoalCurrency(cur.code)}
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
              label={`Target Amount (${goalCurrency})`}
              value={targetAmountText}
              onChangeText={(value) => {
                setTargetAmountText(value);
                if (targetError) setTargetError(undefined);
              }}
              error={targetError}
              placeholder="5000.00"
              keyboardType="decimal-pad"
              editable={!savingGoal}
            />

            <AppTextInput
              label="Target Date (optional, YYYY-MM-DD)"
              value={targetDateText}
              onChangeText={(value) => {
                setTargetDateText(value);
                if (dateError) setDateError(undefined);
              }}
              error={dateError}
              placeholder={formatLocalIsoDate(new Date())}
              editable={!savingGoal}
            />

            <Button
              label={editingGoal ? 'Save Goal' : 'Create Goal'}
              onPress={() => {
                void handleSaveGoal();
              }}
              loading={savingGoal}
              fullWidth
            />
          </View>
        </Card>
      ) : null}

      {goalProgressList.length === 0 ? (
        <EmptyState
          icon="shield-checkmark-outline"
          title="No savings goals yet"
          description="Set targets for an emergency fund, laptop, house deposit, or school fees. Savings transfers between your own accounts never count as expenses."
          actionLabel="Create Savings Goal"
          actionIcon="add-outline"
          onAction={openCreateGoal}
        />
      ) : (
        <View style={styles.listStack}>
          {goalProgressList.map((item) => {
            const isContributing = contributingGoalId === item.goal.id;
            const srcAcc = activeAccounts.find((a) => a.id === sourceAccountId);
            const dstAcc = activeAccounts.find((a) => a.id === destAccountId);

            return (
              <Card key={item.goal.id} padding="base">
                <View style={styles.goalHeader}>
                  <View style={styles.goalTitleWrap}>
                    <AppText variant="subheading">{item.goal.name}</AppText>
                    <AppText variant="caption" color="textSecondary">
                      Target: {formatMinorUnits(item.goal.targetMinor, item.goal.currency)}
                      {item.goal.targetDate ? ` · Due ${item.goal.targetDate}` : ''}
                    </AppText>
                  </View>
                  <Badge
                    label={item.isCompleted ? 'Completed' : `${item.percentage}%`}
                    tone={item.isCompleted ? 'income' : 'primary'}
                  />
                </View>

                <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${item.percentage}%`,
                        backgroundColor: item.isCompleted ? colors.income : colors.primary,
                      },
                    ]}
                  />
                </View>

                <View style={styles.statsRow}>
                  <AppText variant="caption" tabularNums color="textSecondary">
                    Saved: {formatMinorUnits(item.contributedMinor, item.goal.currency)}
                  </AppText>
                  <AppText variant="caption" tabularNums style={{ fontWeight: '600' }}>
                    Remaining: {formatMinorUnits(item.remainingMinor, item.goal.currency)}
                  </AppText>
                </View>

                {isContributing ? (
                  <View
                    style={[
                      styles.contribBox,
                      { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                    ]}>
                    {contribError ? (
                      <ErrorBanner title="Contribution error" message={contribError} />
                    ) : null}

                    <AppTextInput
                      label={`Contribution Amount (${item.goal.currency})`}
                      value={contribAmountText}
                      onChangeText={setContribAmountText}
                      placeholder="200.00"
                      keyboardType="decimal-pad"
                      editable={!savingContrib}
                    />

                    <AppTextInput
                      label="Notes (optional)"
                      value={contribNotes}
                      onChangeText={setContribNotes}
                      placeholder="Monthly top-up"
                      editable={!savingContrib}
                    />

                    {activeAccounts.length >= 2 ? (
                      <View style={styles.transferOption}>
                        <Pressable
                          onPress={() => setRecordAsTransfer((prev) => !prev)}
                          style={styles.checkboxRow}>
                          <Ionicons
                            name={recordAsTransfer ? 'checkbox' : 'square-outline'}
                            size={20}
                            color={recordAsTransfer ? colors.primary : colors.textSecondary}
                          />
                          <AppText variant="caption" style={styles.checkboxLabel}>
                            Also transfer funds between two accounts (excluded from expenses)
                          </AppText>
                        </Pressable>

                        {recordAsTransfer ? (
                          <View style={styles.transferPickers}>
                            <AppText variant="label" color="textSecondary">
                              FROM ACCOUNT
                            </AppText>
                            <View style={styles.pillWrap}>
                              {activeAccounts.map((acc) => {
                                const selected = acc.id === sourceAccountId;
                                return (
                                  <Pressable
                                    key={acc.id}
                                    onPress={() => setSourceAccountId(acc.id)}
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
                                        color: selected ? colors.onPrimary : colors.text,
                                      }}>
                                      {acc.name} ({acc.currency})
                                    </AppText>
                                  </Pressable>
                                );
                              })}
                            </View>

                            <AppText variant="label" color="textSecondary">
                              TO SAVINGS ACCOUNT
                            </AppText>
                            <View style={styles.pillWrap}>
                              {activeAccounts
                                .filter((acc) => acc.id !== sourceAccountId)
                                .map((acc) => {
                                  const selected = acc.id === destAccountId;
                                  return (
                                    <Pressable
                                      key={acc.id}
                                      onPress={() => setDestAccountId(acc.id)}
                                      style={[
                                        styles.pill,
                                        {
                                          backgroundColor: selected
                                            ? colors.transfer
                                            : colors.surface,
                                          borderColor: selected ? colors.transfer : colors.border,
                                        },
                                      ]}>
                                      <AppText
                                        variant="caption"
                                        style={{
                                          color: selected ? '#FFFFFF' : colors.text,
                                        }}>
                                        {acc.name} ({acc.currency})
                                      </AppText>
                                    </Pressable>
                                  );
                                })}
                            </View>

                            {srcAcc && dstAcc && srcAcc.currency !== dstAcc.currency ? (
                              <AppTextInput
                                label={`Transfer Rate (1 ${srcAcc.currency} = ? ${dstAcc.currency})`}
                                value={transferRateText}
                                onChangeText={setTransferRateText}
                                placeholder="e.g. 15.50"
                                keyboardType="decimal-pad"
                              />
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    <View style={styles.contribActions}>
                      <Button
                        label="Cancel"
                        variant="outline"
                        onPress={() => setContributingGoalId(null)}
                        style={styles.contribBtn}
                      />
                      <Button
                        label="Save Contribution"
                        loading={savingContrib}
                        onPress={() => {
                          void handleContribute(item.goal);
                        }}
                        style={styles.contribBtn}
                      />
                    </View>
                  </View>
                ) : null}

                <View style={[styles.itemActions, { borderTopColor: colors.border }]}>
                  <Pressable onPress={() => openContribute(item.goal)} style={styles.textBtn}>
                    <AppText variant="caption" style={{ color: colors.income, fontWeight: '700' }}>
                      + Contribute
                    </AppText>
                  </Pressable>
                  <Pressable onPress={() => openEditGoal(item.goal)} style={styles.textBtn}>
                    <AppText variant="caption" style={{ color: colors.primary, fontWeight: '600' }}>
                      Edit
                    </AppText>
                  </Pressable>
                  <Pressable onPress={() => setDeletingTarget(item)} style={styles.textBtn}>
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
        title="Delete savings goal?"
        message={`Delete "${deletingTarget?.goal.name ?? ''}" and its contribution history? Linked account transfers will remain in your transaction history.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onCancel={() => setDeletingTarget(null)}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.base,
  },
  actionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
    gap: Spacing.md,
  },
  goalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  goalTitleWrap: {
    flex: 1,
    gap: 2,
  },
  track: {
    height: 10,
    borderRadius: Radii.pill,
    overflow: 'hidden',
    marginVertical: Spacing.sm,
  },
  fill: {
    height: '100%',
    borderRadius: Radii.pill,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  contribBox: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  transferOption: {
    gap: Spacing.sm,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  checkboxLabel: {
    flex: 1,
  },
  transferPickers: {
    gap: Spacing.xs,
  },
  contribActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  contribBtn: {
    flex: 1,
  },
  itemActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.lg,
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
  },
  textBtn: {
    paddingVertical: Spacing.xxs,
  },
});
