import { en, type TranslationKey, type Translations } from './en';

export type { TranslationKey } from './en';
export type TranslateParams = Record<string, string | number>;

const catalogs: Record<string, Translations> = { en };
let locale = 'en';

/** Register an additional language catalog (keys missing there fall back to English). */
export function registerLocale(code: string, strings: Translations): void {
  catalogs[code] = strings;
}

export function setLocale(code: string): void {
  locale = catalogs[code] ? code : 'en';
}

export function getLocale(): string {
  return locale;
}

/**
 * Translate `key` in the current locale, falling back to English, then to the key
 * itself (so a missing string is visible but never crashes). `{name}` placeholders are
 * replaced from `params`; unknown placeholders are left as-is.
 */
export function t(key: TranslationKey, params?: TranslateParams): string {
  const template = catalogs[locale]?.[key] ?? en[key] ?? (key as string);
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}
