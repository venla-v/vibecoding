import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Rest timer between sets (FR-15). Timestamp based: only the end time is stored, the remaining
 * time is computed from the clock, so it stays correct across re-renders, navigation and
 * the app being in the background (no JS timer has to keep running). Module-level so the
 * timer survives leaving the active workout screen (e.g. to add an exercise).
 */
export interface RestTimerState {
  /** Epoch ms when the rest ends, or null when no timer runs. */
  endAt: number | null;
  /** Total length of the current rest (for display / progress). */
  totalMs: number;
}

let state: RestTimerState = { endAt: null, totalMs: 0 };
const listeners = new Set<() => void>();

function emit(next: RestTimerState) {
  state = next;
  for (const l of listeners) l();
}

export const restTimer = {
  getState: (): RestTimerState => state,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Start (or restart) a rest of `seconds`. 0 or less = timer disabled, nothing happens. */
  start(seconds: number, now: number = Date.now()) {
    if (!(seconds > 0)) return;
    const totalMs = Math.round(seconds * 1000);
    emit({ endAt: now + totalMs, totalMs });
  },
  /** Add (or remove, with a negative value) seconds to a running timer. */
  extend(seconds: number, now: number = Date.now()) {
    if (state.endAt === null) return;
    const endAt = Math.max(now, state.endAt + seconds * 1000);
    emit({ endAt, totalMs: Math.max(0, state.totalMs + seconds * 1000) });
  },
  stop() {
    if (state.endAt !== null) emit({ endAt: null, totalMs: 0 });
  },
  remainingMs(now: number = Date.now()): number {
    return state.endAt === null ? 0 : Math.max(0, state.endAt - now);
  },
};

/**
 * Subscribe to the rest timer. Re-renders once per second only while a rest is running
 * (low battery use, NFR-11) and stops the timer when it reaches zero.
 */
export function useRestTimer(): { running: boolean; remainingMs: number; totalMs: number } {
  const s = useSyncExternalStore(restTimer.subscribe, restTimer.getState, restTimer.getState);
  // `tick` only triggers re-renders; the remaining time is always read from the clock.
  const [, setTick] = useState(0);

  useEffect(() => {
    if (s.endAt === null) return;
    const id = setInterval(() => {
      setTick((n) => n + 1);
      if (s.endAt !== null && Date.now() >= s.endAt) restTimer.stop();
    }, 1000);
    return () => clearInterval(id);
  }, [s.endAt]);

  const remainingMs = s.endAt === null ? 0 : Math.max(0, s.endAt - Date.now());
  return { running: s.endAt !== null && remainingMs > 0, remainingMs, totalMs: s.totalMs };
}
