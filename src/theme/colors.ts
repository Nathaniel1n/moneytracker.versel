import type { AppColors, ResolvedColorScheme } from '@/types/theme';

/**
 * Cohesive, restrained financial color system for MoneyTrack.
 * Uses deep emerald-teal for brand trust, crisp slate neutrals,
 * and unambiguous semantic tones for income, expenses, transfers, and budget alerts.
 */
export const AppPalette: Record<ResolvedColorScheme, AppColors> = {
  light: {
    primary: '#0F766E',
    primaryPressed: '#0D5E58',
    primarySoft: '#CCFBF1',
    onPrimary: '#FFFFFF',

    background: '#F4F7F9',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceMuted: '#EBF0F4',

    border: '#E2E8F0',
    borderStrong: '#CBD5E1',

    text: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',

    income: '#15803D',
    incomeSoft: '#DCFCE7',
    expense: '#B91C1C',
    expenseSoft: '#FEE2E2',
    transfer: '#0369A1',
    transferSoft: '#E0F2FE',
    warning: '#B45309',
    warningSoft: '#FEF3C7',
    danger: '#DC2626',
    dangerSoft: '#FEE2E2',
    success: '#15803D',
    successSoft: '#DCFCE7',

    tabBarBackground: '#FFFFFF',
    tabBarBorder: '#E2E8F0',
    tabActive: '#0F766E',
    tabInactive: '#64748B',
    overlay: 'rgba(15, 23, 42, 0.45)',
  },
  dark: {
    primary: '#14B8A6',
    primaryPressed: '#0D9488',
    primarySoft: '#134E4A',
    onPrimary: '#042F2E',

    background: '#0B1117',
    surface: '#131C24',
    surfaceElevated: '#1A2631',
    surfaceMuted: '#1E293B',

    border: '#22303C',
    borderStrong: '#334155',

    text: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',

    income: '#22C55E',
    incomeSoft: '#14532D',
    expense: '#F87171',
    expenseSoft: '#450A0A',
    transfer: '#38BDF8',
    transferSoft: '#0C4A6E',
    warning: '#FBBF24',
    warningSoft: '#451A03',
    danger: '#F87171',
    dangerSoft: '#450A0A',
    success: '#22C55E',
    successSoft: '#14532D',

    tabBarBackground: '#131C24',
    tabBarBorder: '#22303C',
    tabActive: '#14B8A6',
    tabInactive: '#94A3B8',
    overlay: 'rgba(2, 6, 23, 0.7)',
  },
};
