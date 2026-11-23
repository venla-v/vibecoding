import { describe, expect, it } from 'vitest';
import {
  applySyncResponse,
  buildPushPayload,
  canonicalJson,
  changesSince,
  compareVersions,
  emptyDataset,
  hasPendingChanges,
  initialClientSyncState,
  liveRecords,
  markAllDirty,
  mergeIncoming,
  processPush,
  recordLocalChange,
  SYNC_LIMITS,
  validateChange,
  validatePushPayload,
  type BodyweightEntry,
  type ClientSyncState,
  type ServerRecord,
  type SyncChange,
  type SyncCollection,
  type SyncConflict,
  type SyncDataset,
  type SyncPushPayload,
  type SyncResponse,
  type UserSettings,
  type WorkoutSession,
} from '../src';

// --- in-memory server (what the backend does per user) -----------------------------------
class MemServer {
  records = new Map<string, ServerRecord>();
  conflicts = new Map<string, SyncConflict>();
  lastSeq = 0;
  now = Date.parse('2026-01-01T00:00:00Z');

  sync(raw: unknown, pullLimit?: number): SyncResponse {
    const v = validatePushPayload(raw, { now: this.now });
    if (!v.ok) throw new Error(v.error.code);
    const out = processPush(
      (c, id) => this.records.get(`${c}:${id}`),
      v.payload.changes,
      this.lastSeq,
      v.invalid,
    );
    for (const w of out.writes) this.records.set(`${w.collection}:${w.id}`, w);
    for (const c of out.conflicts) this.conflicts.set(c.key, c);
    this.lastSeq = out.lastSeq;
    const pull = changesSince(this.records.values(), v.payload.since, pullLimit);
    return { results: out.results, ...pull };
  }
}

class Device {
  ds: SyncDataset = emptyDataset();
  st: ClientSyncState;
  constructor(id: string) {
    this.st = initialClientSyncState(id);
  }
  put<C extends SyncCollection>(c: C, rec: Parameters<typeof recordLocalChange<C>>[3]) {
    ({ dataset: this.ds, state: this.st } = recordLocalChange(this.ds, this.st, c, rec));
  }
  /** One round trip; loops while server has more pages. */
  sync(server: MemServer, pullLimit?: number) {
    let more = true;
    for (let i = 0; more; i++) {
      if (i > 20) throw new Error('sync did not converge');
      const payload = buildPushPayload(this.ds, this.st);
      const res = server.sync(JSON.parse(JSON.stringify(payload)), pullLimit);
      ({ dataset: this.ds, state: this.st } = applySyncResponse(this.ds, this.st, payload.changes, res));
      more = res.hasMore || hasPendingChanges(this.st);
    }
  }
}

const T = (min: number) => new Date(Date.UTC(2025, 11, 31, 12, min)).toISOString();
const bw = (id: string, kg: number, min: number, deleted = false): BodyweightEntry => ({
  id,
  date: '2025-12-31',
  weightKg: kg,
  updatedAt: T(min),
  ...(deleted ? { deleted: true } : {}),
});
const session = (id: string, min: number, extra: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id,
  startedAt: T(0),
  exercises: [],
  updatedAt: T(min),
  ...extra,
});
const change = (rec: BodyweightEntry, extra: Partial<SyncChange> = {}): SyncChange => ({
  collection: 'bodyweight',
  id: rec.id,
  updatedAt: rec.updatedAt,
  deleted: rec.deleted === true,
  data: rec,
  ...extra,
});

describe('canonicalJson / compareVersions', () => {
  it('is key-order independent and drops undefined', () => {
    expect(canonicalJson({ b: 1, a: [1, { d: 2, c: undefined }] })).toBe(canonicalJson({ a: [1, { d: 2 }], b: 1 }));
  });
  it('orders by time, then live over tombstone, then deviceId, then content', () => {
    const a = change(bw('x', 80, 1));
    expect(compareVersions(change(bw('x', 80, 2)), a)).toBeGreaterThan(0);
    expect(compareVersions(change(bw('x', 80, 1, true)), a)).toBeLessThan(0);
    expect(compareVersions({ ...a, deviceId: 'B' }, { ...a, deviceId: 'A' })).toBeGreaterThan(0);
    const b = change(bw('x', 81, 1));
    expect(compareVersions(b, a)).toBe(-compareVersions(a, b));
    expect(compareVersions(a, a)).toBe(0);
  });
});

