import { StyleSheet, Text, type TextProps } from 'react-native';

import { Typography, type TypographyVariant, useAppTheme } from '@/theme';
import type { AppColorKey } from '@/types/theme';

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  color?: AppColorKey;
  tabularNums?: boolean;
}

/**
 * Typography primitive bound to MoneyTrack's design tokens and active theme.
 */
export function AppText({
  style,
  variant = 'body',
  color = 'text',
  tabularNums = false,
  ...rest
}: AppTextProps) {
  const { colors } = useAppTheme();

  return (
    <Text
      style={[
        { color: colors[color] },
        Typography[variant],
        tabularNums && styles.tabularNums,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  tabularNums: {
    fontVariant: ['tabular-nums'],
  },
});
