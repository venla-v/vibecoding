/**
 * @gym/core SqlDriver implemented with expo-sqlite's synchronous API (TR-3, FR-13).
 * Every write is committed to the on-device SQLite file before the call returns, so an
 * unfinished workout survives the app being killed or the phone restarting.
 */
import { openDatabaseSync, type SQLiteBindValue, type SQLiteDatabase } from 'expo-sqlite';
import type { RunResult, SqlDriver, SqlValue } from '@gym/core';

export const DEFAULT_DB_NAME = 'gym.db';

export interface ExpoSqliteDriver extends SqlDriver {
  readonly database: SQLiteDatabase;
  close(): void;
}

const bind = (p?: readonly SqlValue[]): SQLiteBindValue[] => (p ? [...p] : []);

/** Wrap an already opened expo-sqlite database. */
export function createExpoSqliteDriver(database: SQLiteDatabase): ExpoSqliteDriver {
  return {
    database,
    exec(sql: string): void {
      database.execSync(sql);
    },
    run(sql: string, params?: readonly SqlValue[]): RunResult {
      const r = database.runSync(sql, bind(params));
      return { changes: r.changes };
    },
    get<T>(sql: string, params?: readonly SqlValue[]): T | undefined {
      const row = database.getFirstSync<T>(sql, bind(params));
      return row ?? undefined;
    },
    all<T>(sql: string, params?: readonly SqlValue[]): T[] {
      return database.getAllSync<T>(sql, bind(params));
    },
    transaction<T>(fn: () => T): T {
      let result: T;
      database.withTransactionSync(() => {
        result = fn();
      });
      return result!;
    },
    close(): void {
      database.closeSync();
    },
  };
}

/** Open (or create) the app database file and enable WAL journaling. */
export function openExpoSqliteDriver(name: string = DEFAULT_DB_NAME): ExpoSqliteDriver {
  const database = openDatabaseSync(name);
  database.execSync('PRAGMA journal_mode = WAL;');
  return createExpoSqliteDriver(database);
}
