import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type ExercisePickerParams = { mode: 'workout' | 'template'; templateId?: string };

export type WorkoutStackParamList = {
  WorkoutHome: undefined;
  ActiveWorkout: undefined;
  ExercisePicker: ExercisePickerParams;
};
export type TemplatesStackParamList = {
  TemplateList: undefined;
  TemplateEdit: { templateId: string };
  ExerciseLibrary: undefined;
  ExercisePicker: ExercisePickerParams;
};
export type HistoryStackParamList = {
  HistoryList: undefined;
  SessionDetail: { sessionId: string };
  ExerciseHistory: { exerciseId: string };
};
export type StatsStackParamList = {
  StatsHome: undefined;
  ExerciseProgress: { exerciseId: string };
  Bodyweight: undefined;
};
export type SettingsStackParamList = {
  Settings: undefined;
  Account: undefined;
  PrivacyPolicy: undefined;
};
export type RootTabParamList = {
  WorkoutTab: NavigatorScreenParams<WorkoutStackParamList>;
  TemplatesTab: NavigatorScreenParams<TemplatesStackParamList>;
  HistoryTab: NavigatorScreenParams<HistoryStackParamList>;
  StatsTab: NavigatorScreenParams<StatsStackParamList>;
  SettingsTab: NavigatorScreenParams<SettingsStackParamList>;
};

export type WorkoutScreenProps<S extends keyof WorkoutStackParamList> = NativeStackScreenProps<WorkoutStackParamList, S>;
export type TemplatesScreenProps<S extends keyof TemplatesStackParamList> = NativeStackScreenProps<TemplatesStackParamList, S>;
export type HistoryScreenProps<S extends keyof HistoryStackParamList> = NativeStackScreenProps<HistoryStackParamList, S>;
export type StatsScreenProps<S extends keyof StatsStackParamList> = NativeStackScreenProps<StatsStackParamList, S>;
export type SettingsScreenProps<S extends keyof SettingsStackParamList> = NativeStackScreenProps<SettingsStackParamList, S>;
/** ExercisePicker lives in both the Workout and Templates stacks. */
export type ExercisePickerScreenProps = WorkoutScreenProps<'ExercisePicker'> | TemplatesScreenProps<'ExercisePicker'>;
