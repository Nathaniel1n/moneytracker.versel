import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * Accessible button component supporting loading states, icons, and semantic variants.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  accessibilityLabel,
  testID,
}: ButtonProps) {
  const { colors } = useAppTheme();
  const isDisabled = disabled || loading;

  const getColors = () => {
    switch (variant) {
      case 'primary':
        return {
          bg: colors.primary,
          bgPressed: colors.primaryPressed,
          text: colors.onPrimary,
          border: 'transparent',
        };
      case 'secondary':
        return {
          bg: colors.primarySoft,
          bgPressed: colors.primarySoft,
          text: colors.primary,
          border: 'transparent',
        };
      case 'outline':
        return {
          bg: 'transparent',
          bgPressed: colors.surfaceMuted,
          text: colors.text,
          border: colors.borderStrong,
        };
      case 'ghost':
        return {
          bg: 'transparent',
          bgPressed: colors.surfaceMuted,
          text: colors.primary,
          border: 'transparent',
        };
      case 'danger':
        return {
          bg: colors.danger,
          bgPressed: colors.expense,
          text: '#FFFFFF',
          border: 'transparent',
        };
    }
  };

  const palette = getColors();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        size === 'lg' ? styles.sizeLg : styles.sizeMd,
        fullWidth && styles.fullWidth,
        {
          backgroundColor: pressed ? palette.bgPressed : palette.bg,
          borderColor: palette.border,
          borderWidth: palette.border === 'transparent' ? 0 : 1,
          opacity: isDisabled ? 0.55 : pressed ? 0.92 : 1,
        },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={palette.text} />
      ) : (
        <View style={styles.content}>
          {icon ? <Ionicons name={icon} size={18} color={palette.text} /> : null}
          <AppText
            variant="bodyMedium"
            style={[styles.label, { color: palette.text }]}
            numberOfLines={1}>
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: Layout.minTouchTarget,
    borderRadius: Radii.md,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
  },
  sizeMd: {
    paddingVertical: Spacing.sm + 2,
  },
  sizeLg: {
    paddingVertical: Spacing.md + 2,
  },
  fullWidth: {
    width: '100%',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  label: {
    fontWeight: '600',
  },
});
