import { CoreValidationError } from './errors';

/** Return a new array with the item at `from` moved to `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (!Number.isInteger(from) || from < 0 || from >= items.length) {
    throw new CoreValidationError('INVALID_INDEX', `Invalid from index ${from}`);
  }
  if (!Number.isInteger(to) || to < 0 || to >= items.length) {
    throw new CoreValidationError('INVALID_INDEX', `Invalid to index ${to}`);
  }
  const copy = items.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item as T);
  return copy;
}

/** Normalise a name: trim and collapse inner whitespace. */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function requireName(name: string | undefined | null): string {
  const n = normalizeName(name ?? '');
  if (!n) throw new CoreValidationError('NAME_REQUIRED', 'Name is required');
  return n;
}

export function assertNonNegativeNumber(value: number, field: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new CoreValidationError('INVALID_VALUE', `${field} must be a non-negative number`);
  }
}

export function assertNonNegativeInt(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new CoreValidationError('INVALID_VALUE', `${field} must be a non-negative integer`);
  }
}

/** Trim a note; empty notes become undefined. */
export function cleanNote(note: string | undefined | null): string | undefined {
  const n = (note ?? '').trim();
  return n ? n : undefined;
}
