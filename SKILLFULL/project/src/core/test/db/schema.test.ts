import { describe, expect, it } from 'vitest';
import { getSchemaVersion, migrate, SCHEMA_VERSION, TABLE_NAMES } from '../../src/db';
import { makeDb } from './helpers';

describe('schema & migrations', () => {
  it('creates all tables and sets user_version', () => {
    const { driver } = makeDb();
    expect(getSchemaVersion(driver)).toBe(SCHEMA_VERSION);
    const tables = driver.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'").map((r) => r.name);
    for (const t of TABLE_NAMES) expect(tables).toContain(t);
  });

  it('is idempotent', () => {
    const { driver } = makeDb();
    expect(migrate(driver)).toBe(SCHEMA_VERSION);
    expect(migrate(driver)).toBe(SCHEMA_VERSION);
  });

  it('refuses a newer schema version', () => {
    const { driver } = makeDb();
    driver.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
    expect(() => migrate(driver)).toThrow(/newer/);
  });
});
