import { t } from '../src/i18n';

describe('t()', () => {
  it('returns translations from area files', () => {
    expect(t('common.save')).toBe('Save');
    expect(t('settings.title')).toBe('Settings');
  });
  it('interpolates {name} params', () => {
    expect(t('common.weightWithUnit', { value: 82.5, unit: 'kg' })).toBe('82.5 kg');
    expect(t('common.weightWithUnit', { value: 1 })).toBe('1 {unit}');
  });
  it('returns the key and warns for missing keys', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(t('nope.missing')).toBe('nope.missing');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
