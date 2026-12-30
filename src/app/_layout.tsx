import {
  Stack,
  ThemeProvider as NavigationThemeProvider,
  useRouter,
  useSegments,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LoadingState } from '@/components/ui';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { FinanceProvider } from '@/features/finance/FinanceContext';
import { PreferencesProvider } from '@/features/settings/PreferencesContext';
import { configureNotificationHandler } from '@/services/notifications/reminderService';
import { AppThemeProvider, useAppTheme } from '@/theme';

SplashScreen.preventAutoHideAsync();
configureNotificationHandler();

function RootNavigator() {
  const { navigationTheme, isDark, isHydrated, colors } = useAppTheme();
  const { status, isRecoveryMode, verifyingRecovery } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isHydrated && status !== 'loading') {
      void SplashScreen.hideAsync();
    }
  }, [isHydrated, status]);

  useEffect(() => {
    if (!isHydrated || status === 'loading') {
      return;
    }

    const segmentList: string[] = segments;
    const firstSegment = segmentList[0];
    const secondSegment = segmentList[1];
    const inAuthGroup = firstSegment === '(auth)';

    if (isRecoveryMode || verifyingRecovery) {
      if (!(inAuthGroup && secondSegment === 'reset-password')) {
        router.replace('/(auth)/reset-password');
      }
      return;
    }

    if (status !== 'authenticated') {
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
      return;
    }

    if (inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [isHydrated, status, isRecoveryMode, verifyingRecovery, segments, router]);

  if (!isHydrated || status === 'loading') {
    return (
      <View style={[styles.loadingRoot, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <LoadingState message="Restoring secure session..." />
      </View>
    );
  }

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="add-transaction"
          options={{
            presentation: 'modal',
            headerShown: false,
          }}
        />
        <Stack.Screen name="accounts" options={{ headerShown: false }} />
        <Stack.Screen name="categories" options={{ headerShown: false }} />
        <Stack.Screen name="groups" options={{ headerShown: false }} />
        <Stack.Screen name="group/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="recurring" options={{ headerShown: false }} />
        <Stack.Screen name="sms-import" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
        <Stack.Screen name="transaction/[id]" options={{ headerShown: false }} />
      </Stack>
    </NavigationThemeProvider>
  );
}

/**
 * Root application layout providing safe areas, MoneyTrack theming,
 * Supabase authentication state, and protected route gating.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppThemeProvider>
        <PreferencesProvider>
          <AuthProvider>
            <FinanceProvider>
              <RootNavigator />
            </FinanceProvider>
          </AuthProvider>
        </PreferencesProvider>
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
