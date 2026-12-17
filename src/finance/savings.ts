import { Decimal } from 'decimal.js';

import { sumMinorUnitsExact } from '@/finance/currency';
import type { SavingsContribution, SavingsGoal } from '@/types/finance';

export interface SavingsGoalProgress {
  goal: SavingsGoal;
  contributedMinor: number;
  remainingMinor: number;
  percentage: number;
  isCompleted: boolean;
  contributions: SavingsContribution[];
}

/**
 * Computes exact progress for each savings goal from its recorded contributions.
 */
export function computeSavingsGoalProgressList(
  goals: readonly SavingsGoal[],
  contributions: readonly SavingsContribution[],
): SavingsGoalProgress[] {
  return goals.map((goal) => {
    const goalContributions = contributions
      .filter((c) => c.goalId === goal.id && c.currency === goal.currency)
      .sort((a, b) => b.contributedAt.localeCompare(a.contributedAt));

    const contributedMinor = sumMinorUnitsExact(
      goalContributions.map((c) => c.amountMinor),
    );
    const remainingMinor = Math.max(0, goal.targetMinor - contributedMinor);

    const rawPct =
      goal.targetMinor > 0
        ? new Decimal(contributedMinor)
            .div(goal.targetMinor)
            .mul(100)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
            .toNumber()
        : 0;

    return {
      goal,
      contributedMinor,
      remainingMinor,
      percentage: Math.min(100, rawPct),
      isCompleted: contributedMinor >= goal.targetMinor,
      contributions: goalContributions,
    };
  });
}
