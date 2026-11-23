import { AppText } from './AppText';

/** Inline error message, announced to screen readers. */
export function ErrorText({ children }: { children?: string | null }) {
  if (!children) return null;
  return (
    <AppText tone="danger" accessibilityRole="alert" accessibilityLiveRegion="assertive">
      {children}
    </AppText>
  );
}
