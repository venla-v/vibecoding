/**
 * Entry point of the local data layer: open a GymDatabase over any SqlDriver.
 *
 *   const db = openGymDatabase(driver); // runs migrations
 *   db.workouts.startEmpty();
 */
import type { SqlDriver } from './driver';
import { BodyweightRepository } from './bodyweightRepository';
import { ChangeRepository } from './changes';
import { ExerciseRepository } from './exerciseRepository';
import { HistoryRepository } from './historyRepository';
import { migrate, TABLE_NAMES } from './schema';
import { SettingsRepository } from './settingsRepository';
import { q, Store } from './store';
import { SyncStateRepository } from './syncStateRepository';
import { TemplateRepository } from './templateRepository';
import { WorkoutRepository } from './workoutRepository';

export class GymDatabase {
  readonly store: Store;
  readonly exercises: ExerciseRepository;
  readonly templates: TemplateRepository;
  readonly workouts: WorkoutRepository;
  readonly history: HistoryRepository;
  readonly bodyweight: BodyweightRepository;
  readonly settings: SettingsRepository;
  readonly changes: ChangeRepository;
  /** Local sync bookkeeping (device id, cursor, push queue, conflicts). */
  readonly syncState: SyncStateRepository;

  constructor(readonly driver: SqlDriver) {
    migrate(driver);
    this.store = new Store(driver);
    this.exercises = new ExerciseRepository(this.store);
    this.templates = new TemplateRepository(this.store, this.exercises);
    this.workouts = new WorkoutRepository(this.store, this.exercises, this.templates);
    this.history = new HistoryRepository(this.store, this.workouts);
    this.bodyweight = new BodyweightRepository(this.store);
    this.settings = new SettingsRepository(this.store);
    this.changes = new ChangeRepository(this.store);
    this.syncState = new SyncStateRepository(this.store);
  }

  /** Run several repository calls atomically. */
  transaction<T>(fn: () => T): T {
    return this.store.tx(fn);
  }

  /**
   * Whether this device holds user data worth asking about before it is uploaded to an account
   * (T-016): any row (live or tombstoned) of a synced table, except an untouched default settings row.
   */
  hasLocalUserData(): boolean {
    for (const t of TABLE_NAMES) {
      const where = t === 'settings' ? ` WHERE ${q('updatedAt')} > 0` : '';
      if (this.driver.get(`SELECT 1 AS x FROM ${q(t)}${where} LIMIT 1`)) return true;
    }
    return false;
  }

  /**
   * TR-9 / FR-35: permanently remove all local user data (hard delete, no tombstones),
   * e.g. after account deletion or a "reset app" action. The schema is kept; sync bookkeeping
   * (device id, cursor, push queue, conflicts) is cleared as well.
   */
  deleteAllLocalData(): void {
    this.store.tx(() => {
      for (const t of TABLE_NAMES) this.driver.run(`DELETE FROM ${q(t)}`);
      this.syncState.clearAll();
    });
  }
}

export function openGymDatabase(driver: SqlDriver): GymDatabase {
  return new GymDatabase(driver);
}
