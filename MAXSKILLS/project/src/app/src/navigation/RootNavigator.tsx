import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { t } from '../i18n';
import ActiveWorkoutScreen from '../screens/workout/ActiveWorkoutScreen';
import ExercisePickerScreen from '../screens/workout/ExercisePickerScreen';
import WorkoutHomeScreen from '../screens/workout/WorkoutHomeScreen';
import ExerciseLibraryScreen from '../screens/templates/ExerciseLibraryScreen';
import TemplateEditScreen from '../screens/templates/TemplateEditScreen';
import TemplateListScreen from '../screens/templates/TemplateListScreen';
import ExerciseHistoryScreen from '../screens/history/ExerciseHistoryScreen';
import HistoryListScreen from '../screens/history/HistoryListScreen';
import SessionDetailScreen from '../screens/history/SessionDetailScreen';
import BodyweightScreen from '../screens/stats/BodyweightScreen';
import ExerciseProgressScreen from '../screens/stats/ExerciseProgressScreen';
import StatsHomeScreen from '../screens/stats/StatsHomeScreen';
import AccountScreen from '../screens/settings/AccountScreen';
import PrivacyPolicyScreen from '../screens/settings/PrivacyPolicyScreen';
import SettingsScreen from '../screens/settings/SettingsScreen';
import type {
  HistoryStackParamList, RootTabParamList, SettingsStackParamList, StatsStackParamList, TemplatesStackParamList, WorkoutStackParamList,
} from './types';

const Tab = createBottomTabNavigator<RootTabParamList>();
const WorkoutStack = createNativeStackNavigator<WorkoutStackParamList>();
const TemplatesStack = createNativeStackNavigator<TemplatesStackParamList>();
const HistoryStack = createNativeStackNavigator<HistoryStackParamList>();
const StatsStack = createNativeStackNavigator<StatsStackParamList>();
const SettingsStack = createNativeStackNavigator<SettingsStackParamList>();

// Screens render their own heading, so stack headers only carry the back button and title.
const WorkoutTab = () => (
  <WorkoutStack.Navigator>
    <WorkoutStack.Screen name="WorkoutHome" component={WorkoutHomeScreen} options={{ title: t('workout.home.title') }} />
    <WorkoutStack.Screen name="ActiveWorkout" component={ActiveWorkoutScreen} options={{ title: t('workout.active.title') }} />
    <WorkoutStack.Screen name="ExercisePicker" component={ExercisePickerScreen} options={{ title: t('workout.picker.title') }} />
  </WorkoutStack.Navigator>
);
const TemplatesTab = () => (
  <TemplatesStack.Navigator>
    <TemplatesStack.Screen name="TemplateList" component={TemplateListScreen} options={{ title: t('templates.list.title') }} />
    <TemplatesStack.Screen name="TemplateEdit" component={TemplateEditScreen} options={{ title: t('templates.edit.title') }} />
    <TemplatesStack.Screen name="ExerciseLibrary" component={ExerciseLibraryScreen} options={{ title: t('templates.library.title') }} />
    <TemplatesStack.Screen name="ExercisePicker" component={ExercisePickerScreen} options={{ title: t('workout.picker.title') }} />
  </TemplatesStack.Navigator>
);
const HistoryTab = () => (
  <HistoryStack.Navigator>
    <HistoryStack.Screen name="HistoryList" component={HistoryListScreen} options={{ title: t('history.list.title') }} />
    <HistoryStack.Screen name="SessionDetail" component={SessionDetailScreen} options={{ title: t('history.detail.title') }} />
    <HistoryStack.Screen name="ExerciseHistory" component={ExerciseHistoryScreen} options={{ title: t('history.exercise.title') }} />
  </HistoryStack.Navigator>
);
const StatsTab = () => (
  <StatsStack.Navigator>
    <StatsStack.Screen name="StatsHome" component={StatsHomeScreen} options={{ title: t('stats.home.title') }} />
    <StatsStack.Screen name="ExerciseProgress" component={ExerciseProgressScreen} options={{ title: t('stats.progress.title') }} />
    <StatsStack.Screen name="Bodyweight" component={BodyweightScreen} options={{ title: t('stats.bodyweight.title') }} />
  </StatsStack.Navigator>
);
const SettingsTab = () => (
  <SettingsStack.Navigator>
    <SettingsStack.Screen name="Settings" component={SettingsScreen} options={{ title: t('settings.title') }} />
    <SettingsStack.Screen name="Account" component={AccountScreen} options={{ title: t('settings.account.title') }} />
    <SettingsStack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={{ title: t('settings.privacy.title') }} />
  </SettingsStack.Navigator>
);

export function RootNavigator() {
  // headerShown=false: each tab's stack shows its own header. Text labels are always shown (not icon/colour only).
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, tabBarLabelPosition: 'below-icon', tabBarIcon: () => null }}>
      <Tab.Screen name="WorkoutTab" component={WorkoutTab} options={{ title: t('tabs.workout') }} />
      <Tab.Screen name="TemplatesTab" component={TemplatesTab} options={{ title: t('tabs.templates') }} />
      <Tab.Screen name="HistoryTab" component={HistoryTab} options={{ title: t('tabs.history') }} />
      <Tab.Screen name="StatsTab" component={StatsTab} options={{ title: t('tabs.stats') }} />
      <Tab.Screen name="SettingsTab" component={SettingsTab} options={{ title: t('tabs.settings') }} />
    </Tab.Navigator>
  );
}
