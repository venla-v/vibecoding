import { useLocalSearchParams } from 'expo-router';
import { WorkoutDetailScreen } from '@/screens/history/WorkoutDetailScreen';

export default function WorkoutDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <WorkoutDetailScreen sessionId={String(id)} />;
}
