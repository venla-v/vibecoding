import { describe, expect, it } from 'vitest';
import { MIGRATIONS } from '../../src/db';
import { openGymDatabase } from '../../src/db';
import { openNodeSqliteDriver } from '../../src/db/nodeSqliteDriver';
import {
  SyncClient,
  type PullOptions,
  type PullResponse,
  type PushRequest,
  type PushResponse,
  type SyncChange,
  type SyncRow,
  type SyncTransport,
} from '../../src/sync';
import { BENCH, makeDb, SQUAT } from '../db/helpers';

/** Fake transport: records pushes, serves scripted pull pages. */
class FakeTransport implements SyncTransport {
  pushes: PushRequest[] = [];
  pages: PullResponse[] = [];
  pullCalls: { since: number; limit: number }[] = [];
  pushResponse: (req: PushRequest) => PushResponse = (req) => ({ accepted: req.changes.length, conflicts: [], serverSeq: 0 });
  beforePushResolves?: () => void;
  failPush = false;

  async push(req: PushRequest): Promise<PushResponse> {
    if (this.failPush) throw new TypeError('Network request failed');
    this.pushes.push(JSON.parse(JSON.stringify(req)));
    await Promise.resolve();
    this.beforePushResolves?.();
    return this.pushResponse(req);
  }

  async pull(since: number, limit: number, _opts?: PullOptions): Promise<PullResponse> {
    this.pullCalls.push({ since, limit });
    return this.pages.shift() ?? { changes: [], nextSince: since, hasMore: false };
  }
}

function page(changes: SyncChange[], start: number, hasMore = false): PullResponse {
  return {
    changes: changes.map((c, i) => ({ ...c, serverSeq: start + i })),
    nextSince: start + changes.length - 1,
    hasMore,
  };
}

describe('SyncClient push', () => {
  it('pushes queued local changes in dependency order and clears the queue', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    const tpl = db.templates.create('Push day', [BENCH, SQUAT]);
    db.bodyweight.add('2026-01-01', 80);
    expect(db.syncState.countDirty()).toBeGreaterThanOrEqual(3);

    const client = new SyncClient(db, t);
    const s = await client.sync();
    expect(s.pushed).toBe(t.pushes[0]!.changes.length);
    const tables = t.pushes[0]!.changes.map((c) => c.table);
    expect(tables.indexOf('templates')).toBeLessThan(tables.indexOf('template_exercises'));
    expect(t.pushes[0]!.changes.find((c) => c.table === 'templates')!.row).toMatchObject({ id: tpl.id, name: 'Push day' });
    expect(t.pushes[0]!.deviceId).toBe(db.syncState.getDeviceId());
    expect(db.syncState.countDirty()).toBe(0);

    await client.sync();
    expect(t.pushes).toHaveLength(1); // nothing left to push
  });

  it('keeps edits made while a push is in flight queued for the next sync', async () => {
    const { db, clock } = makeDb();
    const t = new FakeTransport();
    const tpl = db.templates.create('A');
    t.beforePushResolves = () => {
      if (t.pushes.length === 1) db.templates.update(tpl.id, { name: 'A (edited during sync)' }); // same ms on purpose
    };
    const client = new SyncClient(db, t);
    await client.sync();
    expect(db.syncState.isDirty('templates', tpl.id)).toBe(true);
    clock.advance(1000);
    await client.sync();
    expect(t.pushes[1]!.changes.map((c) => c.row.name)).toContain('A (edited during sync)');
    expect(db.syncState.countDirty()).toBe(0);
  });

  it('batches large pushes', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    for (let i = 0; i < 5; i++) db.templates.create(`T${i}`);
    await new SyncClient(db, t, { pushBatchSize: 2 }).sync();
    expect(t.pushes.map((p) => p.changes.length)).toEqual([2, 2, 1]);
  });

  it('keeps the queue when the transport fails', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    db.templates.create('Offline');
    t.failPush = true;
    await expect(new SyncClient(db, t).sync()).rejects.toThrow('Network request failed');
    expect(db.syncState.countDirty()).toBe(1);
    expect(db.syncState.getLastSyncedAt()).toBeNull();
  });

  it('records conflicts reported by the server', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    const tpl = db.templates.create('Mine');
    t.pushResponse = (req) => ({
      accepted: 0,
      serverSeq: 7,
      conflicts: [
        {
          table: 'templates',
          recordId: tpl.id,
          winner: 'server',
          winningUpdatedAt: tpl.updatedAt + 5,
          losingUpdatedAt: tpl.updatedAt,
          losingRow: req.changes[0]!.row,
        },
      ],
    });
    const s = await new SyncClient(db, t).sync();
    expect(s.conflicts).toHaveLength(1);
    const [c] = db.syncState.listConflicts();
    expect(c).toMatchObject({ tableName: 'templates', recordId: tpl.id, source: 'push', winner: 'remote' });
    expect(c!.losingRow.name).toBe('Mine');
  });

  it('adopts the winning server version returned with a rejected push', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    const tpl = db.templates.create('Stale');
    t.pushResponse = (req) => ({
      accepted: 0,
      serverSeq: 7,
      conflicts: [
        {
          table: 'templates',
          recordId: tpl.id,
          winner: 'server',
          winningUpdatedAt: tpl.updatedAt + 5,
          losingUpdatedAt: tpl.updatedAt,
          losingRow: req.changes[0]!.row,
          winningRow: { ...req.changes[0]!.row, name: 'Server wins', updatedAt: tpl.updatedAt + 5 },
        },
      ],
    });
    await new SyncClient(db, t).sync();
    expect(db.templates.get(tpl.id)!.name).toBe('Server wins');
    expect(db.syncState.countDirty()).toBe(0);
  });

  it('sends the pull cursor with the push and shares a running sync', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    db.syncState.setCursor(42);
    db.templates.create('X');
    const client = new SyncClient(db, t);
    const [a, b] = await Promise.all([client.sync(), client.sync()]);
    expect(a).toBe(b);
    expect(t.pushes).toHaveLength(1);
    expect(t.pushes[0]!.cursor).toBe(42);
  });
});

