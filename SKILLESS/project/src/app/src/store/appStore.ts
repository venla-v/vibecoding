/**
 * The single app data store (TR-3, FR-13, NFR-12, NFR-13).
 *
 * - Holds all syncable data as a core `SyncDataset` (custom exercises, templates, sessions incl. the
 *   active one, bodyweight, settings) plus the core `ClientSyncState` (deviceId, cursor, dirty keys,
 *   per-record baseSeq).
 * - Every action wraps a pure `@workout/core` function, stores the result with `recordLocalChange`
 *   (marks it dirty for sync) and is persisted write-through: debounced (~100 ms), but immediately
 *   for workout sessions, and on `flush()` (called when the app goes to the background).
 * - Actions throw `CoreValidationError` / `AppStoreError` (both have a `code`; see i18n `errors.*`).
 */
import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  BUILT_IN_UPDATED_AT,
  SETTINGS_RECORD_ID,
  addSessionExercise,
  addSet,
  addTemplateExercise,
  createCustomExercise,
  createPrefillProvider,
  createTemplate,
  defaultIdGenerator,
  defaultSettings,
  deleteBodyweightEntry,
  deleteCustomExercise,
  deleteSet,
  deleteTemplate,
  discardWorkout,
  duplicateTemplate,
  emptyDataset,
  finishWorkout,
  getAllExercises,
  initialClientSyncState,
  markAllDirty,
  moveSessionExercise,
  moveTemplateExercise,
  nowIso,
  prefillFor,
  recordLocalChange,
  removeSessionExercise,
  removeTemplateExercise,
  renameTemplate,
  renameWorkout,
  saveWorkoutAsTemplate,
  setExerciseNotes,
  setSetCompleted,
  setTemplateExerciseTargets,
  setWorkoutNotes,
  setWorkoutTimes,
  startEmptyWorkout,
  startWorkoutFromTemplate,
  updateBodyweightEntry,
  updateCustomExercise,
  updateSet,
  updateSettings,
  upsertBodyweightEntry,
  type BodyweightEntry,
  type BodyweightInput,
  type ClientSyncState,
  type CustomExerciseInput,
  type Exercise,
  type FinishOptions,
  type OpContext,
  type SetValues,
  type SyncCollection,
  type SyncDataset,
  type SyncRecordTypes,
  type TemplateTargets,
  type TimeInput,
  type UserSettings,
  type WorkoutSession,
  type WorkoutTemplate,
} from '@workout/core';
import { Persister, diffPersisted, fullSnapshot, loadPersisted, type PersistedState } from './persistence';
import type { StorageAdapter } from './storage';
import { findActiveSession } from './selectors';

export type AppStoreErrorCode = 'ACTIVE_WORKOUT_EXISTS' | 'NO_ACTIVE_WORKOUT' | 'NOT_LOADED' | 'NOT_FOUND';

