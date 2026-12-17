import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const PREFERENCES_STORAGE_KEY = 'moneytrack.app_preferences';

export interface AppPreferences {
  remindersEnabled: boolean;
  hideBalances: boolean;
}

const DEFAULT_PREFERENCES: AppPreferences = {
  remindersEnabled: false,
  hideBalances: false,
};

export interface PreferencesContextValue extends AppPreferences {
  setRemindersEnabled: (enabled: boolean) => Promise<void>;
  setHideBalances: (hidden: boolean) => Promise<void>;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES);

  useEffect(() => {
    let isMounted = true;

    async function hydrate() {
      try {
        const raw = await AsyncStorage.getItem(PREFERENCES_STORAGE_KEY);
        if (!raw || !isMounted) return;
        const parsed = JSON.parse(raw) as Partial<AppPreferences>;
        setPrefs({
          remindersEnabled: Boolean(parsed.remindersEnabled),
          hideBalances: Boolean(parsed.hideBalances),
        });
      } catch {
        // Fallback to defaults
      }
    }

    void hydrate();
    return () => {
      isMounted = false;
    };
  }, []);

  const updatePrefs = useCallback(async (patch: Partial<AppPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      void AsyncStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const setRemindersEnabled = useCallback(
    async (enabled: boolean) => {
      await updatePrefs({ remindersEnabled: enabled });
    },
    [updatePrefs],
  );

  const setHideBalances = useCallback(
    async (hidden: boolean) => {
      await updatePrefs({ hideBalances: hidden });
    },
    [updatePrefs],
  );

  const value = useMemo<PreferencesContextValue>(
    () => ({
      remindersEnabled: prefs.remindersEnabled,
      hideBalances: prefs.hideBalances,
      setRemindersEnabled,
      setHideBalances,
    }),
    [prefs, setRemindersEnabled, setHideBalances],
  );

  return (
    <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used inside PreferencesProvider');
  }
  return ctx;
}
