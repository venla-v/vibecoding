/**
 * Exercises ExpoSqliteDriver against a fake expo-sqlite database whose *Sync methods are
 * implemented with node:sqlite, then runs core's migrations/repositories on top of it.
 */
import { DatabaseSync } from 'node:sqlite';
import { openGymDatabase } from '@gym/core';
import type { SQLiteDatabase } from 'expo-sqlite';
import { createExpoSqliteDriver } from '../src/db/expoSqliteDriver';

function fakeExpoDb(): SQLiteDatabase {
  const db = new DatabaseSync(':memory:');
  const fake = {
    execSync: (sql: string) => db.exec(sql),
    runSync: (sql: string, params: unknown[]) => {
      const r = db.prepare(sql).run(...(params as never[]));
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    getFirstSync: (sql: string, params: unknown[]) => db.prepare(sql).get(...(params as never[])) ?? null,
    getAllSync: (sql: string, params: unknown[]) => db.prepare(sql).all(...(params as never[])),
    withTransactionSync: (task: () => void) => {
      db.exec('BEGIN');
      try {
        task();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    closeSync: () => db.close(),
  };
  return fake as unknown as SQLiteDatabase;
}

describe('ExpoSqliteDriver', () => {
  it('maps get() null to undefined, returns changes and run results', () => {
    const d = createExpoSqliteDriver(fakeExpoDb());
    d.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)');
    expect(d.run('INSERT INTO t (v) VALUES (?)', ['a']).changes).toBe(1);
    expect(d.get<{ v: string }>('SELECT v FROM t WHERE id = ?', [1])).toEqual({ v: 'a' });
    expect(d.get('SELECT v FROM t WHERE id = ?', [99])).toBeUndefined();
    expect(d.all('SELECT v FROM t')).toHaveLength(1);
  });

  it('returns the transaction result and rolls back on error', () => {
    const d = createExpoSqliteDriver(fakeExpoDb());
    d.exec('CREATE TABLE t (v TEXT)');
    expect(d.transaction(() => (d.run('INSERT INTO t VALUES (?)', ['x']), 7))).toBe(7);
    expect(() =>
      d.transaction(() => {
        d.run('INSERT INTO t VALUES (?)', ['y']);
        throw new Error('nope');
      }),
    ).toThrow('nope');
    expect(d.all('SELECT v FROM t')).toEqual([{ v: 'x' }]);
  });

  it('runs core migrations and persists an active workout (FR-13)', () => {
    const driver = createExpoSqliteDriver(fakeExpoDb());
    const db = openGymDatabase(driver);
    const s = db.workouts.startEmpty('Push');
    // A second GymDatabase over the same connection (≈ app restart) sees the session.
    expect(openGymDatabase(driver).workouts.getActive()?.id).toBe(s.id);
  });
});
