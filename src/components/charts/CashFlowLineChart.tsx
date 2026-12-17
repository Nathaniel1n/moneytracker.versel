import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';

import { AppText } from '@/components/ui';
import type { ReportTrendBucket } from '@/finance/reports';
import { Spacing, useAppTheme } from '@/theme';

export interface CashFlowLineChartProps {
  buckets: readonly ReportTrendBucket[];
}

/**
 * Dual-series SVG line chart displaying Income and Expense trends across the selected period.
 */
export function CashFlowLineChart({ buckets }: CashFlowLineChartProps) {
  const { colors } = useAppTheme();
  const [chartWidth, setChartWidth] = useState(300);

  const hasAnyData = buckets.some((b) => b.incomeMinor > 0 || b.expenseMinor > 0);
  if (!hasAnyData || buckets.length < 2) {
    return (
      <AppText variant="caption" color="textSecondary">
        Trend lines require at least two time buckets with activity.
      </AppText>
    );
  }

  const height = 170;
  const paddingTop = 14;
  const paddingBottom = 26;
  const paddingX = 14;
  const plotWidth = Math.max(120, chartWidth - paddingX * 2);
  const plotHeight = height - paddingTop - paddingBottom;

  const maxMinor = Math.max(
    1,
    ...buckets.map((b) => Math.max(b.incomeMinor, b.expenseMinor)),
  );

  const stepX = plotWidth / Math.max(1, buckets.length - 1);

  const incomeCoords = buckets.map((b, i) => ({
    x: paddingX + stepX * i,
    y: paddingTop + plotHeight - (b.incomeMinor / maxMinor) * plotHeight,
    label: b.label,
    key: b.key,
  }));

  const expenseCoords = buckets.map((b, i) => ({
    x: paddingX + stepX * i,
    y: paddingTop + plotHeight - (b.expenseMinor / maxMinor) * plotHeight,
    key: b.key,
  }));

  const incomePoints = incomeCoords.map((p) => `${p.x},${p.y}`).join(' ');
  const expensePoints = expenseCoords.map((p) => `${p.x},${p.y}`).join(' ');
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
          <View style={[styles.lineSample, { backgroundColor: colors.income }]} />
          <AppText variant="caption" color="textSecondary">
            Income Trend
          </AppText>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.lineSample, { backgroundColor: colors.expense }]} />
          <AppText variant="caption" color="textSecondary">
            Expense Trend
          </AppText>
        </View>
      </View>

      <Svg width={chartWidth} height={height}>
        {[0, 0.5, 1].map((ratio) => {
          const y = paddingTop + plotHeight * (1 - ratio);
          return (
            <Line
              key={ratio}
              x1={paddingX}
              y1={y}
              x2={chartWidth - paddingX}
              y2={y}
              stroke={colors.border}
              strokeWidth={1}
              strokeDasharray={ratio > 0 ? '3,3' : undefined}
            />
          );
        })}

        <Polyline
          points={incomePoints}
          fill="none"
          stroke={colors.income}
          strokeWidth={2.5}
        />
        <Polyline
          points={expensePoints}
          fill="none"
          stroke={colors.expense}
          strokeWidth={2.5}
        />

        {incomeCoords.map((pt, idx) => (
          <React.Fragment key={`inc-${pt.key}`}>
            <Circle cx={pt.x} cy={pt.y} r={3.5} fill={colors.income} />
            {idx % labelStep === 0 ? (
              <SvgText
                x={pt.x}
                y={height - 6}
                fontSize={10}
                fill={colors.textMuted}
                textAnchor="middle">
                {pt.label}
              </SvgText>
            ) : null}
          </React.Fragment>
        ))}

        {expenseCoords.map((pt) => (
          <Circle key={`exp-${pt.key}`} cx={pt.x} cy={pt.y} r={3.5} fill={colors.expense} />
        ))}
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
  lineSample: {
    width: 14,
    height: 3,
    borderRadius: 2,
  },
});
