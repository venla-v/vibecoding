import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import type { GymDatabase } from '@gym/core';
import { AccountProvider, type AccountProviderProps } from './account/AccountProvider';
import { AppText, Screen } from './components';
import { DatabaseProvider, useDbMutation, useDbQuery } from './db/DatabaseProvider';
import { openAppDatabase } from './db/openAppDatabase';
import { setLocale, t } from './i18n';
import { RootNavigator } from './navigation/RootNavigator';
import { ThemeProvider, useTheme, type ThemePreference } from './theme/ThemeProvider';

function ThemedStatusBar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />;
}

function DbError({ error }: { error: Error }) {
  return (
    <Screen edges={['top', 'left', 'right', 'bottom']}>
      <AppText accessibilityRole="alert">{t('error.dbOpen', { message: error.message })}</AppText>
    </Screen>
  );
}

/** Applies the stored settings (theme NFR-4, language NFR-7) to the whole UI below it. */
function SettingsAppearance({ children }: { children: React.ReactNode }) {
  const settings = useDbQuery((db) => db.settings.get());
  const mutate = useDbMutation();
  const onPreferenceChange = React.useCallback((theme: ThemePreference) => mutate((db) => void db.settings.update({ theme })), [mutate]);
  setLocale(settings.language); // idempotent; unknown languages fall back to English
  return (
    <ThemeProvider preference={settings.theme} onPreferenceChange={onPreferenceChange}>
      <ThemedStatusBar />
      {children}
    </ThemeProvider>
  );
}

export interface AppProps {
  /** Tests inject a database; the real app opens expo-sqlite. */
  database?: GymDatabase;
  openDatabase?: () => GymDatabase;
  /** Tests inject a fake auth client / sync transport / connectivity (see AccountProvider). */
  account?: Omit<AccountProviderProps, 'children'>;
}

/** Composition root: providers + navigation. */
export function AppRoot({ database, openDatabase, account }: AppProps) {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      {/* Outer theme (system) only for the database error screen. */}
      <ThemeProvider>
        <DatabaseProvider database={database} open={openDatabase} renderError={(e) => <DbError error={e} />}>
          <SettingsAppearance>
            <AccountProvider {...account}>
              <RootNavigator />
            </AccountProvider>
          </SettingsAppearance>
        </DatabaseProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export default function App() {
  return <AppRoot openDatabase={openAppDatabase} />;
}
