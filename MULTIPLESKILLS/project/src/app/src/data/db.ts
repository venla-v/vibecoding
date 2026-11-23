import Dexie, { type Table } from 'dexie';
import type { BodyweightEntry, Exercise, Settings, WorkoutSession, WorkoutTemplate } from '../domain';

export type SyncTable = 'exercises' | 'templates' | 'sessions' | 'bodyweight' | 'settings';
export const SYNC_TABLES: SyncTable[] = ['exercises', 'templates', 'sessions', 'bodyweight', 'settings'];

/** Settings stored as a single synced row. */
export interface SettingsRow extends Settings {
  id: 'settings';
  updatedAt: string;
  deleted?: boolean;
}

export interface OutboxEntry {
  table: SyncTable;
  id: string;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}

export class WorkoutDb extends Dexie {
  exercises!: Table<Exercise, string>;
  templates!: Table<WorkoutTemplate, string>;
  sessions!: Table<WorkoutSession, string>;
  bodyweight!: Table<BodyweightEntry, string>;
  settings!: Table<SettingsRow, string>;
  outbox!: Table<OutboxEntry, [string, string]>;
  meta!: Table<MetaEntry, string>;

  constructor() {
    super('workout-app');
    this.version(1).stores({
      exercises: 'id, name, muscleGroup',
      templates: 'id',
      sessions: 'id, startedAt, endedAt',
      bodyweight: 'id, date',
      settings: 'id',
      outbox: '[table+id]',
      meta: 'key',
    });
  }
}

export const db = new WorkoutDb();

/** Tests only: drop all data and reopen an empty database. */
export async function resetDb(): Promise<void> {
  db.close();
  await db.delete();
  await db.open();
}
