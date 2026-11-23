import { describe, expect, it } from 'vitest';
import { defaultSettings, updateSettings } from '../src';

describe('settings', () => {
  it('defaults to kg', () => {
    const s = defaultSettings({ now: 0 });
    expect(s).toEqual({ units: 'kg', theme: 'system', restTimerSeconds: 90, updatedAt: '1970-01-01T00:00:00.000Z' });
  });
  it('updates units immutably', () => {
    const s = defaultSettings({ now: 0 });
    const t = updateSettings(s, { units: 'lb' }, { now: 1000 });
    expect(t.units).toBe('lb');
    expect(s.units).toBe('kg');
    expect(t.updatedAt).toBe('1970-01-01T00:00:01.000Z');
  });
  it('validates', () => {
    const s = defaultSettings();
    expect(() => updateSettings(s, { units: 'st' as 'kg' })).toThrow();
    expect(() => updateSettings(s, { theme: 'blue' as 'dark' })).toThrow();
    expect(() => updateSettings(s, { restTimerSeconds: -1 })).toThrow();
  });
});
