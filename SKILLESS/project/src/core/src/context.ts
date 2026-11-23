import { defaultIdGenerator, type IdGenerator } from './ids';

/** A point in time: ISO string, epoch milliseconds, or Date. */
export type TimeInput = string | number | Date;

/**
 * Optional context passed to every operation that creates ids or timestamps.
 * Supplying it keeps the functions pure and testable.
 */
export interface OpContext {
  /** Current time. Defaults to the system clock. */
  now?: TimeInput;
  /** Id generator. Defaults to crypto.randomUUID. */
  newId?: IdGenerator;
}

export function toIso(t: TimeInput): string {
  const d = t instanceof Date ? t : new Date(t);
  if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid time: ${String(t)}`);
  return d.toISOString();
}

export function toMs(t: TimeInput): number {
  const d = t instanceof Date ? t : new Date(t);
  const ms = d.getTime();
  if (Number.isNaN(ms)) throw new RangeError(`Invalid time: ${String(t)}`);
  return ms;
}

/** Resolve `now` from a context as ISO string. */
export function nowIso(ctx?: OpContext): string {
  return toIso(ctx?.now ?? Date.now());
}

/** Resolve the id generator from a context and produce one id. */
export function newId(ctx?: OpContext): string {
  return (ctx?.newId ?? defaultIdGenerator)();
}
