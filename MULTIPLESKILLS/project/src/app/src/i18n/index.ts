import { en, type MessageKey } from './en';

// Add more languages here with the same keys (NFR-7).
const dictionaries: Record<string, Record<MessageKey, string>> = { en };
let current = dictionaries.en;
let pluralRules = new Intl.PluralRules('en');

export function setLanguage(lang: string): void {
  current = dictionaries[lang] ?? dictionaries.en;
  pluralRules = new Intl.PluralRules(dictionaries[lang] ? lang : 'en');
}

/** Look up a UI string; `{name}` placeholders are replaced from `params`. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const text = current[key] ?? en[key] ?? key;
  return params ? text.replace(/\{(\w+)\}/g, (m, p) => String(params[p] ?? m)) : text;
}

/** Keys that have `.one` / `.other` plural forms. */
export type PluralKey = MessageKey extends infer K ? (K extends `${infer B}.one` ? B : never) : never;

/** Pluralised string: `plural(3, 'count.sets')` -> "3 sets". Uses the `.one`/`.other` keys of the current language. */
export function plural(count: number, key: PluralKey, params?: Record<string, string | number>): string {
  const form = pluralRules.select(count) === 'one' ? 'one' : 'other';
  return t(`${key}.${form}` as MessageKey, { count, ...params });
}

export type { MessageKey };
