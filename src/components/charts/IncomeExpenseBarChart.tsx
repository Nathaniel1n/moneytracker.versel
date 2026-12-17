import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { AppText } from '@/components/ui';
import type { ReportTrendBucket } from '@/finance/reports';
import { Spacing, useAppTheme } from '@/theme';
import { formatMinorUnits } from '@/utils/format';

export interface IncomeExpenseBarChartProps {
  buckets: readonly ReportTrendBucket[];
  currency: string;
}

/**
 * Grouped SVG bar chart comparing Income vs Expenses across report time buckets.
 */
export function IncomeExpenseBarChart({ buckets, currency }: IncomeExpenseBarChartProps) {
  const { colors } = useAppTheme();
  const [chartWidth, setChartWidth] = useState(300);

  const hasAnyData = buckets.some((b) => b.incomeMinor > 0 || b.expenseMinor > 0);
  if (!hasAnyData) {
    return (
      <AppText variant="caption" color="textSecondary">
        No income or expense activity in this period to chart.
      </AppText>
    );
  }

  const height = 180;
  const paddingTop = 14;
  const paddingBottom = 26;
  const paddingLeft = 6;
  const paddingRight = 6;
  const plotWidth = Math.max(120, chartWidth - paddingLeft - paddingRight);
  const plotHeight = height - paddingTop - paddingBottom;

  const maxMinor = Math.max(
    1,
    ...buckets.map((b) => Math.max(b.incomeMinor, b.expenseMinor)),
  );

  const groupWidth = plotWidth / Math.max(1, buckets.length);
  const barWidth = Math.max(4, Math.min(14, groupWidth * 0.3));
  const gapBetweenBars = Math.max(2, barWidth * 0.25);

  const labelStep = buckets.length > 8 ? 2 : 1;

  return (
    <View
      style={styles.wrapper}
      onLayout={(e) => {
        const w = Math.floor(e.nativeEvent.layout.width);
        if (w > 0 && w !== chartWidth) setChartWidth(w);
      }}>
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: colors.income }]} />
          <AppText variant="caption" color="textSecondary">
            Income
          </AppText>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: colors.expense }]} />
          <AppText variant="caption" color="textSecondary">
            Expenses
          </AppText>
        </View>
        <AppText variant="caption" color="textMuted" style={styles.peakText}>
          Peak: {formatMinorUnits(maxMinor, currency)}
        </AppText>
      </View>

      <Svg width={chartWidth} height={height}>
        {[0, 0.5, 1].map((ratio) => {
          const y = paddingTop + plotHeight * (1 - ratio);
          return (
            <Line
              key={ratio}
              x1={paddingLeft}
              y1={y}
              x2={chartWidth - paddingRight}
              y2={y}
              stroke={colors.border}
              strokeWidth={1}
              strokeDasharray={ratio > 0 ? '3,3' : undefined}
            />
          );
        })}

        {buckets.map((bucket, idx) => {
          const groupCenterX = paddingLeft + groupWidth * idx + groupWidth / 2;
          const incH = (bucket.incomeMinor / maxMinor) * plotHeight;
          const expH = (bucket.expenseMinor / maxMinor) * plotHeight;

          const incX = groupCenterX - barWidth - gapBetweenBars / 2;
          const expX = groupCenterX + gapBetweenBars / 2;

          return (
            <React.Fragment key={bucket.key}>
              {bucket.incomeMinor > 0 ? (
                <Rect
                  x={incX}
                  y={paddingTop + plotHeight - incH}
                  width={barWidth}
                  height={Math.max(2, incH)}
                  rx={3}
                  fill={colors.income}
                />
              ) : null}
              {bucket.expenseMinor > 0 ? (
                <Rect
                  x={expX}
                  y={paddingTop + plotHeight - expH}
                  width={barWidth}
                  height={Math.max(2, expH)}
                  rx={3}
                  fill={colors.expense}
                />
              ) : null}
              {idx % labelStep === 0 ? (
                <SvgText
                  x={groupCenterX}
                  y={height - 6}
                  fontSize={10}
                  fill={colors.textMuted}
                  textAnchor="middle">
                  {bucket.label}
                </SvgText>
              ) : null}
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: Spacing.xs,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  peakText: {
    marginLeft: 'auto',
  },
});
