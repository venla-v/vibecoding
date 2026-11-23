import { useLocalSearchParams } from 'expo-router';
import { TemplateEditorScreen } from '@/screens/templates/TemplateEditorScreen';

export default function TemplateEditorRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TemplateEditorScreen templateId={String(id)} />;
}
