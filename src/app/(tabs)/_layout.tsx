import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import React from 'react';
import { Platform, StyleSheet, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddTransactionFab } from '@/components/ui';
import { Layout, useAppTheme } from '@/theme';

type TabIconName = keyof typeof Ionicons.glyphMap;

function renderTabIcon(
  focusedName: TabIconName,
  unfocusedName: TabIconName,
  focused: boolean,
  color: ColorValue,
  fallbackColor: string,
  size: number,
) {
  const iconColor = typeof color === 'string' ? color : fallbackColor;
  return <Ionicons name={focused ? focusedName : unfocusedName} size={size} color={iconColor} />;
}

/**
 * Primary 5-tab bottom navigation for MoneyTrack with a clearly visible Add Transaction button.
 */
export default function TabsLayout() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const tabBarTotalHeight = (Layout.tabBarHeight ?? 64) + insets.bottom;

  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.tabActive,
          tabBarInactiveTintColor: colors.tabInactive,
          tabBarStyle: {
            backgroundColor: colors.tabBarBackground,
            borderTopColor: colors.tabBarBorder,
            borderTopWidth: 1,
            height: tabBarTotalHeight,
            paddingTop: 6,
            paddingBottom: Math.max(insets.bottom, Platform.OS === 'web' ? 8 : 6),
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '600',
          },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ focused, color, size }) =>
              renderTabIcon(
                'home',
                'home-outline',
                focused,
                color,
                focused ? colors.tabActive : colors.tabInactive,
                size,
              ),
          }}
        />
        <Tabs.Screen
          name="transactions"
          options={{
            title: 'Transactions',
            tabBarIcon: ({ focused, color, size }) =>
              renderTabIcon(
                'swap-horizontal',
                'swap-horizontal-outline',
                focused,
                color,
                focused ? colors.tabActive : colors.tabInactive,
                size,
              ),
          }}
        />
        <Tabs.Screen
          name="budgets"
          options={{
            title: 'Budgets',
            tabBarIcon: ({ focused, color, size }) =>
              renderTabIcon(
                'pie-chart',
                'pie-chart-outline',
                focused,
                color,
                focused ? colors.tabActive : colors.tabInactive,
                size,
              ),
          }}
        />
        <Tabs.Screen
          name="reports"
          options={{
            title: 'Reports',
            tabBarIcon: ({ focused, color, size }) =>
              renderTabIcon(
                'bar-chart',
                'bar-chart-outline',
                focused,
                color,
                focused ? colors.tabActive : colors.tabInactive,
                size,
              ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ focused, color, size }) =>
              renderTabIcon(
                'person',
                'person-outline',
                focused,
                color,
                focused ? colors.tabActive : colors.tabInactive,
                size,
              ),
          }}
        />
      </Tabs>

      <AddTransactionFab
        onPress={() => {
          router.push('/add-transaction');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
