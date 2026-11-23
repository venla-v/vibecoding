import { useMemo, type ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { AccountProvider, type AccountConfig } from '@/account';
import { ToastProvider } from '@/components';
import { LoadingScreen } from '@/screens/shared/LoadingScreen';
import { StoreProvider, selectSettings, selectStatus, useAppStore, useAppStoreApi, type AppStore } from '@/store';
import { ThemeProvider, useTheme } from '@/theme';

function ThemedNavigation({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const navTheme = useMemo(() => {
    const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: theme.scheme === 'dark',
      colors: {
        ...base.colors,
        primary: theme.colors.primary,
        background: theme.colors.background,
        card: theme.colors.background,
        text: theme.colors.text,
        border: theme.colors.separator,
        notification: theme.colors.danger,
      },
    };
  }, [theme]);
  return (
    <NavigationThemeProvider value={navTheme}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {children}
    </NavigationThemeProvider>
  );
}

function SettingsTheme({ children }: { children: ReactNode }) {
  const settings = useAppStore(selectSettings);
  return <ThemeProvider preference={settings.theme}>{children}</ThemeProvider>;
}

/** Renders children only once the local data is loaded (NFR-8: shows a spinner meanwhile). */
export function HydrationGate({ children }: { children: ReactNode }) {
  const status = useAppStore(selectStatus);
  const loadError = useAppStore((s) => s.loadError);
  const api = useAppStoreApi();
  if (status === 'ready') return <>{children}</>;
  if (status === 'error') return <LoadingScreen error={loadError} onRetry={() => void api.getState().actions.hydrate()} />;
  return <LoadingScreen />;
}

/**
 * All app-wide providers: store (persistent, offline), theme, navigation theme, safe area, toasts,
 * and the optional account/sync layer (started once local data is loaded).
 */
export function AppProviders({ children, store, account }: { children: ReactNode; store?: AppStore; account?: AccountConfig }) {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StoreProvider store={store}>
        <SettingsTheme>
          <ThemedNavigation>
            <ToastProvider>
              <HydrationGate>
                <AccountProvider config={account}>{children}</AccountProvider>
              </HydrationGate>
            </ToastProvider>
          </ThemedNavigation>
        </SettingsTheme>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
