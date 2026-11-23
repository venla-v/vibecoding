/**
 * End-to-end (T-014, NFR-15): the server database is restored from an older backup while devices keep
 * their local data and cursors. Two devices sync through the real Express app over real HTTP; the
 * restore uses the real backup function on a file database and swaps the app to the restored copy.
 */
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AuthApiClient,
  fixedClock,
  HttpSyncTransport,
  MemoryTokenStore,
  openGymDatabase,
  setClock,
  SyncClient,
  type GymDatabase,
} from '@gym/core';
import { openNodeSqliteDriver, type NodeSqliteDriver } from '@gym/core/node-sqlite';
import { backupDatabase } from '../src/backup.js';
import { openDatabase, type Db } from '../src/db.js';
import { makeTestContext, type TestContext } from './helpers.js';

const BENCH = 'builtin-bench-press';
const T0 = Date.UTC(2026, 2, 2, 17, 0, 0);
const clock = fixedClock(T0);

let dir: string;
let dbPath: string;
let ctx: TestContext;
let handler: RequestListener;
let server: Server;
let baseUrl: string;
const drivers: NodeSqliteDriver[] = [];
const dbs: Db[] = [];

interface Device {
  db: GymDatabase;
  auth: AuthApiClient;
  sync: SyncClient;
}

function device(): Device {
  const driver = openNodeSqliteDriver(':memory:');
  drivers.push(driver);
  const db = openGymDatabase(driver);
  const auth = new AuthApiClient({ baseUrl, tokenStore: new MemoryTokenStore() });
  const transport = new HttpSyncTransport({
    baseUrl,
    getAccessToken: () => auth.getAccessToken(),
    refreshAccessToken: () => auth.refreshAccessToken(),
  });
  return { db, auth, sync: new SyncClient(db, transport) };
}

/** Stop using the live DB, replace it with the backup file, and serve a new app on the restored copy. */
async function restoreServerFrom(backupPath: string): Promise<void> {
  ctx.db.close();
  for (const suffix of ['', '-wal', '-shm']) rmSync(dbPath + suffix, { force: true });
  copyFileSync(backupPath, dbPath);
  const restored = openDatabase(dbPath);
  dbs.push(restored);
  ctx = await makeTestContext({ ...ctx.config }, { db: restored }); // same JWT secret and encryption key
  ctx.clock.t = clock();
  handler = ctx.app as unknown as RequestListener;
}

const names = (d: Device) => d.db.templates.list().map((t) => t.name).sort();

beforeEach(async () => {
  setClock(clock);
  clock.set(T0);
  dir = mkdtempSync(join(tmpdir(), 'gym-restore-'));
  dbPath = join(dir, 'gym.sqlite');
  const db = openDatabase(dbPath);
  dbs.push(db);
  ctx = await makeTestContext({}, { db });
  ctx.clock.t = T0;
  handler = ctx.app as unknown as RequestListener;
  server = createServer((req, res) => handler(req, res));
  server.listen(0, '127.0.0.1');
  await new Promise<void>((r) => server.once('listening', () => r()));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  setClock();
  await new Promise<void>((r) => server.close(() => r()));
  while (drivers.length) drivers.pop()!.close();
  for (const db of dbs.splice(0)) {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  }
  rmSync(dir, { recursive: true, force: true });
});

describe('sync after a server restore from an older backup (real HTTP)', () => {
  it('devices recover: data written after the backup is re-uploaded and data written after the restore reaches everyone', async () => {
    const A = device();
    const B = device();
    await A.auth.register('restore@example.com', 'correct horse');
    await B.auth.login('restore@example.com', 'correct horse');

    // Before the backup: A creates a template, both devices are in sync.
    const base = A.db.templates.create('Base', [BENCH]);
    await A.sync.sync();
    await B.sync.sync();
    expect(names(B)).toEqual(['Base']);

    const backupPath = join(dir, 'backups', 'gym-backup.sqlite');
    await backupDatabase(dbPath, backupPath);

    // After the backup: A edits the template and creates another one; both reach the server.
    clock.advance(60_000);
    A.db.templates.update(base.id, { name: 'Base renamed' });
    A.db.templates.create('After backup', [BENCH]);
    const a1 = await A.sync.sync();
    expect(a1.reset).toBe(false);
    const aCursor = A.db.syncState.getCursor();
    expect(aCursor).toBeGreaterThan(0);

    // The server is restored from the backup: A's post-backup writes are gone there.
    await restoreServerFrom(backupPath);

    // After the restore: B (whose cursor is not ahead) writes enough to push the server counter past A's cursor.
    clock.advance(60_000);
    for (let i = 1; i <= 6; i++) B.db.templates.create(`B after restore ${i}`);
    const b1 = await B.sync.sync();
    expect(b1.reset).toBe(false);
    const counter = ctx.db.get<{ value: number }>('SELECT value FROM sync_counter WHERE id = 1')!.value;
    expect(counter).toBeGreaterThan(aCursor); // a plain "cursor > counter" check would not notice the restore any more

    // A syncs: the server detects that A has seen more than it holds, A re-synchronizes.
    const a2 = await A.sync.sync();
    expect(a2.reset).toBe(true);
    expect(a2.conflicts).toEqual([]);
    expect(A.db.syncState.countDirty()).toBe(0);

    // B syncs again and gets A's re-uploaded data.
    const b2 = await B.sync.sync();
    expect(b2.reset).toBe(false);

    const expected = ['After backup', 'Base renamed', ...[1, 2, 3, 4, 5, 6].map((i) => `B after restore ${i}`)].sort();
    expect(names(A)).toEqual(expected);
    expect(names(B)).toEqual(expected);
    // template exercises came along too
    for (const d of [A, B]) {
      const after = d.db.templates.list().find((t) => t.name === 'After backup')!;
      expect(d.db.templates.get(after.id)!.exercises.map((e) => e.exerciseId)).toEqual([BENCH]);
    }

    // The server has everything as well (decrypted export).
    const exp = (await fetch(`${baseUrl}/sync/export`, {
      headers: { Authorization: `Bearer ${await A.auth.getAccessToken()}` },
    }).then((r) => r.json())) as { records: { templates: { name: string; deletedAt: number | null }[] } };
    expect(exp.records.templates.filter((t) => t.deletedAt == null).map((t) => t.name).sort()).toEqual(expected);

    // Steady state: further syncs neither reset nor transfer anything new.
    const a3 = await A.sync.sync();
    const b3 = await B.sync.sync();
    expect([a3.reset, b3.reset]).toEqual([false, false]);
    expect([a3.pushed, b3.pushed]).toEqual([0, 0]);
  });

  it('a device that writes after the restore while its own cursor is ahead recovers in the same sync', async () => {
    const A = device();
    await A.auth.register('restore2@example.com', 'correct horse');
    A.db.templates.create('Before');
    await A.sync.sync();
    const backupPath = join(dir, 'gym-backup-2.sqlite');
    await backupDatabase(dbPath, backupPath);
    clock.advance(1_000);
    A.db.templates.create('Lost on server');
    await A.sync.sync();
    await restoreServerFrom(backupPath);

    clock.advance(1_000);
    A.db.templates.create('Written after restore');
    const s = await A.sync.sync();
    expect(s.reset).toBe(true);

    const B = device();
    await B.auth.login('restore2@example.com', 'correct horse');
    await B.sync.sync();
    expect(names(B)).toEqual(['Before', 'Lost on server', 'Written after restore']);
  });
});