describe('mergeIncoming', () => {
  const srv = (rec: BodyweightEntry, seq: number, deviceId = 'A'): ServerRecord => ({ ...change(rec), deviceId, seq });

  it('inserts new and ignores identical re-push', () => {
    expect(mergeIncoming(undefined, change(bw('x', 80, 1))).action).toBe('insert');
    const s = srv(bw('x', 80, 1), 3);
    expect(mergeIncoming(s, { ...change(bw('x', 80, 1)), deviceId: 'A' }).action).toBe('unchanged');
  });
  it('fast-forwards when based on the current server version, even with an older clock', () => {
    const s = srv(bw('x', 80, 10), 3);
    const m = mergeIncoming(s, change(bw('x', 82, 5), { baseSeq: 3, deviceId: 'B' }));
    expect(m.action).toBe('replace');
    expect(m.conflict).toBeUndefined();
  });
  it('concurrent edits: newer wins, loser preserved as conflict', () => {
    const s = srv(bw('x', 80, 10), 3);
    const m = mergeIncoming(s, change(bw('x', 82, 5), { baseSeq: 1, deviceId: 'B' }));
    expect(m.action).toBe('keep');
    expect(m.conflict?.lost.data).toMatchObject({ weightKg: 82 });
    const m2 = mergeIncoming(s, change(bw('x', 82, 20), { deviceId: 'B' }));
    expect(m2.action).toBe('replace');
    expect(m2.conflict?.lost.data).toMatchObject({ weightKg: 80 });
  });
  it('delete vs edit: delete wins only if newer; a lost edit is preserved, a lost delete is not a conflict', () => {
    const s = srv(bw('x', 80, 10), 3);
    const older = mergeIncoming(s, change(bw('x', 80, 5, true), { baseSeq: 1, deviceId: 'B' }));
    expect(older.action).toBe('keep');
    expect(older.conflict).toBeUndefined();
    const newer = mergeIncoming(s, change(bw('x', 80, 15, true), { baseSeq: 1, deviceId: 'B' }));
    expect(newer.action).toBe('replace');
    expect(newer.winner.deleted).toBe(true);
    expect(newer.conflict?.lost.deleted).toBe(false);
    // same timestamp: the live record wins
    const tie = mergeIncoming(s, change(bw('x', 80, 10, true), { baseSeq: 1, deviceId: 'Z' }));
    expect(tie.action).toBe('keep');
  });
  it('same-timestamp ties are deterministic regardless of arrival order', () => {
    const a = change(bw('x', 80, 10), { deviceId: 'A' });
    const b = change(bw('x', 90, 10), { deviceId: 'B' });
    const r1 = mergeIncoming({ ...a, seq: 1 }, b).winner;
    const r2 = mergeIncoming({ ...b, seq: 1 }, a).winner;
    expect(r1.data).toEqual(r2.data);
    expect(r1.deviceId).toBe('B');
  });
  it('sessions: a finished workout beats a newer unfinished copy in a conflict', () => {
    const finished: ServerRecord = {
      collection: 'sessions', id: 's', updatedAt: T(10), deleted: false, deviceId: 'A', seq: 2,
      data: session('s', 10, { endedAt: T(10) }),
    };
    const unfinished: SyncChange = {
      collection: 'sessions', id: 's', updatedAt: T(20), deleted: false, deviceId: 'B', baseSeq: 1,
      data: session('s', 20),
    };
    const m = mergeIncoming(finished, unfinished);
    expect(m.action).toBe('keep');
    expect(m.conflict?.lost.data).toMatchObject({ updatedAt: T(20) });
  });
});

