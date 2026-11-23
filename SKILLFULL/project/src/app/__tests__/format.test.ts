import { formatDate, formatDuration, formatTime } from '../src/utils/format';

describe('format helpers', () => {
  it('formats durations in minutes and hours (via i18n keys)', () => {
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(-5000)).toBe('0 min');
    expect(formatDuration(Number.NaN)).toBe('0 min');
    expect(formatDuration(45 * 60000)).toBe('45 min');
    expect(formatDuration(59 * 60000 + 29000)).toBe('59 min');
    expect(formatDuration(65 * 60000)).toBe('1 h 05 min');
    expect(formatDuration(120 * 60000)).toBe('2 h 00 min');
    expect(formatDuration(59 * 60000 + 31000)).toBe('1 h 00 min');
  });

  it('formats dates and times with Intl in the given locale', () => {
    const ms = new Date(2026, 10, 17, 9, 5).getTime();
    const d = formatDate(ms, 'en-US');
    expect(d).toContain('2026');
    expect(d).toContain('Nov');
    expect(d).toContain('17');
    expect(formatTime(ms, 'en-GB')).toBe('09:05');
    // default locale = current i18n locale ('en')
    expect(formatDate(ms)).toBe(new Date(ms).toLocaleDateString('en', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }));
  });
});
