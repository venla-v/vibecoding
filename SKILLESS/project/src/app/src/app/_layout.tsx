import { Stack } from 'expo-router';
import { AppProviders } from '@/AppProviders';
import { useT } from '@/i18n';

/** Root navigator: tabs + stack routes. Screen content lives in src/screens/. */
export default function RootLayout() {
  return (
    <AppProviders>
      <RootStack />
    </AppProviders>
  );
}

function RootStack() {
  const t = useT();
  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('common.appName') }} />
      <Stack.Screen name="exercises" options={{ title: t('exercises.title') }} />
      <Stack.Screen name="template/[id]" options={{ title: t('templates.editorTitle') }} />
      <Stack.Screen name="workout/active" options={{ title: t('workout.activeTitle') }} />
      <Stack.Screen name="workout/[id]" options={{ title: t('workout.detailTitle') }} />
      <Stack.Screen name="exercise/[id]" options={{ title: t('history.exerciseHistoryTitle') }} />
      <Stack.Screen name="bodyweight" options={{ title: t('bodyweight.title') }} />
      <Stack.Screen name="account" options={{ title: t('account.title') }} />
      <Stack.Screen name="privacy" options={{ title: t('account.privacyTitle') }} />
    </Stack>
  );
}
