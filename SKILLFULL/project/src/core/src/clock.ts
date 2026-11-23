import type { EpochMs } from './types';

export type Clock = () => EpochMs;

let clock: Clock = () => Date.now();

/** Current time in epoch ms (injectable for tests). */
export function now(): EpochMs {
  return clock();
}

/** Test hook: replace the clock. Pass nothing to restore Date.now. */
export function setClock(fn?: Clock): void {
  clock = fn ?? (() => Date.now());
}

/** Convenience: a manually advanced clock for tests. */
export function fixedClock(start: EpochMs): Clock & { advance(ms: number): void; set(ms: EpochMs): void } {
  let t = start;
  const fn = (() => t) as Clock & { advance(ms: number): void; set(ms: EpochMs): void };
  fn.advance = (ms: number) => {
    t += ms;
  };
  fn.set = (ms: EpochMs) => {
    t = ms;
  };
  return fn;
}
