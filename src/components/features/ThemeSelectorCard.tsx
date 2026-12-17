import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Card } from '@/components/ui';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import type { ThemePreference } from '@/types/theme';

interface ThemeOption {
  value: ThemePreference;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const THEME_OPTIONS: readonly ThemeOption[] = [
  { value: 'light', label: 'Light', icon: 'sunny-outline' },
  { value: 'dark', label: 'Dark', icon: 'moon-outline' },
  { value: 'system', label: 'System', icon: 'phone-portrait-outline' },
];

export interface ThemeSelectorCardProps {
  onPreferenceChange?: (preference: ThemePreference) => void;
}

/**
 * Allows users to manually switch between Light, Dark, and System themes.
 */
export function ThemeSelectorCard({ onPreferenceChange }: ThemeSelectorCardProps = {}) {
  const { preference, resolvedScheme, colors, setThemePreference } = useAppTheme();

  return (
    <Card>
      <View style={styles.header}>
        <View style={styles.titleWrap}>
          <AppText variant="heading">Appearance</AppText>
          <AppText variant="caption" color="textSecondary">
            Active theme: {resolvedScheme === 'dark' ? 'Dark' : 'Light'}
            {preference === 'system' ? ' (following device)' : ' (manual)'}
          </AppText>
        </View>
      </View>

      <View
        style={[
          styles.segmentedTrack,
          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
        ]}>
        {THEME_OPTIONS.map((option) => {
          const selected = preference === option.value;
          return (
            <Pressable
              key={option.value}
              testID={`theme-option-${option.value}`}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${option.label} theme`}
              onPress={() => {
                void setThemePreference(option.value);
                onPreferenceChange?.(option.value);
              }}
              style={({ pressed }) => [
                styles.segment,
                selected && {
                  backgroundColor: colors.surface,
                  borderColor: colors.borderStrong,
                },
                pressed && !selected && { opacity: 0.75 },
              ]}>
              <Ionicons
                name={option.icon}
                size={16}
                color={selected ? colors.primary : colors.textSecondary}
              />
              <AppText
                variant="caption"
                style={{
                  color: selected ? colors.text : colors.textSecondary,
                  fontWeight: selected ? '700' : '500',
                }}>
                {option.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  titleWrap: {
    gap: Spacing.xxs,
  },
  segmentedTrack: {
    flexDirection: 'row',
    padding: Spacing.xs,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  segment: {
    flex: 1,
    minHeight: Layout.minTouchTarget - 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: Spacing.sm,
  },
});
