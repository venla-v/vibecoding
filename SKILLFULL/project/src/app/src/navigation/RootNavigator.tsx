import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer, type Theme as NavTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { t } from '../i18n';
import { fontSize } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { AccountScreen } from '../screens/AccountScreen';
import { ActiveWorkoutScreen } from '../screens/ActiveWorkoutScreen';
import { BodyweightScreen } from '../screens/BodyweightScreen';
import { ExerciseHistoryScreen } from '../screens/ExerciseHistoryScreen';
import { ExercisePickerScreen } from '../screens/ExercisePickerScreen';
import { ExportScreen } from '../screens/ExportScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { PrivacyPolicyScreen } from '../screens/PrivacyPolicyScreen';
import { SessionDetailScreen } from '../screens/SessionDetailScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { StatsScreen } from '../screens/StatsScreen';
import { SyncConflictsScreen } from '../screens/SyncConflictsScreen';
import { TemplateEditorScreen } from '../screens/TemplateEditorScreen';
import { TemplatesScreen } from '../screens/TemplatesScreen';
import { WorkoutScreen } from '../screens/WorkoutScreen';
import type { RootStackParamList, TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function Tabs() {
  const { colors } = useTheme();
  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: colors.tabActive,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: fontSize.small, fontWeight: '600' },
        // No icons yet: the always-visible text label carries the meaning (NFR-6).
        tabBarIcon: () => null,
        tabBarIconStyle: { display: 'none' },
        tabBarItemStyle: { minHeight: 48 },
      }}
    >
      <Tab.Screen name="WorkoutTab" component={WorkoutScreen} options={{ title: t('tabs.workout'), tabBarAccessibilityLabel: t('tabs.workout') }} />
      <Tab.Screen name="TemplatesTab" component={TemplatesScreen} options={{ title: t('tabs.templates'), tabBarAccessibilityLabel: t('tabs.templates') }} />
      <Tab.Screen name="HistoryTab" component={HistoryScreen} options={{ title: t('tabs.history'), tabBarAccessibilityLabel: t('tabs.history') }} />
      <Tab.Screen name="StatsTab" component={StatsScreen} options={{ title: t('tabs.stats'), tabBarAccessibilityLabel: t('tabs.stats') }} />
      <Tab.Screen name="SettingsTab" component={SettingsScreen} options={{ title: t('tabs.settings'), tabBarAccessibilityLabel: t('tabs.settings') }} />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const { scheme, colors } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme: NavTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.destructive,
    },
  };
  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator>
        <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false, title: t('app.name') }} />
        <Stack.Screen name="ActiveWorkout" component={ActiveWorkoutScreen} options={{ title: t('screen.activeWorkout.title') }} />
        <Stack.Screen name="TemplateEditor" component={TemplateEditorScreen} options={{ title: t('screen.templateEditor.title') }} />
        <Stack.Screen name="ExercisePicker" component={ExercisePickerScreen} options={{ title: t('screen.exercisePicker.title'), presentation: 'modal' }} />
        <Stack.Screen name="SessionDetail" component={SessionDetailScreen} options={{ title: t('screen.sessionDetail.title') }} />
        <Stack.Screen name="ExerciseHistory" component={ExerciseHistoryScreen} options={{ title: t('screen.exerciseHistory.title') }} />
        <Stack.Screen name="Bodyweight" component={BodyweightScreen} options={{ title: t('screen.bodyweight.title') }} />
        <Stack.Screen name="Account" component={AccountScreen} options={{ title: t('screen.account.title') }} />
        <Stack.Screen name="Export" component={ExportScreen} options={{ title: t('screen.export.title') }} />
        <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={{ title: t('screen.privacy.title') }} />
        <Stack.Screen name="SyncConflicts" component={SyncConflictsScreen} options={{ title: t('screen.conflicts.title') }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
