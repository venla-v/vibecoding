/**
 * Local database schema and migrations.
 *
 * Column names equal the TypeScript field names (camelCase, always double-quoted in SQL,
 * `order` is a keyword). Every table carries the sync fields id / createdAt / updatedAt /
 * deletedAt. Booleans are stored as 0/1. Weights are kilograms. Built-in exercises are NOT
 * stored; they come from BUILT_IN_EXERCISES and are merged in by ExerciseRepository.
 *
 * Schema version is tracked with `PRAGMA user_version`; append new migrations to MIGRATIONS
 * (never edit an existing one).
 */
import type {
  BodyweightEntry,
  Exercise,
  SessionExercise,
  TemplateExercise,
  UserSettings,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from '../types';
import type { SqlDriver } from './driver';

export interface EntityByTable {
  exercises: Exercise;
  templates: WorkoutTemplate;
  template_exercises: TemplateExercise;
  sessions: WorkoutSession;
  session_exercises: SessionExercise;
  sets: WorkoutSet;
  bodyweight: BodyweightEntry;
  settings: UserSettings;
}

export type TableName = keyof EntityByTable;

export interface TableSpec {
  name: TableName;
  /** All columns in insert order (includes the sync fields). */
  columns: readonly string[];
  /** Columns stored as INTEGER 0/1 but exposed as booleans. */
  booleans: readonly string[];
}

const SYNC = ['id', 'createdAt', 'updatedAt', 'deletedAt'] as const;

export const TABLES: { readonly [K in TableName]: TableSpec } = {
  exercises: {
    name: 'exercises',
    columns: [...SYNC, 'name', 'muscleGroup', 'equipment', 'isBuiltIn'],
    booleans: ['isBuiltIn'],
  },
  templates: { name: 'templates', columns: [...SYNC, 'name', 'note'], booleans: [] },
  template_exercises: {
    name: 'template_exercises',
    columns: [...SYNC, 'templateId', 'exerciseId', 'order', 'plannedSets', 'targetReps', 'targetWeightKg'],
    booleans: [],
  },
  sessions: {
    name: 'sessions',
    columns: [...SYNC, 'templateId', 'name', 'startedAt', 'endedAt', 'note', 'status'],
    booleans: [],
  },
  session_exercises: {
    name: 'session_exercises',
    columns: [...SYNC, 'sessionId', 'exerciseId', 'order', 'note'],
    booleans: [],
  },
  sets: {
    name: 'sets',
    columns: [...SYNC, 'sessionExerciseId', 'order', 'reps', 'weightKg', 'completed'],
    booleans: ['completed'],
  },
  bodyweight: { name: 'bodyweight', columns: [...SYNC, 'date', 'weightKg'], booleans: [] },
  settings: {
    name: 'settings',
    columns: [...SYNC, 'unit', 'defaultRestSeconds', 'theme', 'language'],
    booleans: [],
  },
};

export const TABLE_NAMES = Object.keys(TABLES) as TableName[];

export function isTableName(name: string): name is TableName {
  return Object.prototype.hasOwnProperty.call(TABLES, name);
}

const SYNC_COLS = `"id" TEXT PRIMARY KEY NOT NULL,
  "createdAt" INTEGER NOT NULL,
  "updatedAt" INTEGER NOT NULL,
  "deletedAt" INTEGER`;

/** Synced tables as of migration v2 (frozen list: new tables get their triggers in a new migration). */
const V2_SYNCED_TABLES = [
  'exercises',
  'templates',
  'template_exercises',
  'sessions',
  'session_exercises',
  'sets',
  'bodyweight',
  'settings',
] as const;

const SYNC_MIGRATION_V2 = `
CREATE TABLE IF NOT EXISTS "sync_state" (
  "key" TEXT PRIMARY KEY NOT NULL,
  "value" TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS "sync_dirty" (
  "seq" INTEGER PRIMARY KEY AUTOINCREMENT,
  "tableName" TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  UNIQUE ("tableName", "recordId")
);
CREATE TABLE IF NOT EXISTS "sync_conflicts" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "tableName" TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "winner" TEXT NOT NULL,
  "losingRow" TEXT NOT NULL,
  "winningUpdatedAt" INTEGER NOT NULL,
  "createdAt" INTEGER NOT NULL,
  "resolvedAt" INTEGER
);
CREATE INDEX IF NOT EXISTS "idx_sync_conflicts_open" ON "sync_conflicts" ("resolvedAt", "createdAt");
${V2_SYNCED_TABLES.map(
  (t) => `CREATE TRIGGER IF NOT EXISTS "trg_sync_dirty_${t}_ins" AFTER INSERT ON "${t}" BEGIN
  INSERT OR REPLACE INTO "sync_dirty" ("tableName", "recordId") VALUES ('${t}', NEW."id");
END;
CREATE TRIGGER IF NOT EXISTS "trg_sync_dirty_${t}_upd" AFTER UPDATE ON "${t}" BEGIN
  INSERT OR REPLACE INTO "sync_dirty" ("tableName", "recordId") VALUES ('${t}', NEW."id");
END;
INSERT OR IGNORE INTO "sync_dirty" ("tableName", "recordId") SELECT '${t}', "id" FROM "${t}";`,
).join('\n')}
`;

/** Migration n (1-based) brings the schema from version n-1 to n. */
export const MIGRATIONS: readonly string[] = [
  // v1: initial schema
  `
CREATE TABLE IF NOT EXISTS "exercises" (
  ${SYNC_COLS},
  "name" TEXT NOT NULL,
  "muscleGroup" TEXT NOT NULL,
  "equipment" TEXT NOT NULL,
  "isBuiltIn" INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS "templates" (
  ${SYNC_COLS},
  "name" TEXT NOT NULL,
  "note" TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS "template_exercises" (
  ${SYNC_COLS},
  "templateId" TEXT NOT NULL,
  "exerciseId" TEXT NOT NULL,
  "order" INTEGER NOT NULL,
  "plannedSets" INTEGER NOT NULL DEFAULT 3,
  "targetReps" INTEGER,
  "targetWeightKg" REAL
);
CREATE INDEX IF NOT EXISTS "idx_template_exercises_template" ON "template_exercises" ("templateId");
CREATE TABLE IF NOT EXISTS "sessions" (
  ${SYNC_COLS},
  "templateId" TEXT,
  "name" TEXT NOT NULL DEFAULT '',
  "startedAt" INTEGER NOT NULL,
  "endedAt" INTEGER,
  "note" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL CHECK ("status" IN ('active','finished'))
);
CREATE INDEX IF NOT EXISTS "idx_sessions_status_started" ON "sessions" ("status", "startedAt");
CREATE TABLE IF NOT EXISTS "session_exercises" (
  ${SYNC_COLS},
  "sessionId" TEXT NOT NULL,
  "exerciseId" TEXT NOT NULL,
  "order" INTEGER NOT NULL,
  "note" TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS "idx_session_exercises_session" ON "session_exercises" ("sessionId");
CREATE INDEX IF NOT EXISTS "idx_session_exercises_exercise" ON "session_exercises" ("exerciseId");
CREATE TABLE IF NOT EXISTS "sets" (
  ${SYNC_COLS},
  "sessionExerciseId" TEXT NOT NULL,
  "order" INTEGER NOT NULL,
  "reps" INTEGER NOT NULL DEFAULT 0,
  "weightKg" REAL NOT NULL DEFAULT 0,
  "completed" INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS "idx_sets_session_exercise" ON "sets" ("sessionExerciseId");
CREATE TABLE IF NOT EXISTS "bodyweight" (
  ${SYNC_COLS},
  "date" TEXT NOT NULL,
  "weightKg" REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_bodyweight_date" ON "bodyweight" ("date");
CREATE TABLE IF NOT EXISTS "settings" (
  ${SYNC_COLS},
  "unit" TEXT NOT NULL DEFAULT 'kg',
  "defaultRestSeconds" INTEGER NOT NULL DEFAULT 90,
  "theme" TEXT NOT NULL DEFAULT 'system',
  "language" TEXT NOT NULL DEFAULT 'en'
);
CREATE INDEX IF NOT EXISTS "idx_exercises_updated" ON "exercises" ("updatedAt");
CREATE INDEX IF NOT EXISTS "idx_templates_updated" ON "templates" ("updatedAt");
CREATE INDEX IF NOT EXISTS "idx_template_exercises_updated" ON "template_exercises" ("updatedAt");
CREATE INDEX IF NOT EXISTS "idx_sessions_updated" ON "sessions" ("updatedAt");
CREATE INDEX IF NOT EXISTS "idx_session_exercises_updated" ON "session_exercises" ("updatedAt");
CREATE INDEX IF NOT EXISTS "idx_sets_updated" ON "sets" ("updatedAt");
CREATE INDEX IF NOT EXISTS "idx_bodyweight_updated" ON "bodyweight" ("updatedAt");
CREATE INDEX IF NOT EXISTS "idx_settings_updated" ON "settings" ("updatedAt");
`,
  // v2 (T-006): local sync bookkeeping. `sync_dirty` is filled by triggers on every insert/update of a
  // synced table, so every local mutation is queued for push independent of clocks; a re-edit replaces
  // the entry with a higher seq (AUTOINCREMENT), which is how in-flight edits are detected. Rows that
  // already exist when upgrading are queued too (first sign-in uploads the offline history).
  SYNC_MIGRATION_V2,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export function getSchemaVersion(driver: SqlDriver): number {
  const row = driver.get<{ user_version: number }>('PRAGMA user_version');
  return row ? Number(row.user_version) : 0;
}

/** Apply all pending migrations. Idempotent; each migration runs in its own transaction. */
export function migrate(driver: SqlDriver): number {
  let version = getSchemaVersion(driver);
  if (version > SCHEMA_VERSION) {
    throw new Error(`Database schema version ${version} is newer than this app supports (${SCHEMA_VERSION}).`);
  }
  while (version < SCHEMA_VERSION) {
    const sql = MIGRATIONS[version]!;
    const next = version + 1;
    driver.transaction(() => {
      driver.exec(sql);
      driver.exec(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
  return version;
}