export class AppStoreError extends Error {
  readonly code: AppStoreErrorCode;
  constructor(code: AppStoreErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'AppStoreError';
    this.code = code;
  }
}

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface AppActions {
  /** Loads persisted data (call once on start). Safe to call again (no-op when ready). */
  hydrate(): Promise<void>;
  /** Writes all pending changes to storage now. */
  flush(): Promise<void>;

  // Settings (FR-33, FR-15)
  updateSettings(changes: Partial<Pick<UserSettings, 'units' | 'theme' | 'restTimerSeconds'>>): void;

  // Exercises (FR-2)
  addCustomExercise(input: CustomExerciseInput): Exercise;
  updateCustomExercise(id: string, changes: Partial<CustomExerciseInput>): Exercise;
  deleteCustomExercise(id: string): Exercise;

  // Templates (FR-3..FR-6)
  createTemplate(name: string, exerciseIds?: readonly string[]): WorkoutTemplate;
  renameTemplate(templateId: string, name: string): void;
  addTemplateExercise(templateId: string, exerciseId: string, targets?: TemplateTargets, index?: number): void;
  removeTemplateExercise(templateId: string, templateExerciseId: string): void;
  moveTemplateExercise(templateId: string, from: number, to: number): void;
  setTemplateExerciseTargets(templateId: string, templateExerciseId: string, targets: TemplateTargets): void;
  duplicateTemplate(templateId: string, name?: string): WorkoutTemplate;
  /** Tombstones the template; returns the previous version (pass to `restoreRecord` to undo). */
  deleteTemplate(templateId: string): WorkoutTemplate;

  // Workouts (FR-7..FR-16, FR-21)
  /** Throws ACTIVE_WORKOUT_EXISTS if a workout is in progress. Sets are pre-filled from history (FR-19). */
  startWorkoutFromTemplate(templateId: string, opts?: { name?: string }): WorkoutSession;
  startEmptyWorkout(opts?: { name?: string }): WorkoutSession;
  /** Adds an exercise pre-filled from the last time it was done (FR-18/19). */
  addSessionExercise(sessionId: string, exerciseId: string, opts?: { setCount?: number; index?: number }): void;
  removeSessionExercise(sessionId: string, sessionExerciseId: string): void;
  moveSessionExercise(sessionId: string, from: number, to: number): void;
  addSet(sessionId: string, sessionExerciseId: string, values?: Partial<SetValues>): void;
  updateSet(sessionId: string, sessionExerciseId: string, setId: string, values: Partial<SetValues>): void;
  deleteSet(sessionId: string, sessionExerciseId: string, setId: string): void;
  /** Toggles when `completed` is omitted (FR-10). */
  setSetCompleted(sessionId: string, sessionExerciseId: string, setId: string, completed?: boolean): void;
  setWorkoutNotes(sessionId: string, notes: string | undefined): void;
  setExerciseNotes(sessionId: string, sessionExerciseId: string, notes: string | undefined): void;
  renameWorkout(sessionId: string, name: string): void;
  setWorkoutTimes(sessionId: string, times: { startedAt?: TimeInput; endedAt?: TimeInput | null }): void;
  finishWorkout(sessionId: string, opts?: FinishOptions): WorkoutSession;
  /** Discards an unfinished workout (tombstone). Returns the previous version for undo. */
  discardWorkout(sessionId: string): WorkoutSession;
  saveWorkoutAsTemplate(sessionId: string, name: string): WorkoutTemplate;
  /** Deletes a (finished) session from history (tombstone). Returns the previous version for undo. */
  deleteSession(sessionId: string): WorkoutSession;

  // Bodyweight (FR-26)
  /** Adds an entry or updates the existing one for the same date. */
  logBodyweight(input: BodyweightInput): BodyweightEntry;
  updateBodyweight(id: string, patch: Partial<BodyweightInput>): BodyweightEntry;
  deleteBodyweight(id: string): BodyweightEntry;

  // Undo / sync / data management
  /** Writes back a previous version (e.g. from a delete action) with a fresh `updatedAt` (NFR-5 undo). */
  restoreRecord<C extends SyncCollection>(collection: C, previous: SyncRecordTypes[C]): void;
  /** Replaces dataset + sync state after a sync round trip (used by the sync client, T-012). */
  applySyncResult(result: { dataset: SyncDataset; state: ClientSyncState }): void;
  /** Marks every record dirty (first sign-in with existing local data). */
  markAllDirty(): void;
  /** Removes all local data (e.g. after account deletion); keeps the deviceId. */
  clearAllData(): Promise<void>;
}

export interface AppState extends PersistedState {
  status: LoadStatus;
  /** Set when loading failed (status 'error') or stored records were unreadable. */
  loadError?: string;
  /** Set when the last write to storage failed (it is retried automatically). */
  saveError?: string;
  actions: AppActions;
}

export type AppStore = StoreApi<AppState>;

export interface CreateAppStoreOptions {
  storage: StorageAdapter;
  /** Clock / id generator for core operations (tests pass fixed values). */
  ctx?: OpContext | (() => OpContext);
  debounceMs?: number;
  retryMs?: number;
  newDeviceId?: () => string;
}

function defaultSettingsRecord(): UserSettings {
  // Epoch timestamp: a server/other-device version always wins over untouched defaults.
  return defaultSettings({ now: BUILT_IN_UPDATED_AT });
}