describe('SyncClient pull', () => {
  function remoteTemplate(id: string, name: string, updatedAt: number, deletedAt: number | null = null) {
    return { table: 'templates' as const, row: { id, name, note: '', createdAt: 1, updatedAt, deletedAt } };
  }

  it('applies remote pages, follows hasMore and stores the cursor', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    t.pages = [
      page([remoteTemplate('r1', 'Remote 1', 100), remoteTemplate('r2', 'Remote 2', 100)], 1, true),
      page([remoteTemplate('r3', 'Remote 3', 100)], 3, false),
    ];
    const s = await new SyncClient(db, t, { pullPageSize: 2 }).sync();
    expect(t.pullCalls).toEqual([
      { since: 0, limit: 2 },
      { since: 2, limit: 2 },
    ]);
    expect(s).toMatchObject({ pulled: 3, applied: 3, cursor: 3 });
    expect(db.syncState.getCursor()).toBe(3);
    expect(db.templates.list().map((x) => x.name).sort()).toEqual(['Remote 1', 'Remote 2', 'Remote 3']);
    // pulled rows are not queued for push again
    expect(db.syncState.countDirty()).toBe(0);
  });

  it('propagates tombstones', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    t.pages = [page([remoteTemplate('r1', 'Gone', 100)], 1)];
    const client = new SyncClient(db, t);
    await client.sync();
    expect(db.templates.get('r1')).toBeDefined();
    t.pages = [page([remoteTemplate('r1', 'Gone', 200, 200)], 2)];
    await client.sync();
    expect(db.templates.get('r1')).toBeUndefined();
    expect(db.store.get('templates', 'r1', { includeDeleted: true })!.deletedAt).toBe(200);
  });

  it('ignores the echo of its own pushed rows', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    const tpl = db.templates.create('Echo');
    const client = new SyncClient(db, t);
    await client.sync();
    const pushedRow = t.pushes[0]!.changes[0]!.row;
    t.pages = [page([{ table: 'templates', row: pushedRow }], 1)];
    const s = await client.sync();
    expect(s).toMatchObject({ pulled: 1, applied: 0 });
    expect(db.syncState.countDirty()).toBe(0);
    expect(db.templates.get(tpl.id)!.name).toBe('Echo');
  });

  it('keeps a newer unpushed local edit and records the remote version as conflict', async () => {
    const { db, clock } = makeDb();
    const t = new FakeTransport();
    t.pages = [page([remoteTemplate('r1', 'Base', 100)], 1)];
    await new SyncClient(db, t).sync();
    clock.advance(10_000);
    db.templates.create('trigger push');
    const t2 = new FakeTransport();
    let localUpdatedAt = 0;
    t2.beforePushResolves = () => {
      localUpdatedAt = db.templates.update('r1', { name: 'Local newest' }).updatedAt; // queued during push -> dirty at pull
    };
    t2.pages = [page([remoteTemplate('r1', 'Remote older', 5_000)], 2)];
    const s2 = await new SyncClient(db, t2).sync();
    expect(db.templates.get('r1')!.name).toBe('Local newest');
    expect(db.syncState.isDirty('templates', 'r1')).toBe(true);
    expect(s2.conflicts).toHaveLength(1);
    expect(s2.conflicts[0]).toMatchObject({ source: 'pull', winner: 'local', winningUpdatedAt: localUpdatedAt });
    expect(s2.conflicts[0]!.losingRow.name).toBe('Remote older');
  });

  it('applies a newer remote version over an unpushed local edit and keeps the local one as conflict', async () => {
    const { db, clock } = makeDb();
    const client0 = new SyncClient(db, new FakeTransport());
    const t = new FakeTransport();
    t.pages = [page([remoteTemplate('r1', 'Base', 100)], 1)];
    await new SyncClient(db, t).sync();
    clock.advance(1000);
    const t2 = new FakeTransport();
    let localUpdatedAt = 0;
    t2.beforePushResolves = () => {
      localUpdatedAt = db.templates.update('r1', { name: 'Local' }).updatedAt; // queued during push -> still dirty at pull
    };
    db.templates.create('trigger push');
    t2.pages = [page([remoteTemplate('r1', 'Remote newer', clock() + 60_000)], 2)];
    const s = await new SyncClient(db, t2).sync();
    expect(db.templates.get('r1')!.name).toBe('Remote newer');
    expect(db.syncState.isDirty('templates', 'r1')).toBe(false);
    expect(s.conflicts).toHaveLength(1);
    expect(s.conflicts[0]).toMatchObject({ source: 'pull', winner: 'remote', winningUpdatedAt: clock() + 60_000 });
    expect(s.conflicts[0]!.losingRow).toMatchObject({ name: 'Local', updatedAt: localUpdatedAt });
    expect(client0.pendingChanges()).toBe(0);
  });

  it('skips invalid remote rows without aborting', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    t.pages = [
      page(
        [
          { table: 'templates', row: { id: 'bad', updatedAt: 5 } as never },
          remoteTemplate('ok', 'Fine', 5),
        ],
        1,
      ),
    ];
    const s = await new SyncClient(db, t).sync();
    expect(s).toMatchObject({ pulled: 2, applied: 1, skipped: 1 });
    expect(db.templates.get('ok')).toBeDefined();
  });
});