describe('validation', () => {
  it('accepts a valid change', () => {
    expect(validateChange(change(bw('x', 80, 1))).ok).toBe(true);
  });
  it.each([
    [{ ...change(bw('x', 80, 1)), collection: 'users' }, 'UNKNOWN_COLLECTION'],
    [{ ...change(bw('x', 80, 1)), id: '' }, 'INVALID_ID'],
    [{ ...change(bw('x', 80, 1)), updatedAt: 'yesterday' }, 'INVALID_TIMESTAMP'],
    [{ ...change(bw('x', 80, 1)), data: [] }, 'INVALID_DATA'],
    [{ ...change(bw('x', 80, 1)), data: bw('y', 80, 1) }, 'INVALID_DATA'],
    [change({ ...bw('x', 80, 1), weightKg: -1 }), 'INVALID_DATA'],
    [{ ...change(bw('x', 80, 1)), baseSeq: -1 }, 'INVALID_PAYLOAD'],
    [{ ...change(bw('x', 80, 1)), data: { ...bw('x', 80, 1), note: 'a'.repeat(SYNC_LIMITS.maxRecordJsonLength) } }, 'TOO_LARGE'],
    [{ collection: 'settings', id: 'other', updatedAt: T(1), deleted: false, data: { units: 'kg', updatedAt: T(1) } }, 'INVALID_ID'],
    [
      { collection: 'exercises', id: 'bi-x', updatedAt: T(1), deleted: false, data: { id: 'bi-x', name: 'X', muscleGroup: 'chest', builtIn: true, updatedAt: T(1) } },
      'BUILT_IN_READONLY',
    ],
    [null, 'INVALID_PAYLOAD'],
  ])('rejects %#', (input, code) => {
    const r = validateChange(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe(code);
  });
  it('rejects timestamps far in the future when a server clock is given', () => {
    const r = validateChange(change(bw('x', 80, 1)), { now: Date.parse('2025-01-01T00:00:00Z') });
    expect(r.ok ? 'ok' : r.error.code).toBe('TIMESTAMP_IN_FUTURE');
  });
  it('tombstones skip shape checks', () => {
    const tomb = { id: 'x', updatedAt: T(1), deleted: true } as unknown as BodyweightEntry;
    expect(validateChange(change(tomb)).ok).toBe(true);
  });
  it('payload: per-change errors are collected, payload errors fail', () => {
    const v = validatePushPayload({ deviceId: 'A', since: 0, changes: [change(bw('x', 80, 1)), { bad: 1 }] });
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.payload.changes).toHaveLength(1);
      expect(v.payload.changes[0]?.deviceId).toBe('A');
      expect(v.invalid[0]).toMatchObject({ index: 1, code: 'UNKNOWN_COLLECTION' });
    }
    expect(validatePushPayload({ deviceId: 'A', since: -1, changes: [] }).ok).toBe(false);
    expect(validatePushPayload({ since: 0, changes: [] }).ok).toBe(false);
    const many = Array.from({ length: SYNC_LIMITS.maxChangesPerPush + 1 }, () => ({}));
    const r = validatePushPayload({ deviceId: 'A', since: 0, changes: many });
    expect(r.ok ? 'ok' : r.error.code).toBe('TOO_MANY_CHANGES');
  });
  it('server reports rejected changes in results', () => {
    const server = new MemServer();
    const res = server.sync({ deviceId: 'A', since: 0, changes: [{ collection: 'nope' }] });
    expect(res.results).toEqual([expect.objectContaining({ status: 'rejected' })]);
  });
});

describe('changesSince', () => {
  it('pages by seq', () => {
    const recs = [3, 1, 2].map((seq) => ({ ...change(bw(`x${seq}`, 80, seq)), seq }));
    const p1 = changesSince(recs, 0, 2);
    expect(p1.changes.map((r) => r.seq)).toEqual([1, 2]);
    expect(p1).toMatchObject({ cursor: 2, hasMore: true });
    const p2 = changesSince(recs, p1.cursor, 2);
    expect(p2).toMatchObject({ cursor: 3, hasMore: false });
    expect(changesSince(recs, 3)).toEqual({ changes: [], cursor: 3, hasMore: false });
  });
});

