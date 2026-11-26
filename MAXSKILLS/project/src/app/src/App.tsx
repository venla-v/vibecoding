import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from './components';
import { AppDataProvider } from './data/AppDataContext';
import type { KeyValueStorage } from './data/storage';
import { RootNavigator } from './navigation/RootNavigator';
import { SyncProvider } from './sync/SyncContext';
import { useTheme } from './theme';

export default function App({ storage }: { storage?: KeyValueStorage }) {
  const theme = useTheme();
  const base = theme.dark ? DarkTheme : DefaultTheme;
  const { colors } = theme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, primary: colors.primary, background: colors.background, card: colors.surface, text: colors.text, border: colors.border, notification: colors.danger },
  };
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <AppDataProvider storage={storage}>
          <SyncProvider>
            <NavigationContainer theme={navTheme}>
              <RootNavigator />
            </NavigationContainer>
          </SyncProvider>
        </AppDataProvider>
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}