export function createAppStore(options: CreateAppStoreOptions): AppStore {
  const ctx = (): OpContext => (typeof options.ctx === 'function' ? options.ctx() : (options.ctx ?? {}));
  let hydrating: Promise<void> | null = null;

  const store = createStore<AppState>()((set, get) => {
    const requireReady = () => {
      if (get().status !== 'ready') throw new AppStoreError('NOT_LOADED', 'Store is not loaded yet');
    };

    const commit = <C extends SyncCollection>(collection: C, record: SyncRecordTypes[C]) => {
      set((s) => {
        const r = recordLocalChange(s.data, s.sync, collection, record);
        return { data: r.dataset, sync: r.state };
      });
    };

    const getRecord = <C extends SyncCollection>(collection: C, id: string): SyncRecordTypes[C] => {
      requireReady();
      const rec = get().data[collection][id] as SyncRecordTypes[C] | undefined;
      if (!rec || rec.deleted) throw new AppStoreError('NOT_FOUND', `${collection} ${id} not found`);
      return rec;
    };

    const sessionsList = () => Object.values(get().data.sessions);
    const customExercises = () => Object.values(get().data.exercises);
    const settingsRecord = () => get().data.settings[SETTINGS_RECORD_ID] ?? defaultSettingsRecord();

    const editTemplate = (id: string, fn: (t: WorkoutTemplate, c: OpContext) => WorkoutTemplate) => {
      const next = fn(getRecord('templates', id), ctx());
      commit('templates', next);
      return next;
    };
    const editSession = (id: string, fn: (s: WorkoutSession, c: OpContext) => WorkoutSession) => {
      const next = fn(getRecord('sessions', id), ctx());
      commit('sessions', next);
      return next;
    };
    const ensureNoActive = () => {
      requireReady();
      if (findActiveSession(get().data.sessions)) {
        throw new AppStoreError('ACTIVE_WORKOUT_EXISTS', 'A workout is already in progress');
      }
    };

    const actions: AppActions = {
      hydrate() {
        if (get().status === 'ready') return Promise.resolve();
        if (hydrating) return hydrating;
        set({ status: 'loading' });
        hydrating = (async () => {
          try {
            const loaded = await loadPersisted(options.storage);
            const data = loaded.data;
            const writes: PersistedState = { data: emptyDataset(), sync: undefined as unknown as ClientSyncState };
            let sync = loaded.sync;
            if (!sync || typeof sync.deviceId !== 'string') {
              sync = initialClientSyncState((options.newDeviceId ?? defaultIdGenerator)());
              writes.sync = sync;
            }
            if (!data.settings[SETTINGS_RECORD_ID]) {
              const s = defaultSettingsRecord();
              data.settings = { ...data.settings, [SETTINGS_RECORD_ID]: s };
              writes.data.settings = { [SETTINGS_RECORD_ID]: s };
            }
            set({
              status: 'ready',
              data,
              sync,
              loadError: loaded.corruptKeys.length ? `Unreadable records: ${loaded.corruptKeys.join(', ')}` : undefined,
            });
            const initial = fullSnapshot(writes);
            if (initial.size) persister.schedule(initial, true);
          } catch (err) {
            set({ status: 'error', loadError: err instanceof Error ? err.message : String(err) });
          } finally {
            hydrating = null;
          }
        })();
        return hydrating;
      },

      flush: () => persister.flush(),

      updateSettings(changes) {
        requireReady();
        commit('settings', updateSettings(settingsRecord(), changes, ctx()));
      },

      addCustomExercise(input) {
        requireReady();
        const ex = createCustomExercise(getAllExercises(customExercises().filter((e) => !e.deleted)), input, ctx());
        commit('exercises', ex);
        return ex;
      },
      updateCustomExercise(id, changes) {
        const cur = getRecord('exercises', id);
        const all = getAllExercises(customExercises().filter((e) => !e.deleted));
        const next = updateCustomExercise(all, cur, changes, ctx());
        commit('exercises', next);
        return next;
      },
      deleteCustomExercise(id) {
        const cur = getRecord('exercises', id);
        commit('exercises', deleteCustomExercise(cur, ctx()));
        return cur;
      },

      createTemplate(name, exerciseIds = []) {
        requireReady();
        const t = createTemplate(name, exerciseIds, ctx());
        commit('templates', t);
        return t;
      },
      renameTemplate(id, name) {
        editTemplate(id, (t, c) => renameTemplate(t, name, c));
      },
      addTemplateExercise(id, exerciseId, targets = {}, index) {
        editTemplate(id, (t, c) => addTemplateExercise(t, exerciseId, targets, c, index));
      },
      removeTemplateExercise(id, teId) {
        editTemplate(id, (t, c) => removeTemplateExercise(t, teId, c));
      },
      moveTemplateExercise(id, from, to) {
        editTemplate(id, (t, c) => moveTemplateExercise(t, from, to, c));
      },
      setTemplateExerciseTargets(id, teId, targets) {
        editTemplate(id, (t, c) => setTemplateExerciseTargets(t, teId, targets, c));
      },
      duplicateTemplate(id, name) {
        const copy = duplicateTemplate(getRecord('templates', id), ctx(), name);
        commit('templates', copy);
        return copy;
      },
      deleteTemplate(id) {
        const cur = getRecord('templates', id);
        commit('templates', deleteTemplate(cur, ctx()));
        return cur;
      },

      startWorkoutFromTemplate(templateId, opts = {}) {
        ensureNoActive();
        const template = getRecord('templates', templateId);
        const s = startWorkoutFromTemplate(template, ctx(), {
          prefill: createPrefillProvider(sessionsList()),
          ...(opts.name ? { name: opts.name } : {}),
        });
        commit('sessions', s);
        return s;
      },
      startEmptyWorkout(opts = {}) {
        ensureNoActive();
        const s = startEmptyWorkout(ctx(), opts);
        commit('sessions', s);
        return s;
      },
      addSessionExercise(sessionId, exerciseId, opts = {}) {
        editSession(sessionId, (s, c) =>
          addSessionExercise(s, exerciseId, c, {
            ...opts,
            prefill: prefillFor(sessionsList(), exerciseId, { excludeSessionId: s.id, before: s.startedAt }),
          }),
        );
      },
      removeSessionExercise(sessionId, seId) {
        editSession(sessionId, (s, c) => removeSessionExercise(s, seId, c));
      },
      moveSessionExercise(sessionId, from, to) {
        editSession(sessionId, (s, c) => moveSessionExercise(s, from, to, c));
      },
      addSet(sessionId, seId, values) {
        editSession(sessionId, (s, c) => addSet(s, seId, values, c));
      },
      updateSet(sessionId, seId, setId, values) {
        editSession(sessionId, (s, c) => updateSet(s, seId, setId, values, c));
      },
      deleteSet(sessionId, seId, setId) {
        editSession(sessionId, (s, c) => deleteSet(s, seId, setId, c));
      },
      setSetCompleted(sessionId, seId, setId, completed) {
        editSession(sessionId, (s, c) => setSetCompleted(s, seId, setId, completed, c));
      },
      setWorkoutNotes(sessionId, notes) {
        editSession(sessionId, (s, c) => setWorkoutNotes(s, notes, c));
      },
      setExerciseNotes(sessionId, seId, notes) {
        editSession(sessionId, (s, c) => setExerciseNotes(s, seId, notes, c));
      },
      renameWorkout(sessionId, name) {
        editSession(sessionId, (s, c) => renameWorkout(s, name, c));
      },
      setWorkoutTimes(sessionId, times) {
        editSession(sessionId, (s, c) => setWorkoutTimes(s, times, c));
      },
      finishWorkout(sessionId, opts) {
        return editSession(sessionId, (s, c) => finishWorkout(s, c, opts));
      },
      discardWorkout(sessionId) {
        const cur = getRecord('sessions', sessionId);
        commit('sessions', discardWorkout(cur, ctx()));
        return cur;
      },
      saveWorkoutAsTemplate(sessionId, name) {
        const t = saveWorkoutAsTemplate(getRecord('sessions', sessionId), name, ctx());
        commit('templates', t);
        return t;
      },
      deleteSession(sessionId) {
        const cur = getRecord('sessions', sessionId);
        commit('sessions', discardWorkout(cur, ctx()));
        return cur;
      },

      logBodyweight(input) {
        requireReady();
        const { entry } = upsertBodyweightEntry(Object.values(get().data.bodyweight), input, ctx());
        commit('bodyweight', entry);
        return entry;
      },
      updateBodyweight(id, patch) {
        const next = updateBodyweightEntry(getRecord('bodyweight', id), patch, ctx());
        commit('bodyweight', next);
        return next;
      },
      deleteBodyweight(id) {
        const cur = getRecord('bodyweight', id);
        commit('bodyweight', deleteBodyweightEntry(cur, ctx()));
        return cur;
      },

      restoreRecord(collection, previous) {
        requireReady();
        const restored = { ...previous, updatedAt: nowIso(ctx()) } as SyncRecordTypes[typeof collection];
        delete (restored as { deleted?: boolean }).deleted;
        commit(collection, restored);
      },
      applySyncResult(result) {
        requireReady();
        set({ data: result.dataset, sync: result.state });
      },
      markAllDirty() {
        requireReady();
        set((s) => ({ sync: markAllDirty(s.data, s.sync) }));
      },
      async clearAllData() {
        requireReady();
        const settings = defaultSettingsRecord();
        set((s) => ({
          data: { ...emptyDataset(), settings: { [SETTINGS_RECORD_ID]: settings } },
          sync: initialClientSyncState(s.sync.deviceId),
        }));
        await persister.flush();
      },
    };

    return {
      status: 'idle',
      data: emptyDataset(),
      sync: initialClientSyncState('pending'),
      actions,
    };
  });

  const persister = new Persister(options.storage, {
    debounceMs: options.debounceMs,
    retryMs: options.retryMs,
    onError: (err) => store.setState({ saveError: err instanceof Error ? err.message : String(err) }),
    onSuccess: () => {
      if (store.getState().saveError) store.setState({ saveError: undefined });
    },
  });

  store.subscribe((next, prev) => {
    if (prev.status !== 'ready' || next.status !== 'ready') return;
    if (next.data === prev.data && next.sync === prev.sync) return;
    const writes = diffPersisted(prev, next);
    // Workout data is flushed at once so nothing logged is lost on a crash (NFR-13).
    const immediate = next.data.sessions !== prev.data.sessions;
    persister.schedule(writes, immediate);
  });

  return store;
}