describe('local sync bookkeeping', () => {
  it('queues rows that existed before the sync migration', () => {
    const driver = openNodeSqliteDriver(':memory:');
    driver.exec(MIGRATIONS[0]!);
    driver.exec('PRAGMA user_version = 1');
    driver.run(
      `INSERT INTO "templates" ("id","createdAt","updatedAt","deletedAt","name","note") VALUES ('old', 1, 1, NULL, 'Old', '')`,
    );
    const db = openGymDatabase(driver);
    expect(db.syncState.listDirty()).toMatchObject([{ tableName: 'templates', recordId: 'old' }]);
    driver.close();
  });

  it('deleteAllLocalData clears sync state; reset keeps data and can requeue it', async () => {
    const { db } = makeDb();
    db.templates.create('A');
    db.syncState.setCursor(9);
    const id = db.syncState.getDeviceId();
    db.syncState.reset();
    expect(db.syncState.getCursor()).toBe(0);
    expect(db.syncState.getDeviceId()).toBe(id);
    db.syncState.clearDirtyRecord('templates', db.templates.list()[0]!.id);
    db.syncState.reset({ markAllDirty: true });
    expect(db.syncState.countDirty()).toBeGreaterThanOrEqual(1);
    db.deleteAllLocalData();
    expect(db.syncState.countDirty()).toBe(0);
    expect(db.syncState.getDeviceId()).not.toBe(id);
  });
});

