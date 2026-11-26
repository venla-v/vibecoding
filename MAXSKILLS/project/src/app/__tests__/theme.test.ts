import { themes } from '../src/theme';

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe.each(['light', 'dark'] as const)('%s theme (NFR-2, NFR-6)', (name) => {
  const c = themes[name].colors;
  it.each([
    ['text', 'background'], ['text', 'surface'], ['textMuted', 'background'], ['textMuted', 'surface'],
    ['primary', 'background'], ['onPrimary', 'primary'], ['danger', 'background'], ['success', 'background'],
  ] as const)('%s on %s has at least 4.5:1 contrast', (fg, bg) => {
    expect(contrast(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
  });
});
