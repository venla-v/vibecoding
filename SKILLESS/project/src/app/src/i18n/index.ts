/**
 * Minimal i18n (NFR-7): typed keys, `{param}` interpolation, plural entries.
 *
 *   import { t, useT } from '@/i18n';
 *   t('settings.title');
 *   t('common.deleted', { name: 'Push day' });
 *
 * Adding a language: create `src/i18n/<code>/index.ts` exporting an object typed as `Catalog`,
 * then add it to `catalogs` below.
 */
import { useSyncExternalStore } from 'react';
import { en } from './en';
import type { Catalog, PluralEntry, TFunction, TranslationKey, TranslationParams } from './types';

export type { Catalog, TFunction, TranslationKey, TranslationParams } from './types';

export const catalogs = { en } satisfies Record<string, Catalog>;
export type Locale = keyof typeof catalogs;
export const DEFAULT_LOCALE: Locale = 'en';

let currentLocale: Locale = DEFAULT_LOCALE;
const listeners = new Set<() => void>();

export function getLocale(): Locale {
  return currentLocale;
}

export function setLocale(locale: Locale): void {
  if (!(locale in catalogs) || locale === currentLocale) return;
  currentLocale = locale;
  listeners.forEach((l) => l());
}

/** Pick the best supported locale from a list of BCP-47 tags (e.g. device locales). */
export function resolveLocale(tags: readonly string[]): Locale {
  for (const tag of tags) {
    const base = tag.toLowerCase().split(/[-_]/)[0] ?? '';
    if (base in catalogs) return base as Locale;
  }
  return DEFAULT_LOCALE;
}

function lookup(catalog: unknown, key: string): unknown {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

function pluralCategory(locale: string, count: number): Intl.LDMLPluralRule {
  try {
    return new Intl.PluralRules(locale).select(count);
  } catch {
    return count === 1 ? 'one' : 'other';
  }
}

function interpolate(text: string, params?: TranslationParams): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

/** Translate `key` in the current locale (falls back to English, then to the key itself). */
export const t: TFunction = (key: TranslationKey, params?: TranslationParams) => {
  let value = lookup(catalogs[currentLocale], key);
  if (value === undefined && currentLocale !== DEFAULT_LOCALE) value = lookup(catalogs[DEFAULT_LOCALE], key);
  if (typeof value === 'string') return interpolate(value, params);
  if (value && typeof value === 'object' && 'other' in value) {
    const entry = value as PluralEntry;
    const count = typeof params?.count === 'number' ? params.count : Number(params?.count ?? 0);
    const cat = pluralCategory(currentLocale, count);
    return interpolate(entry[cat] ?? entry.other, params);
  }
  return key;
};

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Hook: returns `t` and re-renders the component when the locale changes. */
export function useT(): TFunction {
  useSyncExternalStore(subscribe, getLocale, getLocale);
  return t;
}

/** Locale-aware date formatting helpers for screens. */
export function formatDate(date: Date | string, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  try {
    return new Intl.DateTimeFormat(currentLocale, opts).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function formatNumber(value: number, opts?: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(currentLocale, opts).format(value);
  } catch {
    return String(value);
  }
}

/** Message for an error thrown by a store action / core function (uses its `code` if known). */
export function errorMessage(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code === 'string') {
    const msg = lookup(catalogs[currentLocale], `errors.${code}`);
    if (typeof msg === 'string') return msg;
  }
  return t('errors.unknown');
}
