import { contrastRatio, relativeLuminance } from '../src/theme/contrast';
import { palettes, TEXT_PAIRS } from '../src/theme/palettes';
import { resolveScheme } from '../src/theme/ThemeProvider';

describe('contrast helpers', () => {
  it('computes WCAG reference values', () => {
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1);
    expect(relativeLuminance('#000000')).toBeCloseTo(0);
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 1);
  });
  it('rejects unsupported colour strings', () => {
    expect(() => relativeLuminance('red')).toThrow();
  });
});

describe.each(Object.entries(palettes))('%s palette (NFR-2, NFR-6)', (_name, palette) => {
  it.each(TEXT_PAIRS.map(([fg, bg]) => [fg, bg]))('%s on %s reaches WCAG AA 4.5:1', (fg, bg) => {
    expect(contrastRatio(palette[fg], palette[bg])).toBeGreaterThanOrEqual(4.5);
  });
});

describe('resolveScheme (NFR-4)', () => {
  it('follows the system setting unless overridden', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
    expect(resolveScheme('light', 'dark')).toBe('light');
  });
});
