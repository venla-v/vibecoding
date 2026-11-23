/**
 * Selectors over AppState. Derived arrays are memoised on the (immutable) collection object,
 * so they are stable for `useAppStore(selector)` and cheap with years of history (NFR-10).
 */
import {
  SETTINGS_RECORD_ID,
  BUILT_IN_UPDATED_AT,
  activeBodyweightEntries,
  activeTemplates,
  defaultSettings,
  getAllExercises,
  hasPendingChanges,
  isActive,
  listHistory,
  type BodyweightEntry,
  type Exercise,
  type UserSettings,
  type WorkoutSession,
  type WorkoutTemplate,
} from '@workout/core';
import type { AppState } from './appStore';

/** Memoise a one-argument function on argument identity (last call only). */
export function memoByRef<A extends object, R>(fn: (a: A) => R): (a: A) => R {
  let lastArg: A | undefined;
  let lastResult: R;
  return (a: A) => {
    if (a !== lastArg) {
      lastResult = fn(a);
      lastArg = a;
    }
    return lastResult;
  };
}

/** The unfinished, non-deleted session (most recently started one if several, e.g. after sync). */
export function findActiveSession(sessions: Record<string, WorkoutSession>): WorkoutSession | undefined {
  let best: WorkoutSession | undefined;
  for (const s of Object.values(sessions)) {
    if (isActive(s) && (!best || s.startedAt > best.startedAt)) best = s;
  }
  return best;
}

const FALLBACK_SETTINGS: UserSettings = defaultSettings({ now: BUILT_IN_UPDATED_AT });

export const selectStatus = (s: AppState) => s.status;
export const selectActions = (s: AppState) => s.actions;
export const selectSettings = (s: AppState): UserSettings => s.data.settings[SETTINGS_RECORD_ID] ?? FALLBACK_SETTINGS;
export const selectUnits = (s: AppState) => selectSettings(s).units;

const activeSessionMemo = memoByRef(findActiveSession);
export const selectActiveSession = (s: AppState) => activeSessionMemo(s.data.sessions);

const historyMemo = memoByRef((sessions: Record<string, WorkoutSession>) => listHistory(Object.values(sessions)));
/** Finished, non-deleted sessions, newest first (core `listHistory`). */
export const selectHistory = (s: AppState): WorkoutSession[] => historyMemo(s.data.sessions);

const sessionsMemo = memoByRef((sessions: Record<string, WorkoutSession>) => Object.values(sessions));
/** All session records incl. active/tombstones — the input expected by core stats/history functions. */
export const selectAllSessions = (s: AppState): WorkoutSession[] => sessionsMemo(s.data.sessions);

export const selectSession = (id: string) => (s: AppState): WorkoutSession | undefined => {
  const x = s.data.sessions[id];
  return x && !x.deleted ? x : undefined;
};

const templatesMemo = memoByRef((t: Record<string, WorkoutTemplate>) => activeTemplates(Object.values(t)));
/** Non-deleted templates sorted by name. */
export const selectTemplates = (s: AppState): WorkoutTemplate[] => templatesMemo(s.data.templates);

export const selectTemplate = (id: string) => (s: AppState): WorkoutTemplate | undefined => {
  const x = s.data.templates[id];
  return x && !x.deleted ? x : undefined;
};

const exercisesMemo = memoByRef((custom: Record<string, Exercise>) =>
  getAllExercises(Object.values(custom).filter((e) => !e.deleted)),
);
/** Built-in + live custom exercises. */
export const selectExercises = (s: AppState): Exercise[] => exercisesMemo(s.data.exercises);

const exerciseMapMemo = memoByRef((custom: Record<string, Exercise>) => {
  // Includes deleted custom exercises so old sessions can still show their names.
  const map = new Map<string, Exercise>();
  for (const e of getAllExercises([])) map.set(e.id, e);
  for (const e of Object.values(custom)) map.set(e.id, e);
  return map;
});
/** id → exercise (built-in + all custom, also deleted ones, for displaying history). */
export const selectExerciseMap = (s: AppState): Map<string, Exercise> => exerciseMapMemo(s.data.exercises);

const bodyweightMemo = memoByRef((b: Record<string, BodyweightEntry>) => activeBodyweightEntries(Object.values(b)));
/** Active bodyweight entries, one per date, ascending by date. */
export const selectBodyweight = (s: AppState): BodyweightEntry[] => bodyweightMemo(s.data.bodyweight);

export const selectHasPendingSync = (s: AppState) => hasPendingChanges(s.sync);
