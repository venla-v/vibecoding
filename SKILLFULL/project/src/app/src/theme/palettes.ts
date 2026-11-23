/**
 * Colour palettes (NFR-2, NFR-4, NFR-6).
 * Every text/background pair used by the UI must reach WCAG AA (>= 4.5:1);
 * __tests__/theme.test.ts enforces this via TEXT_PAIRS.
 */
export interface Palette {
  background: string;
  surface: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  onPrimary: string;
  secondary: string;
  onSecondary: string;
  destructive: string;
  onDestructive: string;
  success: string;
  tabActive: string;
  tabInactive: string;
}

export type ColorSchemeName = 'light' | 'dark';

export const lightPalette: Palette = {
  background: '#FFFFFF',
  surface: '#F2F4F7',
  text: '#111418',
  textMuted: '#4A5361',
  border: '#8A94A3',
  primary: '#0B57D0',
  onPrimary: '#FFFFFF',
  secondary: '#E3E8EF',
  onSecondary: '#111418',
  destructive: '#B3261E',
  onDestructive: '#FFFFFF',
  success: '#1B6E2E',
  tabActive: '#0B57D0',
  tabInactive: '#4A5361',
};

export const darkPalette: Palette = {
  background: '#0E1116',
  surface: '#1A1F27',
  text: '#F2F4F7',
  textMuted: '#B8C0CC',
  border: '#5C6675',
  primary: '#8AB4F8',
  onPrimary: '#0E1116',
  secondary: '#2A313C',
  onSecondary: '#F2F4F7',
  destructive: '#F2B8B5',
  onDestructive: '#410E0B',
  success: '#7DD99A',
  tabActive: '#8AB4F8',
  tabInactive: '#B8C0CC',
};

export const palettes: Record<ColorSchemeName, Palette> = { light: lightPalette, dark: darkPalette };

/** [foreground, background] pairs that carry text; all must be >= 4.5:1. */
export const TEXT_PAIRS: ReadonlyArray<readonly [keyof Palette, keyof Palette]> = [
  ['text', 'background'],
  ['text', 'surface'],
  ['textMuted', 'background'],
  ['textMuted', 'surface'],
  ['onPrimary', 'primary'],
  ['onSecondary', 'secondary'],
  ['onDestructive', 'destructive'],
  ['primary', 'background'],
  ['primary', 'surface'],
  ['destructive', 'background'],
  ['success', 'background'],
  ['tabActive', 'surface'],
  ['tabInactive', 'surface'],
];

/** Spacing / sizing tokens. MIN_TOUCH = 48dp (Material) >= 44pt (Apple HIG). */
export const MIN_TOUCH = 48;
export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const fontSize = { body: 17, small: 15, title: 22, large: 28 } as const;
