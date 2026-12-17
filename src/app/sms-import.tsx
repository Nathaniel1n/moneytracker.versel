import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import {
  AccountLogo,
  AppText,
  AppTextInput,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  ScreenContainer,
} from '@/components/ui';
import { DEFAULT_CURRENCY_CODE } from '@/constants/app';
import { useAuth } from '@/features/auth/AuthContext';
import { useFinance } from '@/features/finance/FinanceContext';
import {
  buildSmsReceiptTag,
  formatSmsDateLabel,
  isDuplicateSmsTransaction,
  matchAccountForSms,
  matchCategoryForSms,
  parseMultipleSmsAlerts,
  type ParsedSmsTransaction,
} from '@/finance/smsParser';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import { formatMinorUnits } from '@/utils/format';

/**
 * Bank & Mobile Money SMS Alert Importer with iPhone Apple Shortcuts deep-link support
 * (`moneytrack://sms-import?text=...`).
 */
export default function SmsImportScreen() {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const { accounts, categories, transactions, addTransaction } = useFinance();
  const router = useRouter();
  const params = useLocalSearchParams<{ text?: string }>();

  const defaultCurrency = profile?.preferredCurrency ?? DEFAULT_CURRENCY_CODE;
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.isArchived), [accounts]);

  const [rawInput, setRawInput] = useState(() =>
    typeof params.text === 'string' ? params.text : '',
  );
  const [includeFees, setIncludeFees] = useState(true);
  const [accountOverrides, setAccountOverrides] = useState<Record<number, string>>({});
  const [categoryOverrides, setCategoryOverrides] = useState<Record<number, string>>({});
  const [savedIndices, setSavedIndices] = useState<Record<number, boolean>>({});
  const [savingIndex, setSavingIndex] = useState<number | 'all' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showShortcutGuide, setShowShortcutGuide] = useState(false);

  const parsedItems = useMemo(
    () => parseMultipleSmsAlerts(rawInput, defaultCurrency),
    [rawInput, defaultCurrency],
  );

  function resolveAccountId(index: number, item: ParsedSmsTransaction): string | null {
    if (accountOverrides[index]) return accountOverrides[index];
    return matchAccountForSms(item, activeAccounts)?.id ?? null;
  }

  function resolveCategoryId(index: number, item: ParsedSmsTransaction): string | null {
    if (categoryOverrides[index]) return categoryOverrides[index];
    return matchCategoryForSms(item, categories)?.id ?? null;
  }

  async function saveSingleItem(index: number, item: ParsedSmsTransaction): Promise<boolean> {
    const accountId = resolveAccountId(index, item);
    const categoryId = resolveCategoryId(index, item);
    const account = activeAccounts.find((a) => a.id === accountId);

    if (!account) {
      setError('Create or select an account first before importing SMS transactions.');
      return false;
    }

    if (account.currency !== defaultCurrency) {
      setError(
        `"${account.name}" uses ${account.currency}, which differs from your reporting currency (${defaultCurrency}). Record cross-currency entries via New Transaction so you can enter the exact exchange rate.`,
      );
      return false;
    }

    const effectiveAmountMinor =
      item.transactionType === 'expense' && includeFees && item.feeMinor
        ? item.amountMinor + item.feeMinor
        : item.amountMinor;

    const noteParts = [
      item.institutionName ? `Imported from ${item.institutionName} SMS` : 'Imported from SMS',
      item.referenceId ? `Ref: ${item.referenceId}` : null,
      item.feeMinor && includeFees && item.transactionType === 'expense'
        ? `Includes fee: ${formatMinorUnits(item.feeMinor, item.currency)}`
        : null,
    ].filter(Boolean);

    const result = await addTransaction({
      title: item.title,
      notes: noteParts.join(' · '),
      transactionType: item.transactionType,
      classification: 'standard',
      amountMinor: effectiveAmountMinor,
      currency: account.currency,
      reportingCurrency: defaultCurrency,
      exchangeRate: '1',
      convertedAmountMinor: effectiveAmountMinor,
      exchangeRateAt: new Date().toISOString(),
      accountId: account.id,
      categoryId,
      receiptUrl: buildSmsReceiptTag(item.referenceId),
      occurredAt: item.occurredAt,
    });

    if (!result.ok) {
      setError(result.error ?? 'Unable to save imported SMS transaction.');
      return false;
    }

    setSavedIndices((prev) => ({ ...prev, [index]: true }));
    return true;
  }

  async function handleSaveOne(index: number, item: ParsedSmsTransaction) {
    setError(null);
    setSuccessMsg(null);
    setSavingIndex(index);
    try {
      const ok = await saveSingleItem(index, item);
      if (ok) {
        setSuccessMsg(
          `Saved "${item.title}" and updated your account balance automatically.`,
        );
      }
    } finally {
      setSavingIndex(null);
    }
  }

  async function handleSaveAllNew() {
    setError(null);
    setSuccessMsg(null);
    setSavingIndex('all');
    let savedCount = 0;
    try {
      for (let i = 0; i < parsedItems.length; i += 1) {
        const item = parsedItems[i];
        if (savedIndices[i] || isDuplicateSmsTransaction(item, transactions)) {
          continue;
        }
        const ok = await saveSingleItem(i, item);
        if (ok) {
          savedCount += 1;
        }
      }
      if (savedCount > 0) {
        setSuccessMsg(`Imported ${savedCount} SMS transaction(s) and updated balances.`);
      } else if (!error) {
        setSuccessMsg('All detected SMS transactions were already imported.');
      }
    } finally {
      setSavingIndex(null);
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
          <AppText variant="title">Import SMS Alerts</AppText>
          <AppText variant="caption" color="textSecondary">
            Fidelity Bank, MTN MoMo, Telecel Cash & AT Money
          </AppText>
        </View>
      </View>

      {error ? <ErrorBanner title="Import issue" message={error} /> : null}

      {successMsg ? (
        <View
          style={[
            styles.successBox,
            { backgroundColor: colors.successSoft, borderColor: colors.success },
          ]}>
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
          <AppText variant="caption" style={[styles.successText, { color: colors.success }]}>
            {successMsg}
          </AppText>
        </View>
      ) : null}

      <Card padding="base">
        <View style={styles.guideHeader}>
          <View style={[styles.guideIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="phone-portrait-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.guideTitleCol}>
            <AppText variant="bodyMedium">Auto-Import on iPhone via Apple Shortcuts</AppText>
            <AppText variant="caption" color="textSecondary">
              iOS blocks background SMS inbox reading; Apple Shortcuts triggers MoneyTrack when
              bank or MoMo alerts arrive.
            </AppText>
          </View>
          <Button
            label={showShortcutGuide ? 'Hide' : 'Setup'}
            variant="ghost"
            onPress={() => setShowShortcutGuide((prev) => !prev)}
          />
        </View>

        {showShortcutGuide ? (
          <View
            style={[
              styles.guideSteps,
              { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
            ]}>
            <AppText variant="caption" color="textSecondary">
              1. Open the built-in <AppText variant="caption" style={{ fontWeight: '700' }}>Shortcuts</AppText> app on your iPhone → tap <AppText variant="caption" style={{ fontWeight: '700' }}>Automation</AppText> → <AppText variant="caption" style={{ fontWeight: '700' }}>+</AppText>.
            </AppText>
            <AppText variant="caption" color="textSecondary">
              2. Choose <AppText variant="caption" style={{ fontWeight: '700' }}>Message</AppText> → set <AppText variant="caption" style={{ fontWeight: '700' }}>Message Contains</AppText> to <AppText variant="mono">GHS</AppText> (or Sender: Fidelity / MobileMoney).
            </AppText>
            <AppText variant="caption" color="textSecondary">
              3. Add action <AppText variant="caption" style={{ fontWeight: '700' }}>URL Encode</AppText> on <AppText variant="caption" style={{ fontWeight: '700' }}>Shortcut Input</AppText>.
            </AppText>
            <AppText variant="caption" color="textSecondary">
              4. Add action <AppText variant="caption" style={{ fontWeight: '700' }}>Open URLs</AppText> with:{'\n'}
              <AppText variant="mono">moneytrack://sms-import?text=[URL Encoded Text]</AppText>
            </AppText>
          </View>
        ) : null}
      </Card>

      {activeAccounts.length === 0 ? (
        <EmptyState
          icon="wallet-outline"
          title="Add your Bank or MoMo account first"
          description="Create your Fidelity Bank or Mobile Money account so imported SMS alerts can add and subtract from its real balance."
          actionLabel="Set Up Accounts"
          actionIcon="add-outline"
          onAction={() => router.push('/accounts')}
        />
      ) : (
        <>
          <Card padding="base">
            <View style={styles.inputStack}>
              <AppTextInput
                label="Paste Bank or Mobile Money SMS Alert(s)"
                value={rawInput}
                onChangeText={(val) => {
                  setRawInput(val);
                  setSavedIndices({});
                  setError(null);
                  setSuccessMsg(null);
                }}
                placeholder="Paste one or more SMS alerts here (separate multiple alerts with a blank line)..."
                multiline
                style={styles.multilineInput}
              />

              <View style={styles.toggleRow}>
                <View style={styles.toggleText}>
                  <AppText variant="bodyMedium">Include MoMo / Bank Fee in Expense</AppText>
                  <AppText variant="caption" color="textSecondary">
                    Adds detected transaction fees to debited amounts so balances match exactly.
                  </AppText>
                </View>
                <Switch
                  value={includeFees}
                  onValueChange={setIncludeFees}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                />
              </View>

              {rawInput.trim().length > 0 ? (
                <View style={styles.inputActions}>
                  <Button
                    label="Clear"
                    variant="outline"
                    onPress={() => {
                      setRawInput('');
                      setSavedIndices({});
                      setError(null);
                      setSuccessMsg(null);
                    }}
                  />
                  {parsedItems.length > 1 ? (
                    <Button
                      label={`Import All (${parsedItems.length})`}
                      icon="download-outline"
                      loading={savingIndex === 'all'}
                      disabled={savingIndex !== null}
                      onPress={() => {
                        void handleSaveAllNew();
                      }}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          </Card>

          {rawInput.trim().length > 0 && parsedItems.length === 0 ? (
            <ErrorBanner
              title="No payment alert detected"
              message="Make sure the SMS contains an amount (e.g. GHS 150.00) and words like debited, credited, received, paid, or sent."
            />
          ) : null}

          {parsedItems.map((item, idx) => {
            const isIncome = item.transactionType === 'income';
            const selectedAccountId = resolveAccountId(idx, item);
            const selectedCategoryId = resolveCategoryId(idx, item);
            const matchingCategories = categories.filter(
              (c) => c.categoryType === item.transactionType,
            );
            const alreadyDuplicate = isDuplicateSmsTransaction(item, transactions);
            const isSaved = Boolean(savedIndices[idx]);
            const totalMinor =
              !isIncome && includeFees && item.feeMinor
                ? item.amountMinor + item.feeMinor
                : item.amountMinor;

            return (
              <Card key={`${item.referenceId ?? idx}-${item.amountMinor}`} padding="base">
                <View style={styles.previewHeader}>
                  <View style={styles.previewTitleCol}>
                    <AppText variant="subheading">{item.title}</AppText>
                    <AppText variant="caption" color="textSecondary">
                      {formatSmsDateLabel(item.occurredAt)}
                      {item.referenceId ? ` · Ref: ${item.referenceId}` : ''}
                    </AppText>
                  </View>
                  <View style={styles.previewRight}>
                    <AppText
                      variant="heading"
                      tabularNums
                      style={{ color: isIncome ? colors.income : colors.expense }}>
                      {isIncome ? '+' : '-'}
                      {formatMinorUnits(totalMinor, item.currency)}
                    </AppText>
                    <Badge
                      label={isIncome ? 'Adds to Balance' : 'Subtracts'}
                      tone={isIncome ? 'income' : 'expense'}
                    />
                  </View>
                </View>

                {item.feeMinor && !isIncome ? (
                  <AppText variant="caption" color="textMuted" style={styles.feeNote}>
                    Base: {formatMinorUnits(item.amountMinor, item.currency)} · Fee:{' '}
                    {formatMinorUnits(item.feeMinor, item.currency)}
                  </AppText>
                ) : null}

                {alreadyDuplicate && !isSaved ? (
                  <View style={styles.dupWrap}>
                    <Badge label="Already Imported (Duplicate Ref)" tone="warning" />
                  </View>
                ) : null}

                <View style={styles.pickerGroup}>
                  <AppText variant="label" color="textSecondary">
                    ACCOUNT TO UPDATE
                  </AppText>
                  <View style={styles.pillWrap}>
                    {activeAccounts.map((acc) => {
                      const selected = acc.id === selectedAccountId;
                      return (
                        <Pressable
                          key={acc.id}
                          onPress={() =>
                            setAccountOverrides((prev) => ({ ...prev, [idx]: acc.id }))
                          }
                          style={[
                            styles.choicePill,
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
                            {acc.name}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.pickerGroup}>
                  <AppText variant="label" color="textSecondary">
                    CATEGORY
                  </AppText>
                  <View style={styles.pillWrap}>
                    {matchingCategories.slice(0, 8).map((cat) => {
                      const selected = cat.id === selectedCategoryId;
                      return (
                        <Pressable
                          key={cat.id}
                          onPress={() =>
                            setCategoryOverrides((prev) => ({ ...prev, [idx]: cat.id }))
                          }
                          style={[
                            styles.choicePill,
                            {
                              backgroundColor: selected
                                ? colors.primarySoft
                                : colors.surfaceMuted,
                              borderColor: selected ? colors.primary : colors.border,
                            },
                          ]}>
                          <AppText
                            variant="caption"
                            style={{
                              color: selected ? colors.primary : colors.text,
                              fontWeight: selected ? '700' : '500',
                            }}>
                            {cat.name}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <Button
                  label={
                    isSaved
                      ? 'Saved & Balance Updated'
                      : alreadyDuplicate
                        ? 'Import Again Anyway'
                        : 'Save & Update Balance'
                  }
                  icon={isSaved ? 'checkmark-circle-outline' : 'add-circle-outline'}
                  variant={isSaved ? 'outline' : 'primary'}
                  disabled={isSaved || savingIndex !== null}
                  loading={savingIndex === idx}
                  fullWidth
                  onPress={() => {
                    void handleSaveOne(idx, item);
                  }}
                />
              </Card>
            );
          })}
        </>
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
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  successText: {
    flex: 1,
  },
  guideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  guideIcon: {
    width: 36,
    height: 36,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideTitleCol: {
    flex: 1,
    gap: 2,
  },
  guideSteps: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  inputStack: {
    gap: Spacing.md,
  },
  multilineInput: {
    minHeight: 110,
    textAlignVertical: 'top',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  toggleText: {
    flex: 1,
    gap: 2,
  },
  inputActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  previewTitleCol: {
    flex: 1,
    gap: 2,
  },
  previewRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  feeNote: {
    marginBottom: Spacing.sm,
  },
  dupWrap: {
    alignSelf: 'flex-start',
    marginBottom: Spacing.sm,
  },
  pickerGroup: {
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  choicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
});
