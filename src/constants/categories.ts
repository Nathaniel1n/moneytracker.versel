import type { CategoryType } from '@/types/finance';

export interface DefaultCategorySeed {
  name: string;
  categoryType: CategoryType;
  icon: string;
  color: string;
}

export const DEFAULT_INCOME_CATEGORIES: readonly DefaultCategorySeed[] = [
  { name: 'Salary', categoryType: 'income', icon: 'briefcase-outline', color: '#15803D' },
  { name: 'Business', categoryType: 'income', icon: 'storefront-outline', color: '#0F766E' },
  { name: 'Freelance', categoryType: 'income', icon: 'laptop-outline', color: '#0369A1' },
  { name: 'Investments', categoryType: 'income', icon: 'trending-up-outline', color: '#047857' },
  { name: 'Gifts', categoryType: 'income', icon: 'gift-outline', color: '#7C3AED' },
  { name: 'Other income', categoryType: 'income', icon: 'cash-outline', color: '#475569' },
];

export const DEFAULT_EXPENSE_CATEGORIES: readonly DefaultCategorySeed[] = [
  { name: 'Food', categoryType: 'expense', icon: 'restaurant-outline', color: '#EA580C' },
  { name: 'Transport', categoryType: 'expense', icon: 'car-outline', color: '#0284C7' },
  { name: 'Housing', categoryType: 'expense', icon: 'home-outline', color: '#4F46E5' },
  { name: 'Utilities', categoryType: 'expense', icon: 'flash-outline', color: '#CA8A04' },
  { name: 'Health', categoryType: 'expense', icon: 'medkit-outline', color: '#DC2626' },
  { name: 'Education', categoryType: 'expense', icon: 'school-outline', color: '#2563EB' },
  { name: 'Shopping', categoryType: 'expense', icon: 'bag-handle-outline', color: '#DB2777' },
  { name: 'Entertainment', categoryType: 'expense', icon: 'film-outline', color: '#9333EA' },
  { name: 'Subscriptions', categoryType: 'expense', icon: 'repeat-outline', color: '#0D9488' },
  { name: 'Family', categoryType: 'expense', icon: 'people-outline', color: '#059669' },
  { name: 'Travel', categoryType: 'expense', icon: 'airplane-outline', color: '#0369A1' },
  {
    name: 'Other expenses',
    categoryType: 'expense',
    icon: 'ellipsis-horizontal-circle-outline',
    color: '#64748B',
  },
];

export const ALL_DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  ...DEFAULT_INCOME_CATEGORIES,
  ...DEFAULT_EXPENSE_CATEGORIES,
];

export const CATEGORY_ICON_OPTIONS: readonly string[] = [
  'restaurant-outline',
  'car-outline',
  'home-outline',
  'flash-outline',
  'medkit-outline',
  'school-outline',
  'bag-handle-outline',
  'film-outline',
  'repeat-outline',
  'people-outline',
  'airplane-outline',
  'briefcase-outline',
  'storefront-outline',
  'laptop-outline',
  'trending-up-outline',
  'gift-outline',
  'cash-outline',
  'wallet-outline',
  'card-outline',
  'pricetag-outline',
];

export const CATEGORY_COLOR_OPTIONS: readonly string[] = [
  '#0F766E',
  '#15803D',
  '#0369A1',
  '#4F46E5',
  '#7C3AED',
  '#DB2777',
  '#DC2626',
  '#EA580C',
  '#CA8A04',
  '#475569',
];
