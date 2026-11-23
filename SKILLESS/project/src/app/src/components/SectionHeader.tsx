import { AppText } from './AppText';

/** Section heading inside a screen (announced as a header). */
export function SectionHeader({ title }: { title: string }) {
  return <AppText variant="heading">{title}</AppText>;
}
