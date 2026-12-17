import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { AppText } from '@/components/ui';
import type { CategorySpendingItem } from '@/finance/ledger';
import { Spacing, useAppTheme } from '@/theme';
import { formatMinorUnits } from '@/utils/format';

export interface CategoryDonutChartProps {
  breakdown: readonly CategorySpendingItem[];
  totalExpensesMinor: number;
  currency: string;
}

/**
 * SVG donut chart + proportional legend displaying category spending breakdown.
 */
export function CategoryDonutChart({
  breakdown,
  totalExpensesMinor,
  currency,
}: CategoryDonutChartProps) {
  const { colors } = useAppTheme();

  if (breakdown.length === 0 || totalExpensesMinor <= 0) {
    return (
      <AppText variant="caption" color="textSecondary">
        No category spending recorded for this period.
      </AppText>
    );
  }

  const size = 148;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const { items: segments } = breakdown.reduce<{
    items: (typeof breakdown[number] & { segmentLength: number; dashOffset: number })[];
    offset: number;
  }>(
    (acc, item) => {
      const ratio = item.amountMinor / totalExpensesMinor;
      const segmentLength = ratio * circumference;
      const dashOffset = -acc.offset;
      return {
        items: [...acc.items, { ...item, segmentLength, dashOffset }],
        offset: acc.offset + segmentLength,
      };
    },
    { items: [], offset: 0 },
  );

  return (
    <View style={styles.container}>
      <View style={styles.donutWrap}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={colors.surfaceMuted}
            strokeWidth={strokeWidth}
            fill="none"
          />
          {segments.map((seg) => (
            <Circle
              key={seg.categoryId ?? seg.categoryName}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={seg.color}
              strokeWidth={strokeWidth}
              strokeDasharray={`${seg.segmentLength} ${circumference}`}
              strokeDashoffset={seg.dashOffset}
              strokeLinecap="butt"
              rotation={-90}
              origin={`${size / 2}, ${size / 2}`}
              fill="none"
            />
          ))}
        </Svg>

        <View style={styles.centerLabel}>
          <AppText variant="caption" color="textMuted">
            Net Spent
          </AppText>
          <AppText variant="bodyMedium" tabularNums style={styles.centerAmount}>
            {formatMinorUnits(totalExpensesMinor, currency)}
          </AppText>
        </View>
      </View>

      <View style={styles.legend}>
        {breakdown.map((item) => (
          <View key={item.categoryId ?? item.categoryName} style={styles.legendRow}>
            <View style={[styles.swatch, { backgroundColor: item.color }]} />
            <AppText variant="caption" numberOfLines={1} style={styles.legendName}>
              {item.categoryName}
            </AppText>
            <AppText variant="caption" tabularNums color="textSecondary">
              {formatMinorUnits(item.amountMinor, currency)} ({item.percentage}%)
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.base,
  },
  donutWrap: {
    width: 148,
    height: 148,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerLabel: {
    position: 'absolute',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
  },
  centerAmount: {
    fontWeight: '700',
    textAlign: 'center',
  },
  legend: {
    flex: 1,
    minWidth: 180,
    gap: Spacing.xs,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendName: {
    flex: 1,
  },
});
