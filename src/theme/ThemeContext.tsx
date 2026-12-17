import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DarkTheme as NavigationDarkTheme,
  DefaultTheme as NavigationLightTheme,
  type Theme as NavigationTheme,
} from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, Platform } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { AppPalette } from '@/theme/colors';
import type { AppColors, ResolvedColorScheme, ThemePreference } from '@/types/theme';

export const THEME_PREFERENCE_STORAGE_KEY = 'moneytrack.theme_preference';

export interface ThemeContextValue {
  preference: ThemePreference;
  resolvedScheme: ResolvedColorScheme;
  isDark: boolean;
  isHydrated: boolean;
  colors: AppColors;
  navigationTheme: NavigationTheme;
  setThemePreference: (preference: ThemePreference) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Resolves the effective color scheme given a user preference and system scheme.
 */
export function resolveColorScheme(
  preference: ThemePreference,
  systemScheme: 'light' | 'dark' | null | undefined,
): ResolvedColorScheme {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  return systemScheme === 'dark' ? 'dark' : 'light';
}

/**
 * Validates raw persisted storage values into a safe ThemePreference.
 */
export function parseThemePreference(value: string | null | undefined): ThemePreference {
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value;
  }
  return 'system';
}

/**
 * Builds a React Navigation Theme synchronized with MoneyTrack colors.
 */
export function buildNavigationTheme(
  scheme: ResolvedColorScheme,
  colors: AppColors,
): NavigationTheme {
  const base = scheme === 'dark' ? NavigationDarkTheme : NavigationLightTheme;
  return {
    ...base,
    dark: scheme === 'dark',
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.tabBarBackground,
      text: colors.text,
      border: colors.tabBarBorder,
      notification: colors.expense,
    },
  };
}

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function hydrateThemePreference() {
      try {
        const stored = await AsyncStorage.getItem(THEME_PREFERENCE_STORAGE_KEY);
        if (isMounted) {
          setPreferenceState(parseThemePreference(stored));
        }
      } catch {
        // Safe fallback to 'system' if local storage is temporarily unavailable.
      } finally {
        if (isMounted) {
          setIsHydrated(true);
        }
      }
    }

    void hydrateThemePreference();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'ios' || Platform.OS === 'android') {
      try {
        Appearance.setColorScheme(preference === 'system' ? 'auto' : preference);
      } catch {
        // Ignore on platforms or test environments without Appearance.setColorScheme support.
      }
    }
  }, [preference]);

  const setThemePreference = useCallback(async (nextPreference: ThemePreference) => {
    setPreferenceState(nextPreference);
    try {
      await AsyncStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, nextPreference);
    } catch {
      // Keep UI responsive even if storage write fails.
    }
  }, []);

  const resolvedScheme = useMemo(
    () => resolveColorScheme(preference, systemScheme),
    [preference, systemScheme],
  );

  const toggleTheme = useCallback(async () => {
    const next: ThemePreference = resolvedScheme === 'dark' ? 'light' : 'dark';
    await setThemePreference(next);
  }, [resolvedScheme, setThemePreference]);

  const value = useMemo<ThemeContextValue>(() => {
    const colors = AppPalette[resolvedScheme];
    return {
      preference,
      resolvedScheme,
      isDark: resolvedScheme === 'dark',
      isHydrated,
      colors,
      navigationTheme: buildNavigationTheme(resolvedScheme, colors),
      setThemePreference,
      toggleTheme,
    };
  }, [preference, resolvedScheme, isHydrated, setThemePreference, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Accesses the active MoneyTrack theme palette, resolved scheme, and theme switchers.
 */
export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used inside AppThemeProvider');
  }
  return ctx;
}
