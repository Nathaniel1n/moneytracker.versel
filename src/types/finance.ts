export type AccountType = 'cash' | 'bank' | 'mobile_money' | 'savings' | 'other';

export interface Account {
  id: string;
  userId: string;
  name: string;
  accountType: AccountType;
  currency: string;
  openingBalanceMinor: number;
  currentBalanceMinor: number;
  isArchived: boolean;
  institutionCode?: string | null;
  institutionName?: string | null;
  logoUrl?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAccountInput {
  name: string;
  accountType: AccountType;
  currency: string;
  openingBalanceMinor: number;
  institutionCode?: string | null;
  institutionName?: string | null;
  logoUrl?: string | null;
}

export interface UpdateAccountInput {
  name?: string;
  accountType?: AccountType;
  currency?: string;
  openingBalanceMinor?: number;
  isArchived?: boolean;
  institutionCode?: string | null;
  institutionName?: string | null;
  logoUrl?: string | null;
}

export type CategoryType = 'income' | 'expense';

export interface Category {
  id: string;
  userId: string;
  name: string;
  categoryType: CategoryType;
  icon: string;
  color: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCategoryInput {
  name: string;
  categoryType: CategoryType;
  icon: string;
  color?: string | null;
}

export interface UpdateCategoryInput {
  name?: string;
  icon?: string;
  color?: string | null;
}

export type TransactionType = 'income' | 'expense' | 'transfer';

export type TransactionClassification =
  | 'standard'
  | 'refund'
  | 'loan_repayment'
  | 'borrowed'
  | 'savings_transfer';

export interface Transaction {
  id: string;
  userId: string;
  groupId: string | null;
  accountId: string;
  transferAccountId: string | null;
  categoryId: string | null;
  title: string;
  notes: string | null;
  transactionType: TransactionType;
  classification: TransactionClassification;
  amountMinor: number;
  currency: string;
  reportingCurrency: string;
  exchangeRate: string;
  convertedAmountMinor: number;
  exchangeRateAt: string;
  principalMinor: number | null;
  interestMinor: number | null;
  receiptUrl: string | null;
  destinationAmountMinor: number | null;
  destinationCurrency: string | null;
  transferExchangeRate: string | null;
  recurringRuleId: string | null;
  recurringOccurrenceDate: string | null;
  occurredAt: string;
  version: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveTransactionInput {
  title: string;
  notes?: string | null;
  transactionType: TransactionType;
  classification: TransactionClassification;
  amountMinor: number;
  currency: string;
  reportingCurrency: string;
  exchangeRate?: string;
  convertedAmountMinor?: number;
  exchangeRateAt?: string;
  accountId: string;
  transferAccountId?: string | null;
  categoryId?: string | null;
  groupId?: string | null;
  principalMinor?: number | null;
  interestMinor?: number | null;
  receiptUrl?: string | null;
  destinationAmountMinor?: number | null;
  destinationCurrency?: string | null;
  transferExchangeRate?: string | null;
  recurringRuleId?: string | null;
  recurringOccurrenceDate?: string | null;
  occurredAt: string;
}

export type ReportingPeriodKey = 'week' | 'month' | 'year' | 'custom';

export type TransactionSortOption =
  | 'date_desc'
  | 'date_asc'
  | 'amount_desc'
  | 'amount_asc';

export interface TransactionFilterState {
  search: string;
  transactionType: 'all' | TransactionType;
  categoryId: string | 'all';
  accountId: string | 'all';
  startDate: string;
  endDate: string;
  sortBy: TransactionSortOption;
}

export interface Budget {
  id: string;
  userId: string;
  categoryId: string;
  monthKey: string; // YYYY-MM
  limitMinor: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaveBudgetInput {
  categoryId: string;
  monthKey: string;
  limitMinor: number;
  currency: string;
}

export interface SavingsGoal {
  id: string;
  userId: string;
  name: string;
  targetMinor: number;
  currency: string;
  targetDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveSavingsGoalInput {
  name: string;
  targetMinor: number;
  currency: string;
  targetDate?: string | null;
}

export interface SavingsContribution {
  id: string;
  userId: string;
  goalId: string;
  accountId: string | null;
  transactionId: string | null;
  amountMinor: number;
  currency: string;
  contributedAt: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSavingsContributionInput {
  goalId: string;
  amountMinor: number;
  currency: string;
  contributedAt: string;
  notes?: string | null;
  accountId?: string | null;
  transactionId?: string | null;
}

export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurringTransactionRule {
  id: string;
  userId: string;
  accountId: string;
  categoryId: string | null;
  title: string;
  notes: string | null;
  transactionType: 'income' | 'expense';
  classification: 'standard' | 'loan_repayment' | 'savings_transfer';
  amountMinor: number;
  currency: string;
  frequency: RecurrenceFrequency;
  startDate: string; // YYYY-MM-DD
  endDate: string | null;
  nextRunDate: string; // YYYY-MM-DD
  lastGeneratedFor: string | null;
  isActive: boolean;
  reminderEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaveRecurringRuleInput {
  accountId: string;
  categoryId?: string | null;
  title: string;
  notes?: string | null;
  transactionType: 'income' | 'expense';
  classification?: 'standard' | 'loan_repayment' | 'savings_transfer';
  amountMinor: number;
  currency: string;
  frequency: RecurrenceFrequency;
  startDate: string;
  endDate?: string | null;
  reminderEnabled: boolean;
  isActive?: boolean;
}
