import { catalogs, errorMessage, resolveLocale, t } from '..';
import { CoreValidationError } from '@workout/core';

describe('i18n', () => {
  it('translates keys and interpolates params', () => {
    expect(t('tabs.workout')).toBe('Workout');
    expect(t('common.deleted', { name: 'Push day' })).toBe('Push day deleted');
    expect(t('exercises.muscleGroups.chest')).toBe('Chest');
  });

  it('falls back to the key for unknown keys', () => {
    expect(t('nope.missing' as never)).toBe('nope.missing');
  });

  it('maps error codes to messages', () => {
    expect(errorMessage(new CoreValidationError('NAME_REQUIRED'))).toBe('Please enter a name.');
    expect(errorMessage(new Error('x'))).toBe('Something went wrong.');
  });

  it('resolves device locales to supported ones', () => {
    expect(resolveLocale(['de-DE', 'en-US'])).toBe('en');
    expect(resolveLocale(['fr'])).toBe('en');
  });

  it('has no empty strings in the English catalog', () => {
    const walk = (o: unknown): string[] =>
      typeof o === 'string' ? [o] : Object.values(o as Record<string, unknown>).flatMap(walk);
    expect(walk(catalogs.en).every((s) => s.trim().length > 0)).toBe(true);
  });
});
