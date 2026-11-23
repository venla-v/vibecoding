import type { ColorTokens } from '@/theme';

/**
 * Series colours from theme tokens (all AA against the background in light and dark).
 * Colour is never the only cue: series also differ by dash pattern and marker shape (NFR-6).
 */
export function seriesColor(colors: ColorTokens, index: number): string {
  const palette = [colors.primary, colors.warning, colors.success, colors.danger, colors.text];
  return palette[((index % palette.length) + palette.length) % palette.length]!;
}

export const DASH = '6,4';
