import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Card } from '@/components/ui';
import { Radii, Spacing, useAppTheme } from '@/theme';

export interface SupabaseSetupNoticeProps {
  reason?: string;
}

/**
 * Honest setup notice displayed when Supabase environment variables are not yet configured.
 */
export function SupabaseSetupNotice({ reason }: SupabaseSetupNoticeProps) {
  const { colors } = useAppTheme();

  return (
    <Card padding="lg" style={{ borderColor: colors.warning }}>
      <View style={styles.headerRow}>
        <View style={[styles.iconWrap, { backgroundColor: colors.warningSoft }]}>
          <Ionicons name="key-outline" size={20} color={colors.warning} />
        </View>
        <Badge label="Configuration Required" tone="warning" />
      </View>

      <View style={styles.body}>
        <AppText variant="heading">Connect Your Supabase Project</AppText>
        <AppText variant="body" color="textSecondary">
          {reason ??
            'Add your Supabase project credentials to enable authentication and cloud database protection.'}
        </AppText>
        <View style={[styles.stepsBox, { backgroundColor: colors.surfaceMuted }]}>
          <AppText variant="caption" color="textSecondary">
            1. Copy <AppText variant="mono">.env.example</AppText> to{' '}
            <AppText variant="mono">.env</AppText>.
          </AppText>
          <AppText variant="caption" color="textSecondary">
            2. Set <AppText variant="mono">EXPO_PUBLIC_SUPABASE_URL</AppText> and{' '}
            <AppText variant="mono">EXPO_PUBLIC_SUPABASE_ANON_KEY</AppText>.
          </AppText>
          <AppText variant="caption" color="textSecondary">
            3. Run the SQL files in <AppText variant="mono">supabase/migrations/</AppText> on your
            Supabase project, then restart Expo with <AppText variant="mono">npx expo start -c</AppText>.
          </AppText>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    gap: Spacing.sm,
  },
  stepsBox: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
});
