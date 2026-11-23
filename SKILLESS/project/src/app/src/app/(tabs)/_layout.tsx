import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import { useT } from '@/i18n';
import { useTheme } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

function icon(name: IconName) {
  return ({ color, size }: { color: string | import('react-native').ColorValue; size: number }) => (
    <Ionicons name={name} size={size} color={color as string} />
  );
}

/** Bottom tabs. Labels are always visible, so the active tab is not shown by colour alone (NFR-6). */
export default function TabsLayout() {
  const t = useT();
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.separator },
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        tabBarLabelStyle: { fontSize: 12 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.workout'), tabBarIcon: icon('barbell-outline'), tabBarButtonTestID: 'tab-workout' }} />
      <Tabs.Screen name="templates" options={{ title: t('tabs.templates'), tabBarIcon: icon('list-outline'), tabBarButtonTestID: 'tab-templates' }} />
      <Tabs.Screen name="history" options={{ title: t('tabs.history'), tabBarIcon: icon('time-outline'), tabBarButtonTestID: 'tab-history' }} />
      <Tabs.Screen name="stats" options={{ title: t('tabs.stats'), tabBarIcon: icon('stats-chart-outline'), tabBarButtonTestID: 'tab-stats' }} />
      <Tabs.Screen name="settings" options={{ title: t('tabs.settings'), tabBarIcon: icon('settings-outline'), tabBarButtonTestID: 'tab-settings' }} />
    </Tabs>
  );
}
