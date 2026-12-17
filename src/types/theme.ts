/**
 * Theme preference options selectable by the user.
 */
export type ThemePreference = 'light' | 'dark' | 'system';

/**
 * Resolved color scheme actively rendered by the UI.
 */
export type ResolvedColorScheme = 'light' | 'dark';

/**
 * Semantic color palette shared by both Light and Dark MoneyTrack themes.
 */
export interface AppColors {
  // Brand
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;

  // Surfaces
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;

  // Borders & Dividers
  border: string;
  borderStrong: string;

  // Typography
  text: string;
  textSecondary: string;
  textMuted: string;

  // Financial semantics
  income: string;
  incomeSoft: string;
  expense: string;
  expenseSoft: string;
  transfer: string;
  transferSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;

  // Navigation & Controls
  tabBarBackground: string;
  tabBarBorder: string;
  tabActive: string;
  tabInactive: string;
  overlay: string;
}

export type AppColorKey = keyof AppColors;
