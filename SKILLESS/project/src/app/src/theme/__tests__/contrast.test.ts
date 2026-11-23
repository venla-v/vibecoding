import { contrastRatio, darkColors, lightColors, type ColorTokens } from '../tokens';
import { resolveScheme } from '../ThemeProvider';

const textPairs: Array<[keyof ColorTokens, keyof ColorTokens]> = [
  ['text', 'background'],
  ['text', 'surface'],
  ['text', 'surfaceAlt'],
  ['textMuted', 'background'],
  ['textMuted', 'surface'],
  ['primary', 'background'],
  ['primary', 'surface'],
  ['onPrimary', 'primary'],
  ['danger', 'background'],
  ['danger', 'surface'],
  ['onDanger', 'danger'],
  ['success', 'background'],
  ['onSuccess', 'success'],
  ['warning', 'background'],
  ['background', 'text'], // toast: inverted colours
];

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
])('%s theme contrast (WCAG 2.1 AA, NFR-6)', (_name, colors) => {
  it.each(textPairs)('%s on %s >= 4.5:1', (fg, bg) => {
    expect(contrastRatio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
  });
  it('control borders >= 3:1', () => {
    expect(contrastRatio(colors.border, colors.background)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(colors.border, colors.surface)).toBeGreaterThanOrEqual(3);
  });
});

describe('resolveScheme', () => {
  it('uses the explicit preference, else the OS setting', () => {
    expect(resolveScheme('dark', 'light')).toBe('dark');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('light');
  });
});
