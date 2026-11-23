import { EmptyState, ScreenContainer } from '@/components';
import { useT } from '@/i18n';

/** Temporary content for screens that later tasks implement. */
export function PlaceholderScreen({ title, testID }: { title: string; testID?: string }) {
  const t = useT();
  return (
    <ScreenContainer testID={testID}>
      <EmptyState title={title} message={t('common.comingSoon')} icon="construct-outline" />
    </ScreenContainer>
  );
}
