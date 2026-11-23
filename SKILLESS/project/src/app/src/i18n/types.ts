import type { en } from './en';

/** A plural entry: chosen with Intl.PluralRules from `params.count`. `other` is required. */
export interface PluralEntry {
  zero?: string;
  one?: string;
  two?: string;
  few?: string;
  many?: string;
  other: string;
}

type Widen<T> = T extends string
  ? string
  : T extends { other: string }
    ? PluralEntry
    : { [K in keyof T]: Widen<T[K]> };

/** Shape every language catalog must have (same keys as English, any string values). */
export type Catalog = Widen<typeof en>;

type Join<A extends string, B extends string> = `${A}.${B}`;

type KeysOf<T> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : T[K] extends { other: string }
      ? K
      : Join<K, KeysOf<T[K]>>;
}[keyof T & string];

/** All valid translation keys, e.g. `'settings.title'`. */
export type TranslationKey = KeysOf<typeof en>;

export type TranslationParams = Record<string, string | number>;

export type TFunction = (key: TranslationKey, params?: TranslationParams) => string;
