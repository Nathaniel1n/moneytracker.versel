import React from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { Layout, Spacing, useAppTheme } from '@/theme';

export interface ScreenContainerProps {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  bottomPadding?: number;
  contentContainerStyle?: ScrollViewProps['contentContainerStyle'];
}

/**
 * Responsive safe-area container that centers content up to Layout.maxContentWidth
 * on larger screens while preserving natural edge-to-edge scrolling on phones.
 */
export function ScreenContainer({
  children,
  scroll = true,
  edges = ['top', 'left', 'right'],
  bottomPadding = 96,
  contentContainerStyle,
}: ScreenContainerProps) {
  const { colors } = useAppTheme();

  const innerContent = (
    <View style={[styles.inner, { paddingBottom: bottomPadding }]}>{children}</View>
  );

  return (
    <SafeAreaView edges={edges} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      {scroll ? (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, contentContainerStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          {innerContent}
        </ScrollView>
      ) : (
        <View style={[styles.scrollContent, styles.flexFill]}>{innerContent}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.sm,
  },
  flexFill: {
    flex: 1,
  },
  inner: {
    width: '100%',
    maxWidth: Layout.maxContentWidth,
    gap: Spacing.base,
  },
});