describe('client/server round trips', () => {
  it('data created on one device appears on a newly signed-in device (NFR-31)', () => {
    const server = new MemServer();
    const a = new Device('A');
    a.put('bodyweight', bw('w1', 80, 1));
    a.put('sessions', session('s1', 2, { endedAt: T(2) }));
    const settings: UserSettings = { units: 'lb', theme: 'dark', restTimerSeconds: 60, updatedAt: T(3) };
    a.put('settings', settings);
    expect(a.st.dirty).toHaveProperty(['settings:settings']);
    a.sync(server);
    expect(hasPendingChanges(a.st)).toBe(false);
    expect(a.st.cursor).toBe(3);

    const b = new Device('B');
    b.sync(server);
    expect(b.ds.bodyweight.w1?.weightKg).toBe(80);
    expect(b.ds.sessions.s1?.endedAt).toBe(T(2));
    expect(b.ds.settings.settings?.units).toBe('lb');
    expect(b.st.cursor).toBe(3);
  });

  it('offline edits on both devices: newest wins on both, loser kept on server', () => {
    const server = new MemServer();
    const a = new Device('A');
    const b = new Device('B');
    a.put('bodyweight', bw('w', 80, 1));
    a.sync(server);
    b.sync(server);
    // both offline
    a.put('bodyweight', bw('w', 81, 5));
    b.put('bodyweight', bw('w', 82, 6));
    a.put('bodyweight', bw('a-only', 70, 5));
    b.put('bodyweight', bw('b-only', 71, 6));
    a.sync(server);
    b.sync(server);
    a.sync(server);
    for (const d of [a, b]) {
      expect(d.ds.bodyweight.w?.weightKg).toBe(82);
      expect(Object.keys(d.ds.bodyweight).sort()).toEqual(['a-only', 'b-only', 'w']);
      expect(hasPendingChanges(d.st)).toBe(false);
    }
    const conflicts = [...server.conflicts.values()];
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.lost).toMatchObject({ deviceId: 'A', data: { weightKg: 81 } });
  });

  it('sequential edits on two devices produce no conflicts', () => {
    const server = new MemServer();
    const a = new Device('A');
    const b = new Device('B');
    a.put('bodyweight', bw('w', 80, 1));
    a.sync(server);
    b.sync(server);
    b.put('bodyweight', bw('w', 81, 2));
    b.sync(server);
    a.sync(server);
    a.put('bodyweight', bw('w', 82, 3));
    a.sync(server);
    b.sync(server);
    expect(b.ds.bodyweight.w?.weightKg).toBe(82);
    expect(server.conflicts.size).toBe(0);
  });

  it('delete on one device vs older edit on the other: delete wins, edit preserved', () => {
    const server = new MemServer();
    const a = new Device('A');
    const b = new Device('B');
    a.put('bodyweight', bw('w', 80, 1));
    a.sync(server);
    b.sync(server);
    b.put('bodyweight', bw('w', 85, 2));
    a.put('bodyweight', bw('w', 80, 3, true));
    b.sync(server);
    a.sync(server);
    b.sync(server);
    expect(a.ds.bodyweight.w?.deleted).toBe(true);
    expect(b.ds.bodyweight.w?.deleted).toBe(true);
    expect(liveRecords(b.ds, 'bodyweight')).toHaveLength(0);
    expect([...server.conflicts.values()][0]?.lost.data).toMatchObject({ weightKg: 85 });
  });

  it('newer edit beats an older delete', () => {
    const server = new MemServer();
    const a = new Device('A');
    const b = new Device('B');
    a.put('bodyweight', bw('w', 80, 1));
    a.sync(server);
    b.sync(server);
    a.put('bodyweight', bw('w', 80, 2, true));
    b.put('bodyweight', bw('w', 90, 3));
    a.sync(server);
    b.sync(server);
    a.sync(server);
    expect(a.ds.bodyweight.w).toMatchObject({ weightKg: 90 });
    expect(a.ds.bodyweight.w?.deleted).toBeUndefined();
    expect(server.conflicts.size).toBe(0);
  });

  it('same-timestamp edits converge deterministically', () => {
    const server = new MemServer();
    const a = new Device('A');
    const b = new Device('B');
    a.put('bodyweight', bw('w', 80, 1));
    b.put('bodyweight', bw('w', 90, 1));
    b.sync(server);
    a.sync(server);
    b.sync(server);
    expect(a.ds.bodyweight.w?.weightKg).toBe(90); // deviceId 'B' > 'A'
    expect(b.ds.bodyweight.w?.weightKg).toBe(90);
    expect(server.conflicts.size).toBe(1);
  });

  it('idempotent re-push after a lost response', () => {
    const server = new MemServer();
    const a = new Device('A');
    a.put('bodyweight', bw('w', 80, 1));
    server.sync(buildPushPayload(a.ds, a.st)); // response lost
    a.sync(server);
    expect(server.lastSeq).toBe(1);
    expect(server.conflicts.size).toBe(0);
    expect(hasPendingChanges(a.st)).toBe(false);
    expect(a.st.baseSeqs['bodyweight:w']).toBe(1);
  });

  it('re-pushing a losing version does not duplicate the conflict', () => {
    const server = new MemServer();
    const a = new Device('A');
    const b = new Device('B');
    b.put('bodyweight', bw('w', 90, 5));
    b.sync(server);
    a.put('bodyweight', bw('w', 80, 1));
    const p = buildPushPayload(a.ds, a.st);
    server.sync(p);
    server.sync(p);
    expect(server.conflicts.size).toBe(1);
  });

  it('ignores out-of-order (stale) pull responses and never moves the cursor back', () => {
    const server = new MemServer();
    const a = new Device('A');
    const b = new Device('B');
    a.put('bodyweight', bw('w', 80, 1));
    a.sync(server);
    const old = server.sync({ deviceId: 'B', since: 0, changes: [] });
    a.put('bodyweight', bw('w', 81, 2));
    a.sync(server);
    const fresh = server.sync({ deviceId: 'B', since: 0, changes: [] });
    ({ dataset: b.ds, state: b.st } = applySyncResponse(b.ds, b.st, [], fresh));
    ({ dataset: b.ds, state: b.st } = applySyncResponse(b.ds, b.st, [], old));
    expect(b.ds.bodyweight.w?.weightKg).toBe(81);
    expect(b.st.cursor).toBe(2);
  });

  it('a local edit made while a push is in flight is not overwritten and stays dirty', () => {
    const server = new MemServer();
    const a = new Device('A');
    const b = new Device('B');
    a.put('bodyweight', bw('w', 80, 1));
    const p = buildPushPayload(a.ds, a.st);
    const res = server.sync(p);
    a.put('bodyweight', bw('w', 81, 2)); // edited during the request
    ({ dataset: a.ds, state: a.st } = applySyncResponse(a.ds, a.st, p.changes, res));
    expect(a.ds.bodyweight.w?.weightKg).toBe(81);
    expect(hasPendingChanges(a.st)).toBe(true);
    a.sync(server);
    b.sync(server);
    expect(b.ds.bodyweight.w?.weightKg).toBe(81);
    expect(server.conflicts.size).toBe(0); // based on own applied version: fast-forward
  });

  it('pages large pulls and pushes', () => {
    const server = new MemServer();
    const a = new Device('A');
    for (let i = 0; i < 25; i++) a.put('bodyweight', bw(`w${i}`, 70 + i, 1));
    const payload: SyncPushPayload = buildPushPayload(a.ds, a.st, 10);
    expect(payload.changes).toHaveLength(10);
    a.sync(server);
    const b = new Device('B');
    b.sync(server, 7);
    expect(Object.keys(b.ds.bodyweight)).toHaveLength(25);
    expect(b.st.cursor).toBe(25);
  });

  it('markAllDirty uploads existing offline data on first sign-in', () => {
    const server = new MemServer();
    const a = new Device('A');
    a.ds.bodyweight.w = bw('w', 80, 1);
    a.st = markAllDirty(a.ds, a.st);
    a.sync(server);
    expect(server.records.get('bodyweight:w')?.seq).toBe(1);
  });

  it('does not mutate inputs', () => {
    const ds = emptyDataset();
    const st = initialClientSyncState('A');
    const r = recordLocalChange(ds, st, 'bodyweight', bw('w', 80, 1));
    expect(ds.bodyweight).toEqual({});
    expect(st.dirty).toEqual({});
    const snapshot = JSON.stringify(r);
    applySyncResponse(r.dataset, r.state, [], {
      results: [],
      changes: [{ ...change(bw('w', 81, 2)), seq: 1 }],
      cursor: 1,
    });
    expect(JSON.stringify(r)).toBe(snapshot);
  });
});
