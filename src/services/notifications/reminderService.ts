import {
  AndroidImportance,
  SchedulableTriggerInputTypes,
  cancelScheduledNotificationAsync,
  getAllScheduledNotificationsAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

import type { RecurringTransactionRule } from '@/types/finance';
import { formatMinorUnits } from '@/utils/format';

export type ReminderPermissionStatus = 'granted' | 'denied' | 'undetermined' | 'unsupported';

const REMINDER_PREFIX = 'moneytrack-rec-';
const ANDROID_CHANNEL_ID = 'moneytrack-reminders';

/**
 * Configures foreground notification presentation behavior safely on native platforms.
 */
export function configureNotificationHandler(): void {
  if (Platform.OS === 'web') return;
  try {
    setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  } catch {
    // Safe fallback in headless or unsupported test environments
  }
}

export async function getReminderPermissionStatus(): Promise<ReminderPermissionStatus> {
  if (Platform.OS === 'web') return 'unsupported';
  try {
    const perms = await getPermissionsAsync();
    if (perms.granted) return 'granted';
    return perms.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unsupported';
  }
}

export async function requestReminderPermission(): Promise<ReminderPermissionStatus> {
  if (Platform.OS === 'web') return 'unsupported';
  try {
    if (Platform.OS === 'android') {
      await setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
        name: 'Recurring Payment Reminders',
        importance: AndroidImportance.DEFAULT,
      });
    }
    const result = await requestPermissionsAsync();
    if (result.granted) return 'granted';
    return result.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unsupported';
  }
}

/**
 * Re-schedules local reminders for active recurring rules at 09:00 AM on their next due date.
 * Cancels stale MoneyTrack reminders first to avoid duplicates.
 */
export async function syncRecurringReminders(
  rules: readonly RecurringTransactionRule[],
  remindersEnabled: boolean,
): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    const existing = await getAllScheduledNotificationsAsync();
    await Promise.all(
      existing
        .filter((req) => req.identifier.startsWith(REMINDER_PREFIX))
        .map((req) => cancelScheduledNotificationAsync(req.identifier)),
    );

    if (!remindersEnabled) return;

    const status = await getReminderPermissionStatus();
    if (status !== 'granted') return;

    const nowMs = Date.now();
    for (const rule of rules) {
      if (!rule.isActive || !rule.reminderEnabled) continue;

      const [y, m, d] = rule.nextRunDate.split('-').map((n) => Number.parseInt(n, 10));
      const triggerDate = new Date(y, (m || 1) - 1, d || 1, 9, 0, 0, 0);
      if (triggerDate.getTime() <= nowMs + 60_000) continue;

      await scheduleNotificationAsync({
        identifier: `${REMINDER_PREFIX}${rule.id}`,
        content: {
          title: `Upcoming ${rule.transactionType === 'income' ? 'Income' : 'Payment'}: ${rule.title}`,
          body: `${formatMinorUnits(rule.amountMinor, rule.currency)} scheduled for ${rule.nextRunDate}`,
          data: { ruleId: rule.id },
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
          channelId: Platform.OS === 'android' ? ANDROID_CHANNEL_ID : undefined,
        },
      });
    }
  } catch {
    // Keep app operational even if OS notification scheduler is unavailable
  }
}
