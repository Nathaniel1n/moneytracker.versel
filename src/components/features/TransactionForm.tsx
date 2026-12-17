import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AccountLogo,
  AppText,
  AppTextInput,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
} from '@/components/ui';
import { DEFAULT_CURRENCY_CODE } from '@/constants/app';
import {
  buildExchangeRateSnapshot,
  convertMinorUnitsWithRate,
  getCurrencyDecimals,
  validateExchangeRate,
} from '@/finance/currency';
import { minorUnitsToMajorString, parseMajorToMinorUnits } from '@/finance/money';
import {
  combineDateAndTimeToIso,
  formatLocalIsoDate,
  formatLocalTimeHm,
} from '@/finance/periods';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import type {
  Account,
  Category,
  SaveTransactionInput,
  Transaction,
  TransactionClassification,
  TransactionType,
} from '@/types/finance';
import type { FinancialGroup } from '@/types/groups';
import { validateIsoDate, validateRequiredText } from '@/utils/validation';

export interface TransactionFormProps {
  accounts: Account[];
  categories: Category[];
  groups?: FinancialGroup[];
  reportingCurrency: string;
  initialTransaction?: Transaction;
  defaultGroupId?: string | null;
  submitLabel: string;
  onSubmit: (input: SaveTransactionInput) => Promise<{ ok: boolean; error?: string }>;
  onCancel?: () => void;
}

const TYPE_OPTIONS: readonly { key: TransactionType; label: string }[] = [
  { key: 'expense', label: 'Expense' },
  { key: 'income', label: 'Income' },
  { key: 'transfer', label: 'Transfer' },
];

const CLASSIFICATIONS_BY_TYPE: Record<
  TransactionType,
  readonly { key: TransactionClassification; label: string }[]
> = {
  expense: [
    { key: 'standard', label: 'Standard' },
    { key: 'loan_repayment', label: 'Loan Repayment' },
    { key: 'savings_transfer', label: 'Savings Transfer' },
  ],
  income: [
    { key: 'standard', label: 'Standard' },
    { key: 'refund', label: 'Refund' },
    { key: 'borrowed', label: 'Borrowed' },
  ],
  transfer: [
    { key: 'standard', label: 'Account Transfer' },
    { key: 'savings_transfer', label: 'Savings Transfer' },
  ],
};

