/**
 * SqlDriver backed by Node's built-in `node:sqlite` (Node >= 22.5).
 * For tests and Node tooling only — NOT exported from the package index so the
 * React Native bundle never sees `node:sqlite`. Import via `@gym/core/node-sqlite`.
 */
import { DatabaseSync } from 'node:sqlite';
import type { RunResult, SqlDriver, SqlValue } from './driver';

export interface NodeSqliteDriver extends SqlDriver {
  close(): void;
}

/** Open (or create) a database file; use ':memory:' for an in-memory database. */
export function openNodeSqliteDriver(path = ':memory:'): NodeSqliteDriver {
  const db = new DatabaseSync(path);
  const params = (p?: readonly SqlValue[]) => (p ?? []) as SqlValue[];
  return {
    exec(sql: string): void {
      db.exec(sql);
    },
    run(sql: string, p?: readonly SqlValue[]): RunResult {
      const r = db.prepare(sql).run(...params(p));
      return { changes: Number(r.changes) };
    },
    get<T>(sql: string, p?: readonly SqlValue[]): T | undefined {
      return db.prepare(sql).get(...params(p)) as T | undefined;
    },
    all<T>(sql: string, p?: readonly SqlValue[]): T[] {
      return db.prepare(sql).all(...params(p)) as T[];
    },
    transaction<T>(fn: () => T): T {
      db.exec('BEGIN');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close(): void {
      db.close();
    },
  };
}