describe('SyncClient recovery after a server restore (T-014)', () => {
  function remoteTemplate(id: string, name: string, updatedAt: number) {
    return { table: 'templates' as const, row: { id, name, note: '', createdAt: 1, updatedAt, deletedAt: null } };
  }

  /** A device that has synced templates 'kept' and 'edited' up to server seq 20. */
  async function syncedDevice() {
    const { db, clock } = makeDb();
    const kept = db.templates.create('Kept');
    const edited = db.templates.create('Edited v1');
    const t = new FakeTransport();
    t.pushResponse = (req) => ({ accepted: req.changes.length, conflicts: [], serverSeq: 20 });
    t.pages = [{ changes: [], nextSince: 20, hasMore: false }];
    await new SyncClient(db, t).sync();
    expect(db.syncState.getKnownSeq()).toBe(20);
    expect(db.syncState.getCursor()).toBe(20);
    const row = (id: string) => ({ ...db.store.get('templates', id)! }) as unknown as SyncRow;
    return { db, clock, kept: row(kept.id), editedV1: row(edited.id) };
  }

  it('re-synchronizes from 0 when the server answers a push with reset', async () => {
    const { db, clock, kept, editedV1 } = await syncedDevice();
    // after the server's backup was taken, the device edits one record and creates another (both synced)
    clock.advance(1000);
    db.templates.update(editedV1.id, { name: 'Edited v2' });
    const created = db.templates.create('Created after backup');
    const t1 = new FakeTransport();
    t1.pushResponse = () => ({ accepted: 2, conflicts: [], serverSeq: 22 });
    t1.pages = [{ changes: [], nextSince: 22, hasMore: false }];
    await new SyncClient(db, t1).sync();
    expect(db.syncState.countDirty()).toBe(0);

    // The server is restored to the backup (knows kept + edited v1, plus a row written later by another device).
    clock.advance(1000);
    const local = db.templates.create('Local, unsynced'); // a genuine pending edit
    const t = new FakeTransport();
    let pushCount = 0;
    t.pushResponse = (req) => {
      pushCount++;
      if (pushCount === 1) {
        expect(req.knownSeq).toBe(22);
        return { accepted: 0, conflicts: [], serverSeq: 21, reset: true };
      }
      return { accepted: req.changes.length, conflicts: [], serverSeq: 30 };
    };
    t.pages = [
      {
        changes: [
          { table: 'templates', row: kept, serverSeq: 3 },
          { table: 'templates', row: editedV1, serverSeq: 4 },
          { ...remoteTemplate('other', 'From device B after restore', clock()), serverSeq: 21 },
        ],
        nextSince: 21,
        hasMore: false,
      },
    ];
    const s = await new SyncClient(db, t).sync();

    expect(s.reset).toBe(true);
    expect(s.conflicts).toEqual([]);
    expect(t.pullCalls[0]!.since).toBe(0);
    expect(t.pushes).toHaveLength(2);
    expect(t.pushes[0]!.changes.map((c) => c.row.id)).toEqual([local.id]); // rejected first attempt
    // re-upload: the newer local version, the row the server lost, and the pending edit; not the unchanged one
    const reuploaded = t.pushes[1]!.changes.map((c) => c.row.id).sort();
    expect(reuploaded).toEqual([created.id, editedV1.id, local.id].sort());
    expect(t.pushes[1]!.changes.find((c) => c.row.id === editedV1.id)!.row.name).toBe('Edited v2');
    expect(t.pushes[1]!.cursor).toBe(21);
    // B's row arrived, local data intact, queue empty, state consistent
    expect(db.templates.get('other')!.name).toBe('From device B after restore');
    expect(db.templates.get(editedV1.id)!.name).toBe('Edited v2');
    expect(db.syncState.countDirty()).toBe(0);
    expect(db.syncState.isResyncPending()).toBe(false);
    expect(db.syncState.getCursor()).toBe(21);
    expect(db.syncState.getKnownSeq()).toBe(30);
  });

  it('re-synchronizes when the reset comes with a pull, and resumes an interrupted re-synchronization', async () => {
    const { db, kept } = await syncedDevice();
    const t = new FakeTransport();
    t.pages = [{ changes: [], nextSince: 0, hasMore: false, reset: true }];
    const origPull = t.pull.bind(t);
    let failResyncPull = true;
    t.pull = async (since, limit, opts) => {
      if (t.pullCalls.length >= 1 && failResyncPull) throw new TypeError('Network request failed');
      return origPull(since, limit, opts);
    };
    await expect(new SyncClient(db, t).sync()).rejects.toThrow('Network request failed');
    expect(t.pullCalls[0]).toMatchObject({ since: 20 });
    expect(db.syncState.isResyncPending()).toBe(true);
    expect(db.syncState.getCursor()).toBe(0);
    expect(db.syncState.getKnownSeq()).toBe(0);

    // Next sync: resumes the re-synchronization (pull from 0 first), server only has 'kept'.
    failResyncPull = false;
    t.pages = [{ changes: [{ table: 'templates', row: kept, serverSeq: 1 }], nextSince: 1, hasMore: false }];
    t.pushResponse = (req) => ({ accepted: req.changes.length, conflicts: [], serverSeq: 2 });
    const s = await new SyncClient(db, t).sync();
    expect(s.reset).toBe(true);
    expect(t.pullCalls.at(-1)).toMatchObject({ since: 0 });
    expect(t.pushes).toHaveLength(1);
    expect(t.pushes[0]!.changes.map((c) => c.row.name)).toEqual(['Edited v1']);
    expect(db.syncState.isResyncPending()).toBe(false);

    // A normal sync afterwards does not reset.
    const s2 = await new SyncClient(db, t).sync();
    expect(s2.reset).toBe(false);
  });

  it('sends deviceId and knownSeq with pulls', async () => {
    const { db } = await syncedDevice();
    const t = new FakeTransport();
    const opts: unknown[] = [];
    const origPull = t.pull.bind(t);
    t.pull = (since, limit, o) => {
      opts.push(o);
      return origPull(since, limit, o);
    };
    await new SyncClient(db, t).sync();
    expect(opts).toEqual([{ deviceId: db.syncState.getDeviceId(), knownSeq: 20 }]);
  });
});