function isValidTimeHm(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

/**
 * Reusable transaction creation and editing form enforcing MoneyTrack financial rules.
 */
export function TransactionForm({
  accounts,
  categories,
  groups = [],
  reportingCurrency,
  initialTransaction,
  defaultGroupId = null,
  submitLabel,
  onSubmit,
  onCancel,
}: TransactionFormProps) {
  const { colors } = useAppTheme();
  const router = useRouter();

  const activeAccounts = useMemo(
    () =>
      accounts.filter(
        (acc) =>
          !acc.isArchived ||
          acc.id === initialTransaction?.accountId ||
          acc.id === initialTransaction?.transferAccountId,
      ),
    [accounts, initialTransaction],
  );

  const initialDate = initialTransaction
    ? new Date(initialTransaction.occurredAt)
    : new Date();

  const [transactionType, setTransactionType] = useState<TransactionType>(
    initialTransaction?.transactionType ?? 'expense',
  );
  const [classification, setClassification] = useState<TransactionClassification>(
    initialTransaction?.classification ?? 'standard',
  );
  const [title, setTitle] = useState(initialTransaction?.title ?? '');
  const [amountText, setAmountText] = useState(
    initialTransaction ? minorUnitsToMajorString(initialTransaction.amountMinor) : '',
  );
  const [accountId, setAccountId] = useState(
    initialTransaction?.accountId ?? activeAccounts[0]?.id ?? '',
  );
  const [transferAccountId, setTransferAccountId] = useState(
    initialTransaction?.transferAccountId ??
      activeAccounts.find((acc) => acc.id !== (initialTransaction?.accountId ?? activeAccounts[0]?.id))
        ?.id ??
      '',
  );
  const [categoryId, setCategoryId] = useState(initialTransaction?.categoryId ?? '');
  const [dateText, setDateText] = useState(formatLocalIsoDate(initialDate));
  const [timeText, setTimeText] = useState(formatLocalTimeHm(initialDate));
  const [notes, setNotes] = useState(initialTransaction?.notes ?? '');
  const [receiptUrl, setReceiptUrl] = useState(initialTransaction?.receiptUrl ?? '');
  const [groupId, setGroupId] = useState<string | null>(
    initialTransaction?.groupId ?? defaultGroupId ?? null,
  );
  const [exchangeRateText, setExchangeRateText] = useState(() => {
    if (
      initialTransaction &&
      initialTransaction.currency !== initialTransaction.reportingCurrency
    ) {
      return initialTransaction.exchangeRate;
    }
    return '';
  });
  const [transferRateText, setTransferRateText] = useState(() => {
    if (
      initialTransaction?.transactionType === 'transfer' &&
      initialTransaction.transferExchangeRate
    ) {
      return initialTransaction.transferExchangeRate;
    }
    return '';
  });
  const [principalText, setPrincipalText] = useState(
    initialTransaction?.principalMinor !== null && initialTransaction?.principalMinor !== undefined
      ? minorUnitsToMajorString(initialTransaction.principalMinor)
      : '',
  );
  const [interestText, setInterestText] = useState(
    initialTransaction?.interestMinor !== null && initialTransaction?.interestMinor !== undefined
      ? minorUnitsToMajorString(initialTransaction.interestMinor)
      : '',
  );

  const [titleError, setTitleError] = useState<string | undefined>();
  const [amountError, setAmountError] = useState<string | undefined>();
  const [dateError, setDateError] = useState<string | undefined>();
  const [timeError, setTimeError] = useState<string | undefined>();
  const [exchangeRateError, setExchangeRateError] = useState<string | undefined>();
  const [transferRateError, setTransferRateError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const filteredCategories = useMemo(() => {
    if (transactionType === 'transfer') return [];
    return categories.filter((cat) => cat.categoryType === transactionType);
  }, [categories, transactionType]);

  const effectiveCategoryId = useMemo(() => {
    if (transactionType === 'transfer') return null;
    if (filteredCategories.some((cat) => cat.id === categoryId)) {
      return categoryId;
    }
    return filteredCategories[0]?.id ?? null;
  }, [transactionType, filteredCategories, categoryId]);

  const selectedAccount = activeAccounts.find((acc) => acc.id === accountId);
  const effectiveCurrency = selectedAccount?.currency ?? reportingCurrency ?? DEFAULT_CURRENCY_CODE;
  const effectiveDecimals = getCurrencyDecimals(effectiveCurrency);
  const needsReportingRate =
    transactionType !== 'transfer' && effectiveCurrency !== reportingCurrency;

  const destinationCandidates = useMemo(
    () => activeAccounts.filter((acc) => acc.id !== accountId),
    [activeAccounts, accountId],
  );

  const effectiveTransferAccountId = useMemo(() => {
    if (transactionType !== 'transfer') return null;
    if (destinationCandidates.some((acc) => acc.id === transferAccountId)) {
      return transferAccountId;
    }
    return destinationCandidates[0]?.id ?? null;
  }, [transactionType, destinationCandidates, transferAccountId]);

  const destinationAccount = activeAccounts.find(
    (acc) => acc.id === effectiveTransferAccountId,
  );
  const needsTransferRate =
    transactionType === 'transfer' &&
    destinationAccount !== undefined &&
    destinationAccount.currency !== effectiveCurrency;

  const reportingPreviewMinor = useMemo(() => {
    if (!needsReportingRate) return null;
    const minor = parseMajorToMinorUnits(amountText, effectiveDecimals);
    if (minor === null) return null;
    const check = validateExchangeRate(exchangeRateText);
    if (!check.valid || !check.normalized) return null;
    try {
      return convertMinorUnitsWithRate(
        minor,
        effectiveCurrency,
        reportingCurrency,
        check.normalized,
      );
    } catch {
      return null;
    }
  }, [
    needsReportingRate,
    amountText,
    effectiveDecimals,
    exchangeRateText,
    effectiveCurrency,
    reportingCurrency,
  ]);

  const transferPreviewMinor = useMemo(() => {
    if (!needsTransferRate || !destinationAccount) return null;
    const minor = parseMajorToMinorUnits(amountText, effectiveDecimals);
    if (minor === null) return null;
    const check = validateExchangeRate(transferRateText);
    if (!check.valid || !check.normalized) return null;
    try {
      return convertMinorUnitsWithRate(
        minor,
        effectiveCurrency,
        destinationAccount.currency,
        check.normalized,
      );
    } catch {
      return null;
    }
  }, [
    needsTransferRate,
    destinationAccount,
    amountText,
    effectiveDecimals,
    transferRateText,
    effectiveCurrency,
  ]);

  function handleSelectType(nextType: TransactionType) {
    setTransactionType(nextType);
    const allowed = CLASSIFICATIONS_BY_TYPE[nextType];
    if (!allowed.some((opt) => opt.key === classification)) {
      setClassification('standard');
    }
  }

  async function handleSubmit() {
    setFormError(undefined);

    const titleCheck = validateRequiredText(title, 'Transaction title', 120);
    setTitleError(titleCheck.error);

    const parsedAmount = parseMajorToMinorUnits(amountText, effectiveDecimals);
    setAmountError(
      parsedAmount === null
        ? `Enter a valid amount greater than zero (up to ${effectiveDecimals} decimals).`
        : undefined,
    );

    const dateCheck = validateIsoDate(dateText);
    setDateError(dateCheck.error);

    const validTime = isValidTimeHm(timeText);
    setTimeError(validTime ? undefined : 'Time must be in HH:MM (24-hour) format.');

    let normalizedReportingRate = '1';
    if (needsReportingRate) {
      const rateCheck = validateExchangeRate(exchangeRateText);
      setExchangeRateError(rateCheck.error);
      if (!rateCheck.valid || !rateCheck.normalized) {
        return;
      }
      normalizedReportingRate = rateCheck.normalized;
    } else {
      setExchangeRateError(undefined);
    }

    let normalizedTransferRate: string | null = null;
    let destinationAmountMinor: number | null = null;
    if (needsTransferRate && destinationAccount) {
      const trRateCheck = validateExchangeRate(transferRateText);
      setTransferRateError(trRateCheck.error);
      if (!trRateCheck.valid || !trRateCheck.normalized) {
        return;
      }
      normalizedTransferRate = trRateCheck.normalized;
    } else {
      setTransferRateError(undefined);
    }

    if (!titleCheck.valid || parsedAmount === null || !dateCheck.valid || !validTime) {
      return;
    }

    if (!selectedAccount) {
      setFormError('Select an account before saving.');
      return;
    }

    if (transactionType === 'transfer') {
      if (!effectiveTransferAccountId || effectiveTransferAccountId === selectedAccount.id) {
        setFormError('Transfers require a different source and destination account.');
        return;
      }
      if (needsTransferRate && destinationAccount && normalizedTransferRate) {
        destinationAmountMinor = convertMinorUnitsWithRate(
          parsedAmount,
          effectiveCurrency,
          destinationAccount.currency,
          normalizedTransferRate,
        );
        if (destinationAmountMinor <= 0) {
          setTransferRateError('Converted destination amount must be greater than zero.');
          return;
        }
      }
    } else if (!effectiveCategoryId) {
      setFormError('Select a category before saving.');
      return;
    }

    let principalMinor: number | null = null;
    let interestMinor: number | null = null;

    if (classification === 'loan_repayment') {
      if (principalText.trim().length > 0) {
        principalMinor = parseMajorToMinorUnits(principalText, 2, { allowZero: true });
        if (principalMinor === null) {
          setFormError('Principal portion must be a valid non-negative amount.');
          return;
        }
      }
      if (interestText.trim().length > 0) {
        interestMinor = parseMajorToMinorUnits(interestText, 2, { allowZero: true });
        if (interestMinor === null) {
          setFormError('Interest portion must be a valid non-negative amount.');
          return;
        }
      }
      if ((principalMinor ?? 0) + (interestMinor ?? 0) > parsedAmount) {
        setFormError('Principal plus interest cannot exceed the total payment amount.');
        return;
      }
    }

    // Preserve historical rate snapshot timestamp if rate and currencies did not change on edit
    const preserveExistingSnapshot =
      initialTransaction !== undefined &&
      initialTransaction.currency === effectiveCurrency &&
      initialTransaction.reportingCurrency === reportingCurrency &&
      initialTransaction.exchangeRate === normalizedReportingRate;

    const snapshot = buildExchangeRateSnapshot({
      amountMinor: parsedAmount,
      sourceCurrency: effectiveCurrency,
      reportingCurrency:
        transactionType === 'transfer' ? effectiveCurrency : reportingCurrency,
      exchangeRate: normalizedReportingRate,
      exchangeRateAt: preserveExistingSnapshot
        ? initialTransaction.exchangeRateAt
        : new Date().toISOString(),
    });

    setSubmitting(true);
    try {
      const result = await onSubmit({
        title: title.trim(),
        notes: notes.trim() || null,
        transactionType,
        classification,
        amountMinor: parsedAmount,
        currency: effectiveCurrency,
        reportingCurrency: snapshot.reportingCurrency,
        exchangeRate: snapshot.exchangeRate,
        convertedAmountMinor: snapshot.convertedAmountMinor,
        exchangeRateAt: snapshot.exchangeRateAt,
        accountId: selectedAccount.id,
        transferAccountId: effectiveTransferAccountId,
        categoryId: effectiveCategoryId,
        groupId: transactionType === 'transfer' ? null : groupId,
        principalMinor,
        interestMinor,
        receiptUrl: receiptUrl.trim() || null,
        destinationAmountMinor,
        destinationCurrency:
          transactionType === 'transfer' && destinationAccount
            ? destinationAccount.currency
            : null,
        transferExchangeRate: normalizedTransferRate,
        occurredAt: combineDateAndTimeToIso(dateText.trim(), timeText.trim()),
      });

      if (!result.ok) {
        setFormError(result.error ?? 'Unable to save transaction.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (activeAccounts.length === 0) {
    return (
      <EmptyState
        icon="wallet-outline"
        title="Create an account first"
        description="Every transaction belongs to an account (Cash, Bank, Mobile Money, or Savings). Add your first account to start recording."
        actionLabel="Create Account"
        actionIcon="add-circle-outline"
        onAction={() => router.push('/accounts')}
      />
    );
  }

  const classificationOptions = CLASSIFICATIONS_BY_TYPE[transactionType];

  return (
    <View style={styles.formContainer}>
      {formError ? <ErrorBanner title="Cannot save transaction" message={formError} /> : null}

      <View
        style={[
          styles.typeBar,
          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
        ]}>
        {TYPE_OPTIONS.map((opt) => {
          const selected = transactionType === opt.key;
          return (
            <Pressable
              key={opt.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => handleSelectType(opt.key)}
              style={[
                styles.typeSegment,
                selected && {
                  backgroundColor: colors.surface,
                  borderColor: colors.borderStrong,
                },
              ]}>
              <AppText
                variant="bodyMedium"
                style={{
                  color: selected ? colors.text : colors.textSecondary,
                  fontWeight: selected ? '700' : '500',
                }}>
                {opt.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <Card padding="base">
        <View style={styles.sectionStack}>
          <AppTextInput
            label="Title"
            value={title}
            onChangeText={(value) => {
              setTitle(value);
              if (titleError) setTitleError(undefined);
            }}
            error={titleError}
            placeholder={
              transactionType === 'transfer'
                ? 'e.g. Move cash to savings'
                : transactionType === 'income'
                  ? 'e.g. Monthly salary'
                  : 'e.g. Market groceries'
            }
            leftIcon="create-outline"
            editable={!submitting}
          />

          <View style={styles.amountRow}>
            <View style={styles.amountInputWrap}>
              <AppTextInput
                label={`Amount (${effectiveCurrency})`}
                value={amountText}
                onChangeText={(value) => {
                  setAmountText(value);
                  if (amountError) setAmountError(undefined);
                }}
                error={amountError}
                placeholder="0.00"
                keyboardType="decimal-pad"
                leftIcon="cash-outline"
                editable={!submitting}
              />
            </View>
            <View style={styles.currencyBadgeWrap}>
              <Badge label={effectiveCurrency} tone="primary" />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <AppText variant="label" color="textSecondary">
                {transactionType === 'transfer' ? 'SOURCE ACCOUNT' : 'ACCOUNT'}
              </AppText>
              <Pressable onPress={() => router.push('/accounts')}>
                <AppText variant="caption" style={{ color: colors.primary, fontWeight: '600' }}>
                  Manage
                </AppText>
              </Pressable>
            </View>
            <View style={styles.pillWrap}>
              {activeAccounts.map((acc) => {
                const selected = acc.id === selectedAccount?.id;
                return (
                  <Pressable
                    key={acc.id}
                    onPress={() => setAccountId(acc.id)}
                    style={[
                      styles.choicePill,
                      styles.iconPill,
                      {
                        backgroundColor: selected ? colors.primary : colors.surfaceMuted,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}>
                    <AccountLogo
                      accountType={acc.accountType}
                      institutionCode={acc.institutionCode}
                      institutionName={acc.institutionName}
                      logoUrl={acc.logoUrl}
                      size={18}
                    />
                    <AppText
                      variant="caption"
                      style={{
                        color: selected ? colors.onPrimary : colors.text,
                        fontWeight: selected ? '700' : '500',
                      }}>
                      {acc.name} ({acc.currency})
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {transactionType === 'transfer' ? (
            <View style={styles.fieldGroup}>
              <AppText variant="label" color="textSecondary">
                DESTINATION ACCOUNT
              </AppText>
              {destinationCandidates.length === 0 ? (
                <ErrorBanner
                  title="Second account needed"
                  message="Create a second account to record transfers between accounts."
                />
              ) : (
                <View style={styles.pillWrap}>
                  {destinationCandidates.map((acc) => {
                    const selected = acc.id === effectiveTransferAccountId;
                    return (
                      <Pressable
                        key={acc.id}
                        onPress={() => setTransferAccountId(acc.id)}
                        style={[
                          styles.choicePill,
                          styles.iconPill,
                          {
                            backgroundColor: selected ? colors.transfer : colors.surfaceMuted,
                            borderColor: selected ? colors.transfer : colors.border,
                          },
                        ]}>
                        <AccountLogo
                          accountType={acc.accountType}
                          institutionCode={acc.institutionCode}
                          institutionName={acc.institutionName}
                          logoUrl={acc.logoUrl}
                          size={18}
                        />
                        <AppText
                          variant="caption"
                          style={{
                            color: selected ? '#FFFFFF' : colors.text,
                            fontWeight: selected ? '700' : '500',
                          }}>
                          {acc.name} ({acc.currency})
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          ) : (
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <AppText variant="label" color="textSecondary">
                  CATEGORY
                </AppText>
                <Pressable onPress={() => router.push('/categories')}>
                  <AppText variant="caption" style={{ color: colors.primary, fontWeight: '600' }}>
                    Manage
                  </AppText>
                </Pressable>
              </View>
              <View style={styles.pillWrap}>
                {filteredCategories.map((cat) => {
                  const selected = cat.id === effectiveCategoryId;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setCategoryId(cat.id)}
                      style={[
                        styles.choicePill,
                        styles.iconPill,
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
          )}

          {needsReportingRate ? (
            <View
              style={[
                styles.rateCard,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
              ]}>
              <AppText variant="label" color="textSecondary">
                EXCHANGE RATE SNAPSHOT ({effectiveCurrency} → {reportingCurrency})
              </AppText>
              <AppTextInput
                label={`1 ${effectiveCurrency} = ? ${reportingCurrency}`}
                value={exchangeRateText}
                onChangeText={(value) => {
                  setExchangeRateText(value);
                  if (exchangeRateError) setExchangeRateError(undefined);
                }}
                error={exchangeRateError}
                placeholder="e.g. 15.50"
                keyboardType="decimal-pad"
                leftIcon="swap-vertical-outline"
                editable={!submitting}
              />
              <AppText variant="caption" color="textSecondary">
                {reportingPreviewMinor !== null
                  ? `Converted reporting amount: ${reportingCurrency} ${minorUnitsToMajorString(
                      reportingPreviewMinor,
                      getCurrencyDecimals(reportingCurrency),
                    )}`
                  : 'Enter a manual exchange rate; MoneyTrack never invents rates.'}
              </AppText>
            </View>
          ) : null}

          {needsTransferRate && destinationAccount ? (
            <View
              style={[
                styles.rateCard,
                { backgroundColor: colors.transferSoft, borderColor: colors.transfer },
              ]}>
              <AppText variant="label" style={{ color: colors.transfer }}>
                CROSS-CURRENCY TRANSFER ({effectiveCurrency} → {destinationAccount.currency})
              </AppText>
              <AppTextInput
                label={`1 ${effectiveCurrency} = ? ${destinationAccount.currency}`}
                value={transferRateText}
                onChangeText={(value) => {
                  setTransferRateText(value);
                  if (transferRateError) setTransferRateError(undefined);
                }}
                error={transferRateError}
                placeholder="e.g. 15.50"
                keyboardType="decimal-pad"
                leftIcon="swap-horizontal-outline"
                editable={!submitting}
              />
              <AppText variant="caption" color="textSecondary">
                {transferPreviewMinor !== null
                  ? `${destinationAccount.name} receives: ${destinationAccount.currency} ${minorUnitsToMajorString(
                      transferPreviewMinor,
                      getCurrencyDecimals(destinationAccount.currency),
                    )}`
                  : 'Enter the exact conversion rate applied to this transfer.'}
              </AppText>
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <AppText variant="label" color="textSecondary">
              CLASSIFICATION
            </AppText>
            <View style={styles.pillWrap}>
              {classificationOptions.map((opt) => {
                const selected = classification === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => setClassification(opt.key)}
                    style={[
                      styles.choicePill,
                      {
                        backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}>
                    <AppText
                      variant="caption"
                      style={{
                        color: selected ? colors.primary : colors.textSecondary,
                        fontWeight: selected ? '700' : '500',
                      }}>
                      {opt.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {classification === 'loan_repayment' ? (
            <View style={styles.splitRow}>
              <View style={styles.halfCol}>
                <AppTextInput
                  label="Principal (optional)"
                  value={principalText}
                  onChangeText={setPrincipalText}
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  editable={!submitting}
                />
              </View>
              <View style={styles.halfCol}>
                <AppTextInput
                  label="Interest (optional)"
                  value={interestText}
                  onChangeText={setInterestText}
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  editable={!submitting}
                />
              </View>
            </View>
          ) : null}

          <View style={styles.splitRow}>
            <View style={styles.halfCol}>
              <AppTextInput
                label="Date (YYYY-MM-DD)"
                value={dateText}
                onChangeText={(value) => {
                  setDateText(value);
                  if (dateError) setDateError(undefined);
                }}
                error={dateError}
                placeholder="2026-12-14"
                leftIcon="calendar-outline"
                editable={!submitting}
              />
            </View>
            <View style={styles.halfCol}>
              <AppTextInput
                label="Time (HH:MM)"
                value={timeText}
                onChangeText={(value) => {
                  setTimeText(value);
                  if (timeError) setTimeError(undefined);
                }}
                error={timeError}
                placeholder="14:30"
                leftIcon="time-outline"
                editable={!submitting}
              />
            </View>
          </View>

          <AppTextInput
            label="Notes (optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Add context or description"
            multiline
            leftIcon="document-text-outline"
            editable={!submitting}
          />

          <AppTextInput
            label="Receipt Reference / Link (optional)"
            value={receiptUrl}
            onChangeText={setReceiptUrl}
            placeholder="Receipt ID or link"
            autoCapitalize="none"
            leftIcon="attach-outline"
            editable={!submitting}
          />

          {transactionType !== 'transfer' && groups.length > 0 ? (
            <View style={styles.fieldGroup}>
              <AppText variant="label" color="textSecondary">
                VISIBILITY / SHARED GROUP
              </AppText>
              <View style={styles.pillWrap}>
                <Pressable
                  onPress={() => setGroupId(null)}
                  style={[
                    styles.choicePill,
                    styles.iconPill,
                    {
                      backgroundColor: groupId === null ? colors.primarySoft : colors.surfaceMuted,
                      borderColor: groupId === null ? colors.primary : colors.border,
                    },
                  ]}>
                  <Ionicons
                    name="lock-closed-outline"
                    size={14}
                    color={groupId === null ? colors.primary : colors.textSecondary}
                  />
                  <AppText
                    variant="caption"
                    style={{
                      color: groupId === null ? colors.primary : colors.text,
                      fontWeight: groupId === null ? '700' : '500',
                    }}>
                    Private (Only Me)
                  </AppText>
                </Pressable>
                {groups.map((grp) => {
                  const selected = groupId === grp.id;
                  return (
                    <Pressable
                      key={grp.id}
                      onPress={() => setGroupId(grp.id)}
                      style={[
                        styles.choicePill,
                        styles.iconPill,
                        {
                          backgroundColor: selected ? colors.primary : colors.surfaceMuted,
                          borderColor: selected ? colors.primary : colors.border,
                        },
                      ]}>
                      <Ionicons
                        name="people-outline"
                        size={14}
                        color={selected ? colors.onPrimary : colors.textSecondary}
                      />
                      <AppText
                        variant="caption"
                        style={{
                          color: selected ? colors.onPrimary : colors.text,
                          fontWeight: selected ? '700' : '500',
                        }}>
                        {grp.name}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>
      </Card>

      <View style={styles.actions}>
        {onCancel ? (
          <Button
            label="Cancel"
            variant="outline"
            onPress={onCancel}
            disabled={submitting}
            style={styles.actionBtn}
          />
        ) : null}
        <Button
          label={submitLabel}
          onPress={() => {
            void handleSubmit();
          }}
          loading={submitting}
          style={styles.actionBtn}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  formContainer: {
    gap: Spacing.base,
  },
  typeBar: {
    flexDirection: 'row',
    padding: Spacing.xs,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  typeSegment: {
    flex: 1,
    minHeight: Layout.minTouchTarget - 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  sectionStack: {
    gap: Spacing.md,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
  },
  amountInputWrap: {
    flex: 1,
  },
  currencyBadgeWrap: {
    paddingBottom: Spacing.sm,
  },
  fieldGroup: {
    gap: Spacing.xs,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  choicePill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  iconPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  rateCard: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  splitRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  halfCol: {
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  actionBtn: {
    flex: 1,
  },
});
