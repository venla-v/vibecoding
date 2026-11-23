import { useLocalSearchParams } from 'expo-router';
import { ExerciseHistoryScreen } from '@/screens/history/ExerciseHistoryScreen';

export default function ExerciseHistoryRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ExerciseHistoryScreen exerciseId={String(id)} />;
}
