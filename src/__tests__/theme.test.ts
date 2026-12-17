import { beforeEach, describe, expect, it } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  AppPalette,
  THEME_PREFERENCE_STORAGE_KEY,
  buildNavigationTheme,
  parseThemePreference,
  resolveColorScheme,
} from '@/theme';

describe('MoneyTrack Theme System', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('defines matching semantic color keys for light and dark themes', () => {
    const lightKeys = Object.keys(AppPalette.light).sort();
    const darkKeys = Object.keys(AppPalette.dark).sort();

    expect(lightKeys).toEqual(darkKeys);
    expect(AppPalette.light.background).not.toBe(AppPalette.dark.background);
    expect(AppPalette.light.text).not.toBe(AppPalette.dark.text);
  });

  it('resolves manual light and dark overrides regardless of system scheme', () => {
    expect(resolveColorScheme('light', 'dark')).toBe('light');
    expect(resolveColorScheme('dark', 'light')).toBe('dark');
  });

  it('follows system color scheme when preference is system', () => {
    expect(resolveColorScheme('system', 'dark')).toBe('dark');
    expect(resolveColorScheme('system', 'light')).toBe('light');
    expect(resolveColorScheme('system', null)).toBe('light');
    expect(resolveColorScheme('system', undefined)).toBe('light');
  });

  it('parses persisted theme preferences safely', () => {
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('system')).toBe('system');
    expect(parseThemePreference('unexpected')).toBe('system');
    expect(parseThemePreference(null)).toBe('system');
  });

  it('builds distinct navigation themes for light and dark modes', () => {
    const lightNav = buildNavigationTheme('light', AppPalette.light);
    const darkNav = buildNavigationTheme('dark', AppPalette.dark);

    expect(lightNav.dark).toBe(false);
    expect(darkNav.dark).toBe(true);
    expect(lightNav.colors.background).toBe(AppPalette.light.background);
    expect(darkNav.colors.background).toBe(AppPalette.dark.background);
  });

  it('persists theme preference under the expected AsyncStorage key', async () => {
    await AsyncStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, 'dark');
    const saved = await AsyncStorage.getItem(THEME_PREFERENCE_STORAGE_KEY);
    expect(parseThemePreference(saved)).toBe('dark');
  });
});
