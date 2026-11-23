/**
 * Design tokens (NFR-2, NFR-4, NFR-6). Text/background pairs meet WCAG 2.1 AA (>= 4.5:1),
 * UI component borders >= 3:1 — checked by src/theme/__tests__/contrast.test.ts.
 */
export type ColorScheme = 'light' | 'dark';

export interface ColorTokens {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  danger: string;
  onDanger: string;
  success: string;
  onSuccess: string;
  warning: string;
  /** Borders of inputs and controls (>= 3:1 against background and surface). */
  border: string;
  /** Decorative separators only (no contrast requirement). */
  separator: string;
  /** Focus/selection outline. */
  focus: string;
  overlay: string;
}

export const lightColors: ColorTokens = {
  background: '#FFFFFF',
  surface: '#F3F4F6',
  surfaceAlt: '#E5E7EB',
  text: '#111827',
  textMuted: '#4B5563',
  primary: '#1D4ED8',
  onPrimary: '#FFFFFF',
  danger: '#B91C1C',
  onDanger: '#FFFFFF',
  success: '#166534',
  onSuccess: '#FFFFFF',
  warning: '#92400E',
  border: '#6B7280',
  separator: '#D1D5DB',
  focus: '#1D4ED8',
  overlay: 'rgba(0,0,0,0.5)',
};

export const darkColors: ColorTokens = {
  background: '#0B0F14',
  surface: '#161B22',
  surfaceAlt: '#212833',
  text: '#F3F4F6',
  textMuted: '#B6BEC9',
  primary: '#60A5FA',
  onPrimary: '#0B0F14',
  danger: '#F87171',
  onDanger: '#0B0F14',
  success: '#4ADE80',
  onSuccess: '#0B0F14',
  warning: '#FBBF24',
  border: '#8B95A3',
  separator: '#30363D',
  focus: '#93C5FD',
  overlay: 'rgba(0,0,0,0.6)',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radii = { sm: 6, md: 10, lg: 16, pill: 999 } as const;

/** Minimum touch target (dp) — Android 48dp / iOS 44pt; we use 48 everywhere (NFR-2). */
export const MIN_TOUCH = 48;

/** Font sizes are scaled by the OS text size setting (allowFontScaling stays on, NFR-6). */
export const typography = {
  display: { fontSize: 32, lineHeight: 40, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  number: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
} as const;

export type TypographyVariant = keyof typeof typography;

export interface Theme {
  scheme: ColorScheme;
  colors: ColorTokens;
  spacing: typeof spacing;
  radii: typeof radii;
  typography: typeof typography;
  minTouch: number;
}

export function buildTheme(scheme: ColorScheme): Theme {
  return {
    scheme,
    colors: scheme === 'dark' ? darkColors : lightColors,
    spacing,
    radii,
    typography,
    minTouch: MIN_TOUCH,
  };
}

/** WCAG relative luminance contrast ratio of two #RRGGBB colours. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = hex.replace('#', '');
    const ch = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
    const [r, g, bl] = ch.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
