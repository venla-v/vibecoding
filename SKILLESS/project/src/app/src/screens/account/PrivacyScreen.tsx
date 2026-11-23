import { AppText, Card, ScreenContainer } from '@/components';
import { useT } from '@/i18n';

/** Short in-app privacy summary (NFR-24). Route: src/app/privacy.tsx. Full policy: PRIVACY.md. */
export function PrivacyScreen() {
  const t = useT();
  const paragraphs = ['p1', 'p2', 'p3', 'p4', 'p5'] as const;
  return (
    <ScreenContainer testID="screen-privacy">
      <Card>
        {paragraphs.map((p) => (
          <AppText key={p}>{t(`account.privacyBody.${p}`)}</AppText>
        ))}
      </Card>
    </ScreenContainer>
  );
}
