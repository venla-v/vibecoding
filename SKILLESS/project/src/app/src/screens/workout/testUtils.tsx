import { Alert } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { AppProviders } from '@/AppProviders';
import { MemoryStorage, createAppStore, type AppStore } from '@/store';

export const BENCH = 'bi-bench-press';
export const SQUAT = 'bi-squat';

export interface Clock {
  now: number;
}

/** Store with a controllable clock (defaults to the real time). */
export async function makeStore(opts: { storage?: MemoryStorage; clock?: Clock } = {}) {
  const storage = opts.storage ?? new MemoryStorage();
  const clock = opts.clock ?? { now: Date.now() };
  const store = createAppStore({ storage, debounceMs: 0, ctx: () => ({ now: clock.now }) });
  await store.getState().actions.hydrate();
  return { store, storage, clock };
}

/** Adds a finished workout `daysAgo` days ago with the given sets (all completed). */
export function seedFinished(store: AppStore, clock: Clock, exerciseId: string, sets: Array<{ weightKg: number; reps: number }>, daysAgo = 3) {
  const a = store.getState().actions;
  const saved = clock.now;
  clock.now = saved - daysAgo * 86_400_000;
  const s = a.startEmptyWorkout({ name: 'Old' });
  a.addSessionExercise(s.id, exerciseId, { setCount: sets.length });
  const se = store.getState().data.sessions[s.id]!.exercises[0]!;
  se.sets.forEach((x, i) => {
    a.updateSet(s.id, se.id, x.id, sets[i]!);
    a.setSetCompleted(s.id, se.id, x.id, true);
  });
  clock.now += 3_600_000;
  a.finishWorkout(s.id);
  clock.now = saved;
  return s.id;
}

export async function renderWith(store: AppStore, ui: ReactElement) {
  const result = await render(<AppProviders store={store}>{ui}</AppProviders>);
  return result;
}

/** Make native confirm dialogs answer automatically. Returns the spy. */
export function answerConfirm(confirm: boolean) {
  return jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
    const b = buttons?.[confirm ? 1 : 0];
    b?.onPress?.();
  });
}

export { screen };
