import type { SupabaseClient } from '@supabase/supabase-js';

import { buildExchangeRateSnapshot } from '@/finance/currency';
import type {
  SaveTransactionInput,
  Transaction,
  TransactionClassification,
  TransactionType,
} from '@/types/finance';

interface TransactionRow {
  id: string;
  user_id: string;
  group_id: string | null;
  account_id: string;
  transfer_account_id: string | null;
  category_id: string | null;
  title: string;
  notes: string | null;
  transaction_type: TransactionType;
  classification: TransactionClassification;
  amount_minor: number;
  currency: string;
  reporting_currency: string;
  exchange_rate: string | number;
  converted_amount_minor: number;
  exchange_rate_at: string;
  principal_minor: number | null;
  interest_minor: number | null;
  receipt_url: string | null;
  destination_amount_minor: number | null;
  destination_currency: string | null;
  transfer_exchange_rate: string | number | null;
  recurring_rule_id: string | null;
  recurring_occurrence_date: string | null;
  occurred_at: string;
  version: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

const TRANSACTION_COLUMNS =
  'id, user_id, group_id, account_id, transfer_account_id, category_id, title, notes, transaction_type, classification, amount_minor, currency, reporting_currency, exchange_rate, converted_amount_minor, exchange_rate_at, principal_minor, interest_minor, receipt_url, destination_amount_minor, destination_currency, transfer_exchange_rate, recurring_rule_id, recurring_occurrence_date, occurred_at, version, deleted_at, created_at, updated_at';

function mapTransactionRow(row: TransactionRow): Transaction {
  return {
    id: row.id,
    userId: row.user_id,
    groupId: row.group_id,
    accountId: row.account_id,
    transferAccountId: row.transfer_account_id,
    categoryId: row.category_id,
    title: row.title,
    notes: row.notes,
    transactionType: row.transaction_type,
    classification: row.classification,
    amountMinor: Number(row.amount_minor),
    currency: row.currency.trim(),
    reportingCurrency: row.reporting_currency.trim(),
    exchangeRate: String(row.exchange_rate),
    convertedAmountMinor: Number(row.converted_amount_minor),
    exchangeRateAt: row.exchange_rate_at,
    principalMinor: row.principal_minor !== null ? Number(row.principal_minor) : null,
    interestMinor: row.interest_minor !== null ? Number(row.interest_minor) : null,
    receiptUrl: row.receipt_url,
    destinationAmountMinor:
      row.destination_amount_minor !== null ? Number(row.destination_amount_minor) : null,
    destinationCurrency: row.destination_currency ? row.destination_currency.trim() : null,
    transferExchangeRate:
      row.transfer_exchange_rate !== null ? String(row.transfer_exchange_rate) : null,
    recurringRuleId: row.recurring_rule_id ?? null,
    recurringOccurrenceDate: row.recurring_occurrence_date ?? null,
    occurredAt: row.occurred_at,
    version: row.version,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listTransactions(
  client: SupabaseClient,
  userId: string,
): Promise<Transaction[]> {
  const { data, error } = await client
    .from('transactions')
    .select(TRANSACTION_COLUMNS)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .order('occurred_at', { ascending: false });

  if (error) throw error;
  return (data as TransactionRow[]).map(mapTransactionRow);
}

export async function createTransaction(
  client: SupabaseClient,
  userId: string,
  input: SaveTransactionInput,
): Promise<Transaction> {
  const isTransfer = input.transactionType === 'transfer';
  const snapshot = buildExchangeRateSnapshot({
    amountMinor: input.amountMinor,
    sourceCurrency: input.currency,
    reportingCurrency: input.reportingCurrency,
    exchangeRate: input.exchangeRate,
    exchangeRateAt: input.exchangeRateAt,
  });

  const { data, error } = await client
    .from('transactions')
    .insert({
      user_id: userId,
      account_id: input.accountId,
      transfer_account_id: isTransfer ? input.transferAccountId ?? null : null,
      category_id: isTransfer ? null : input.categoryId ?? null,
      title: input.title.trim(),
      notes: input.notes?.trim() || null,
      transaction_type: input.transactionType,
      classification: input.classification,
      amount_minor: input.amountMinor,
      currency: input.currency.trim().toUpperCase(),
      reporting_currency: snapshot.reportingCurrency,
      exchange_rate: snapshot.exchangeRate,
      converted_amount_minor: input.convertedAmountMinor ?? snapshot.convertedAmountMinor,
      exchange_rate_at: snapshot.exchangeRateAt,
      principal_minor: input.principalMinor ?? null,
      interest_minor: input.interestMinor ?? null,
      receipt_url: input.receiptUrl?.trim() || null,
      destination_amount_minor: isTransfer ? input.destinationAmountMinor ?? null : null,
      destination_currency: isTransfer ? input.destinationCurrency?.trim().toUpperCase() ?? null : null,
      transfer_exchange_rate: isTransfer ? input.transferExchangeRate ?? null : null,
      occurred_at: input.occurredAt,
    })
    .select(TRANSACTION_COLUMNS)
    .single();

  if (error) throw error;
  return mapTransactionRow(data as TransactionRow);
}

export async function updateTransaction(
  client: SupabaseClient,
  userId: string,
  transactionId: string,
  currentVersion: number,
  input: SaveTransactionInput,
): Promise<Transaction> {
  const isTransfer = input.transactionType === 'transfer';
  const snapshot = buildExchangeRateSnapshot({
    amountMinor: input.amountMinor,
    sourceCurrency: input.currency,
    reportingCurrency: input.reportingCurrency,
    exchangeRate: input.exchangeRate,
    exchangeRateAt: input.exchangeRateAt,
  });

  const { data, error } = await client
    .from('transactions')
    .update({
      account_id: input.accountId,
      transfer_account_id: isTransfer ? input.transferAccountId ?? null : null,
      category_id: isTransfer ? null : input.categoryId ?? null,
      title: input.title.trim(),
      notes: input.notes?.trim() || null,
      transaction_type: input.transactionType,
      classification: input.classification,
      amount_minor: input.amountMinor,
      currency: input.currency.trim().toUpperCase(),
      reporting_currency: snapshot.reportingCurrency,
      exchange_rate: snapshot.exchangeRate,
      converted_amount_minor: input.convertedAmountMinor ?? snapshot.convertedAmountMinor,
      exchange_rate_at: snapshot.exchangeRateAt,
      principal_minor: input.principalMinor ?? null,
      interest_minor: input.interestMinor ?? null,
      receipt_url: input.receiptUrl?.trim() || null,
      destination_amount_minor: isTransfer ? input.destinationAmountMinor ?? null : null,
      destination_currency: isTransfer ? input.destinationCurrency?.trim().toUpperCase() ?? null : null,
      transfer_exchange_rate: isTransfer ? input.transferExchangeRate ?? null : null,
      occurred_at: input.occurredAt,
      version: currentVersion + 1,
    })
    .eq('id', transactionId)
    .eq('user_id', userId)
    .select(TRANSACTION_COLUMNS)
    .single();

  if (error) throw error;
  return mapTransactionRow(data as TransactionRow);
}

export async function deleteTransaction(
  client: SupabaseClient,
  userId: string,
  transactionId: string,
): Promise<void> {
  const { error } = await client
    .from('transactions')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', transactionId)
    .eq('user_id', userId);

  if (error) throw error;
}
