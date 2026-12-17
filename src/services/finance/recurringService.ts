import type { SupabaseClient } from '@supabase/supabase-js';

import type { RecurrenceFrequency, RecurringTransactionRule } from '@/types/finance';

interface RecurringRow {
  id: string;
  user_id: string;
  account_id: string;
  category_id: string | null;
  title: string;
  notes: string | null;
  transaction_type: 'income' | 'expense';
  classification: 'standard' | 'loan_repayment' | 'savings_transfer';
  amount_minor: number;
  currency: string;
  frequency: RecurrenceFrequency;
  start_date: string;
  end_date: string | null;
  next_run_date: string;
  last_generated_for: string | null;
  is_active: boolean;
  reminder_enabled: boolean;
  created_at: string;
  updated_at: string;
}

const RECURRING_COLUMNS =
  'id, user_id, account_id, category_id, title, notes, transaction_type, classification, amount_minor, currency, frequency, start_date, end_date, next_run_date, last_generated_for, is_active, reminder_enabled, created_at, updated_at';

function mapRecurringRow(r: RecurringRow): RecurringTransactionRule {
  return {
    id: r.id,
    userId: r.user_id,
    accountId: r.account_id,
    categoryId: r.category_id,
    title: r.title,
    notes: r.notes,
    transactionType: r.transaction_type,
    classification: r.classification ?? 'standard',
    amountMinor: Number(r.amount_minor),
    currency: r.currency.trim(),
    frequency: r.frequency,
    startDate: r.start_date,
    endDate: r.end_date,
    nextRunDate: r.next_run_date,
    lastGeneratedFor: r.last_generated_for,
    isActive: Boolean(r.is_active),
    reminderEnabled: Boolean(r.reminder_enabled),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function listRecurringRules(
  client: SupabaseClient,
  userId: string,
): Promise<RecurringTransactionRule[]> {
  const { data, error } = await client
    .from('recurring_transactions')
    .select(RECURRING_COLUMNS)
    .eq('user_id', userId)
    .order('next_run_date', { ascending: true });

  if (error) throw error;
  return ((data ?? []) as RecurringRow[]).map(mapRecurringRow);
}
