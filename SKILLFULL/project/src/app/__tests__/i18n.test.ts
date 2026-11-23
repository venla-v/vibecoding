import { en } from '../src/i18n/en';
import { getLocale, registerLocale, setLocale, t, type TranslationKey } from '../src/i18n';

afterEach(() => setLocale('en'));

describe('t() (NFR-7)', () => {
  it('returns English strings', () => {
    expect(t('tabs.workout')).toBe('Workout');
  });
  it('interpolates {params} and leaves unknown placeholders', () => {
    expect(t('common.increase', { label: 'Reps' })).toBe('Increase Reps');
    expect(t('error.dbOpen', { message: 42 })).toBe('Could not open the local database: 42');
    expect(t('common.increase', {})).toBe('Increase {label}');
  });
  it('falls back to English for keys missing in another locale', () => {
    registerLocale('de', { 'tabs.workout': 'Training' });
    setLocale('de');
    expect(getLocale()).toBe('de');
    expect(t('tabs.workout')).toBe('Training');
    expect(t('tabs.history')).toBe('History');
  });
  it('falls back to the key itself for unknown keys and to en for unknown locales', () => {
    expect(t('does.not.exist' as TranslationKey)).toBe('does.not.exist');
    setLocale('xx');
    expect(getLocale()).toBe('en');
  });
  it('has no empty strings', () => {
    for (const [k, v] of Object.entries(en)) expect([k, v.trim().length > 0]).toEqual([k, true]);
  });
});
