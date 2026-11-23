import { useLocalSearchParams } from 'expo-router';
import { ExercisePickerScreen } from '@/screens/exercises/ExercisePickerScreen';

export default function ExercisesRoute() {
  const { templateId, sessionId } = useLocalSearchParams<{ templateId?: string; sessionId?: string }>();
  return <ExercisePickerScreen templateId={templateId} sessionId={sessionId} />;
}
