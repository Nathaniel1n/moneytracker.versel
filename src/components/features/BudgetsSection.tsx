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
  computeBudgetProgressList,
  computeMonthlyBudgetTotals,
  formatMonthKey,
  formatMonthLabel,
  shiftMonthKey,
  type BudgetProgressItem,
} from '@/finance/budgets';
import { getCurrencyDecimals } from '@/finance/currency';
import { minorUnitsToMajorString, parseMajorToMinorUnits } from '@/finance/money';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import type { Budget } from '@/types/finance';
import { formatMinorUnits } from '@/utils/format';

/**
 * Monthly category budget management, progress indicators, and overspend alerts.
 */
export function BudgetsSection() {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const { categories, transactions, budgets, saveBudget, editBudget, removeBudget } = useFinance();

  const defaultCurrency = profile?.preferredCurrency ?? DEFAULT_CURRENCY_CODE;
  const [monthKey, setMonthKey] = useState(() => formatMonthKey());
  const [showForm, setShowForm] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [limitText, setLimitText] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [limitError, setLimitError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState<BudgetProgressItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.categoryType === 'expense'),
    [categories],
  );

  const effectiveCategoryId = useMemo(() => {
    if (editingBudget) return editingBudget.categoryId;
    if (expenseCategories.some((c) => c.id === selectedCategoryId)) {
      return selectedCategoryId;
    }
    return expenseCategories[0]?.id ?? '';
  }, [editingBudget, expenseCategories, selectedCategoryId]);

  const progressItems = useMemo(
    () => computeBudgetProgressList(budgets, transactions, categories, monthKey),
    [budgets, transactions, categories, monthKey],
  );

  const totals = useMemo(
    () => computeMonthlyBudgetTotals(progressItems, monthKey, defaultCurrency),
    [progressItems, monthKey, defaultCurrency],
  );

  function openCreate() {
    setEditingBudget(null);
    setSelectedCategoryId(expenseCategories[0]?.id ?? '');
    setLimitText('');
    setCurrency(defaultCurrency);
    setLimitError(undefined);
    setFormError(undefined);
    setShowForm(true);
  }

  function openEdit(item: BudgetProgressItem) {
    setEditingBudget(item.budget);
    setSelectedCategoryId(item.budget.categoryId);
    setLimitText(
      minorUnitsToMajorString(
        item.budget.limitMinor,
        getCurrencyDecimals(item.budget.currency),
      ),
    );
    setCurrency(item.budget.currency);
    setLimitError(undefined);
    setFormError(undefined);
    setShowForm(true);
  }

  async function handleSave() {
    setFormError(undefined);
    const decimals = getCurrencyDecimals(currency);
    const parsedLimit = parseMajorToMinorUnits(limitText, decimals);
    setLimitError(
      parsedLimit === null ? 'Enter a monthly budget limit greater than zero.' : undefined,
    );

    if (parsedLimit === null) return;
    if (!effectiveCategoryId) {
      setFormError('Select an expense category.');
      return;
    }

    setSaving(true);
    try {
      const result = editingBudget
        ? await editBudget(editingBudget.id, parsedLimit, currency)
        : await saveBudget({
            categoryId: effectiveCategoryId,
            monthKey,
            limitMinor: parsedLimit,
            currency,
          });

      if (!result.ok) {
        setFormError(result.error ?? 'Unable to save budget.');
        return;
      }

      setShowForm(false);
      setEditingBudget(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingTarget) return;
    setDeleting(true);
    try {
      const result = await removeBudget(deletingTarget.budget.id);
      if (!result.ok) {
        setFormError(result.error ?? 'Unable to delete budget.');
      }
    } finally {
      setDeleting(false);
      setDeletingTarget(null);
    }
  }

  return (
    <View style={styles.container}>
      <Card padding="md">
        <View style={styles.monthBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            onPress={() => setMonthKey((prev) => shiftMonthKey(prev, -1))}
            style={[styles.monthArrow, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </Pressable>
          <View style={styles.monthLabelWrap}>
            <AppText variant="subheading">{formatMonthLabel(monthKey)}</AppText>
            <AppText variant="caption" color="textSecondary">
              Monthly Spending Limits
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            onPress={() => setMonthKey((prev) => shiftMonthKey(prev, 1))}
            style={[styles.monthArrow, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="chevron-forward" size={18} color={colors.text} />
          </Pressable>
        </View>
      </Card>

      {formError ? <ErrorBanner title="Budget error" message={formError} /> : null}

      <View style={styles.actionHeader}>
        <AppText variant="heading">Overview ({defaultCurrency})</AppText>
        <Button
          label={showForm ? 'Close' : 'Set Budget'}
          icon={showForm ? 'close-outline' : 'add-outline'}
          onPress={() => (showForm ? setShowForm(false) : openCreate())}
        />
      </View>

      {showForm ? (
        <Card padding="lg">
          <View style={styles.formStack}>
            <AppText variant="heading">
              {editingBudget ? 'Edit Category Budget' : 'New Monthly Category Budget'}
            </AppText>

            {!editingBudget ? (
              <View style={styles.fieldGroup}>
                <AppText variant="label" color="textSecondary">
                  EXPENSE CATEGORY
                </AppText>
                <View style={styles.pillWrap}>
                  {expenseCategories.map((cat) => {
                    const selected = effectiveCategoryId === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setSelectedCategoryId(cat.id)}
                        style={[
                          styles.pill,
                          {
                            backgroundColor: selected ? colors.primary : colors.surfaceMuted,
                            borderColor: selected ? colors.primary : colors.border,
                          },
                        ]}>
                        <Ionicons
                          name={cat.icon as keyof typeof Ionicons.glyphMap}
                          size={14}
                          color={selected ? colors.onPrimary : cat.color ?? colors.textSecondary}
                        />
                        <AppText
                          variant="caption"
                          style={{
                            color: selected ? colors.onPrimary : colors.text,
                            fontWeight: selected ? '700' : '500',
                          }}>
                          {cat.name}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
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
              label={`Monthly Limit (${currency})`}
              value={limitText}
              onChangeText={(value) => {
                setLimitText(value);
                if (limitError) setLimitError(undefined);
              }}
              error={limitError}
              placeholder="1000.00"
              keyboardType="decimal-pad"
              leftIcon="pie-chart-outline"
              editable={!saving}
            />

            <Button
              label={editingBudget ? 'Update Budget' : 'Save Budget'}
              onPress={() => {
                void handleSave();
              }}
              loading={saving}
              fullWidth
            />
          </View>
        </Card>
      ) : null}

      {progressItems.length === 0 ? (
        <EmptyState
          icon="pie-chart-outline"
          title={`No budgets for ${formatMonthLabel(monthKey)}`}
          description="Set monthly spending limits by category to track remaining amounts and receive alerts before overspending."
          actionLabel="Create Monthly Budget"
          actionIcon="add-outline"
          onAction={openCreate}
        />
      ) : (
        <>
          <Card padding="lg">
            <View style={styles.summaryTop}>
              <View>
                <AppText variant="caption" color="textSecondary">
                  Total Budget Limit
                </AppText>
                <AppText variant="title" tabularNums>
                  {formatMinorUnits(totals.totalLimitMinor, totals.currency)}
                </AppText>
              </View>
              <Badge
                label={`${totals.percentageUsed}% Used`}
                tone={
                  totals.exceededCount > 0
                    ? 'expense'
                    : totals.warningCount > 0
                      ? 'warning'
                      : 'primary'
                }
              />
            </View>

            <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.min(100, Math.max(0, totals.percentageUsed))}%`,
                    backgroundColor:
                      totals.percentageUsed >= 100
                        ? colors.danger
                        : totals.percentageUsed >= 80
                          ? colors.warning
                          : colors.primary,
                  },
                ]}
              />
            </View>

            <View style={styles.summaryStatsRow}>
              <AppText variant="caption" tabularNums color="textSecondary">
                Spent: {formatMinorUnits(totals.totalSpentMinor, totals.currency)}
              </AppText>
              <AppText
                variant="caption"
                tabularNums
                style={{
                  color: totals.totalRemainingMinor < 0 ? colors.danger : colors.income,
                  fontWeight: '600',
                }}>
                {totals.totalRemainingMinor < 0
                  ? `Over by ${formatMinorUnits(
                      Math.abs(totals.totalRemainingMinor),
                      totals.currency,
                    )}`
                  : `Remaining: ${formatMinorUnits(totals.totalRemainingMinor, totals.currency)}`}
              </AppText>
            </View>
          </Card>

          <View style={styles.listStack}>
            {progressItems.map((item) => {
              const barColor =
                item.status === 'exceeded'
                  ? colors.danger
                  : item.status === 'warning'
                    ? colors.warning
                    : item.categoryColor;

              const statusBadge =
                item.status === 'exceeded'
                  ? { label: 'Exceeded', tone: 'expense' as const }
                  : item.status === 'warning'
                    ? { label: 'Approaching Limit', tone: 'warning' as const }
                    : { label: 'On Track', tone: 'income' as const };

              return (
                <Card key={item.budget.id} padding="base">
                  <View style={styles.itemHeader}>
                    <View style={styles.itemCatRow}>
                      <View style={[styles.catIcon, { backgroundColor: colors.surfaceMuted }]}>
                        <Ionicons
                          name={item.categoryIcon as keyof typeof Ionicons.glyphMap}
                          size={18}
                          color={item.categoryColor}
                        />
                      </View>
                      <View>
                        <AppText variant="subheading">{item.categoryName}</AppText>
                        <AppText variant="caption" tabularNums color="textSecondary">
                          Budget: {formatMinorUnits(item.budget.limitMinor, item.budget.currency)}
                        </AppText>
                      </View>
                    </View>
                    <Badge label={statusBadge.label} tone={statusBadge.tone} />
                  </View>

                  <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
                    <View
                      style={[
                        styles.fill,
                        {
                          width: `${Math.min(100, Math.max(0, item.percentageUsed))}%`,
                          backgroundColor: barColor,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.itemStats}>
                    <AppText variant="caption" tabularNums color="textSecondary">
                      Spent: {formatMinorUnits(item.spentMinor, item.budget.currency)} (
                      {item.percentageUsed}%)
                    </AppText>
                    <AppText
                      variant="caption"
                      tabularNums
                      style={{
                        color: item.remainingMinor < 0 ? colors.danger : colors.text,
                        fontWeight: '600',
                      }}>
                      {item.remainingMinor < 0
                        ? `Over by ${formatMinorUnits(
                            Math.abs(item.remainingMinor),
                            item.budget.currency,
                          )}`
                        : `Remaining: ${formatMinorUnits(
                            item.remainingMinor,
                            item.budget.currency,
                          )}`}
                    </AppText>
                  </View>

                  {item.unconvertedCurrencies.length > 0 ? (
                    <AppText variant="caption" color="warning" style={styles.unconvertedNote}>
                      Excludes {item.unconvertedCurrencies.join(', ')} expense(s) without a{' '}
                      {item.budget.currency} conversion snapshot.
                    </AppText>
                  ) : null}

                  <View style={[styles.itemActions, { borderTopColor: colors.border }]}>
                    <Pressable onPress={() => openEdit(item)} style={styles.textBtn}>
                      <AppText variant="caption" style={{ color: colors.primary, fontWeight: '600' }}>
                        Edit Limit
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
        </>
      )}

      <ConfirmDialog
        visible={deletingTarget !== null}
        title="Delete budget?"
        message={`Remove the ${formatMonthLabel(monthKey)} budget for "${
          deletingTarget?.categoryName ?? ''
        }"?`}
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
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthArrow: {
    width: Layout.minTouchTarget - 6,
    height: Layout.minTouchTarget - 6,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabelWrap: {
    alignItems: 'center',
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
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
  summaryStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  listStack: {
    gap: Spacing.md,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  itemCatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  catIcon: {
    width: 38,
    height: 38,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  unconvertedNote: {
    marginTop: Spacing.xs,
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