describe('SyncClient.abort (T-016)', () => {
  it('a pull page arriving after abort() + local wipe is discarded and the cursor is not written', async () => {
    const { db } = makeDb();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const row: SyncRow = { id: 'b1', createdAt: 1, updatedAt: 1, deletedAt: null, date: '2026-01-01', weightKg: 80 };
    const transport: SyncTransport = {
      push: async (req) => ({ accepted: req.changes.length, conflicts: [], serverSeq: 1 }),
      pull: async () => {
        await gate;
        return { changes: [{ table: 'bodyweight', row, serverSeq: 1 }], nextSince: 1, hasMore: false };
      },
    };
    const client = new SyncClient(db, transport);
    const running = client.sync();
    await new Promise((r) => setTimeout(r, 5));
    const aborted = client.abort();
    release();
    await aborted;
    await expect(running).rejects.toThrow('Sync aborted');
    db.deleteAllLocalData();
    expect(db.driver.all('SELECT id FROM bodyweight')).toEqual([]);
    expect(db.syncState.getCursor()).toBe(0);
    expect(db.syncState.getLastSyncedAt()).toBeNull();
    // a later sync works normally
    const t2 = new FakeTransport();
    const s = await new SyncClient(db, t2).sync();
    expect(s.reset).toBe(false);
  });

  it('abort() without a running sync is a no-op and later syncs work', async () => {
    const { db } = makeDb();
    const t = new FakeTransport();
    const client = new SyncClient(db, t);
    await client.abort();
    db.bodyweight.add('2026-01-01', 80);
    expect((await client.sync()).pushed).toBeGreaterThan(0);
  });
});
