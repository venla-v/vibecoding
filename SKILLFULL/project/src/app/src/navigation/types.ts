import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type TabParamList = {
  WorkoutTab: undefined;
  TemplatesTab: undefined;
  HistoryTab: undefined;
  StatsTab: undefined;
  SettingsTab: undefined;
};

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  ActiveWorkout: undefined;
  TemplateEditor: { templateId?: string } | undefined;
  /** `purpose` tells the picker where the chosen exercise goes. */
  ExercisePicker: { purpose: 'workout' | 'template'; templateId?: string } | undefined;
  SessionDetail: { sessionId: string };
  ExerciseHistory: { exerciseId: string };
  Bodyweight: undefined;
  Account: undefined;
  // --- T-012 ---
  Export: undefined;
  PrivacyPolicy: undefined;
  SyncConflicts: undefined;
};

export type RootStackScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;

export type TabScreenProps<T extends keyof TabParamList> = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;
