/**
 * Sync protocol: pure logic shared by the app (client) and the backend (server).
 * Requirements: NFR-12 (offline + automatic sync), NFR-14 (predictable conflicts, no silent
 * data loss), NFR-31 (data on every device), TR-3 (local DB + background sync).
 *
 * Protocol (one round trip, POST /sync):
 *   client -> server: SyncPushPayload  { deviceId, since: cursor, changes: SyncChange[] }
 *   server -> client: SyncResponse     { results (one per pushed change), changes (seq > since),
 *                                        cursor, hasMore }
 * The server assigns every stored record version a per-user, strictly increasing `seq`.
 * A client remembers the highest seq it has seen (`cursor`) and the seq each local record is
 * based on (`baseSeq`). Conflict rules: see `mergeIncoming` and the README "Sync" section.
 */
import type { BodyweightEntry, Exercise, UserSettings, WorkoutSession, WorkoutTemplate } from './models';

export const SYNC_COLLECTIONS = ['exercises', 'templates', 'sessions', 'bodyweight', 'settings'] as const;
export type SyncCollection = (typeof SYNC_COLLECTIONS)[number];

/** The single settings record of a user always has this id. */
export const SETTINGS_RECORD_ID = 'settings';

/** Limits enforced by `validateChange` / `validatePushPayload`. */
export const SYNC_LIMITS = {
  maxChangesPerPush: 500,
  /** Max size of one record's JSON (characters, approximates bytes). */
  maxRecordJsonLength: 256 * 1024,
  maxIdLength: 128,
  /** Default page size for `changesSince`. */
  defaultPullLimit: 1000,
  /** updatedAt more than this far in the future (vs server clock) is rejected. */
  maxFutureSkewMs: 24 * 60 * 60 * 1000,
} as const;

export interface SyncRecordTypes {
  exercises: Exercise;
  templates: WorkoutTemplate;
  sessions: WorkoutSession;
  bodyweight: BodyweightEntry;
  settings: UserSettings;
}
export type AnySyncRecord = SyncRecordTypes[SyncCollection];

/** Local dataset: every collection as a map by id. Tombstones (deleted: true) are kept. */
export type SyncDataset = { [C in SyncCollection]: Record<string, SyncRecordTypes[C]> };

/** One record version travelling between client and server. */
export interface SyncChange<T = AnySyncRecord> {
  collection: SyncCollection;
  id: string;
  updatedAt: string;
  deleted: boolean;
  /** The full record (also for tombstones). */
  data: T;
  deviceId?: string;
  /** Server seq of the version this edit was based on; undefined = never seen a server version. */
  baseSeq?: number;
}

/** A record version as stored by the server. */
export interface ServerRecord<T = AnySyncRecord> extends Omit<SyncChange<T>, 'baseSeq'> {
  seq: number;
}

/** A losing version that the server must keep (NFR-14: no silent data loss). */
export interface SyncConflict {
  /** Deterministic key; storing conflicts by this key makes re-pushes idempotent. */
  key: string;
  collection: SyncCollection;
  id: string;
  lost: Omit<SyncChange, 'baseSeq'>;
  winnerUpdatedAt: string;
  winnerDeviceId?: string;
  reason: 'concurrent-edit';
}

export interface SyncPushPayload {
  deviceId: string;
  since: number;
  changes: SyncChange[];
}

export type PushResultStatus = 'applied' | 'unchanged' | 'superseded' | 'rejected';

export interface PushResult {
  collection: string;
  id: string;
  status: PushResultStatus;
  /** Current server version after the merge (absent when rejected). */
  record?: ServerRecord;
  error?: SyncValidationIssue;
}

export interface SyncResponse {
  results: PushResult[];
  changes: ServerRecord[];
  cursor: number;
  hasMore: boolean;
}

// ---------------------------------------------------------------------------
// Helpers

export function emptyDataset(): SyncDataset {
  return { exercises: {}, templates: {}, sessions: {}, bodyweight: {}, settings: {} };
}

export function isSyncCollection(v: unknown): v is SyncCollection {
  return typeof v === 'string' && (SYNC_COLLECTIONS as readonly string[]).includes(v);
}

export function syncKey(collection: SyncCollection, id: string): string {
  return `${collection}:${id}`;
}

function parseKey(key: string): { collection: SyncCollection; id: string } {
  const i = key.indexOf(':');
  return { collection: key.slice(0, i) as SyncCollection, id: key.slice(i + 1) };
}

/** id of a record within its collection (settings has no own id). */
export function recordId(collection: SyncCollection, record: AnySyncRecord): string {
  return collection === 'settings' ? SETTINGS_RECORD_ID : (record as { id: string }).id;
}

/** JSON with sorted object keys, so equal content always serialises identically. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const parts = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`);
  return `{${parts.join(',')}}`;
}

type Version = Pick<SyncChange, 'updatedAt' | 'deleted' | 'data' | 'deviceId'>;

function sameContent(a: Version, b: Version): boolean {
  return a.updatedAt === b.updatedAt && a.deleted === b.deleted && canonicalJson(a.data) === canonicalJson(b.data);
}

/**
 * Total, deterministic order of two versions of the same record (> 0: a wins).
 * 1. later updatedAt; 2. on equal time a live record beats a tombstone;
 * 3. larger deviceId (missing = ''); 4. larger canonical JSON of data.
 */
export function compareVersions(a: Version, b: Version): number {
  const ta = Date.parse(a.updatedAt);
  const tb = Date.parse(b.updatedAt);
  if (ta !== tb) return ta > tb ? 1 : -1;
  if (a.deleted !== b.deleted) return a.deleted ? -1 : 1;
  const da = a.deviceId ?? '';
  const db = b.deviceId ?? '';
  if (da !== db) return da > db ? 1 : -1;
  const ja = canonicalJson(a.data);
  const jb = canonicalJson(b.data);
  return ja === jb ? 0 : ja > jb ? 1 : -1;
}

/** Sessions: in a concurrent conflict a finished workout beats an unfinished copy. */
function sessionRule(a: Version, b: Version): number {
  if (a.deleted || b.deleted) return 0;
  const fa = Boolean((a.data as WorkoutSession).endedAt);
  const fb = Boolean((b.data as WorkoutSession).endedAt);
  return fa === fb ? 0 : fa ? 1 : -1;
}

// ---------------------------------------------------------------------------
// Validation (returns issues, never throws)

export type SyncIssueCode =
  | 'INVALID_PAYLOAD'
  | 'TOO_MANY_CHANGES'
  | 'UNKNOWN_COLLECTION'
  | 'INVALID_ID'
  | 'INVALID_TIMESTAMP'
  | 'TIMESTAMP_IN_FUTURE'
  | 'INVALID_DATA'
  | 'TOO_LARGE'
  | 'BUILT_IN_READONLY';

export interface SyncValidationIssue {
  code: SyncIssueCode;
  message: string;
  index?: number;
  collection?: string;
  id?: string;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: SyncValidationIssue };

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIso(v: unknown): v is string {
  return typeof v === 'string' && ISO_RE.test(v) && !Number.isNaN(Date.parse(v));
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function dataShapeError(collection: SyncCollection, d: Record<string, unknown>): string | undefined {
  switch (collection) {
    case 'exercises':
      if (typeof d.name !== 'string' || !d.name.trim()) return 'exercise.name required';
      if (typeof d.muscleGroup !== 'string') return 'exercise.muscleGroup required';
      return undefined;
    case 'templates':
      if (typeof d.name !== 'string') return 'template.name required';
      if (!Array.isArray(d.exercises)) return 'template.exercises must be an array';
      return undefined;
    case 'sessions':
      if (!isValidIso(d.startedAt)) return 'session.startedAt must be ISO';
      if (d.endedAt !== undefined && !isValidIso(d.endedAt)) return 'session.endedAt must be ISO';
      if (!Array.isArray(d.exercises)) return 'session.exercises must be an array';
      return undefined;
    case 'bodyweight':
      if (typeof d.date !== 'string' || !DATE_RE.test(d.date)) return 'bodyweight.date must be YYYY-MM-DD';
      if (typeof d.weightKg !== 'number' || !Number.isFinite(d.weightKg) || d.weightKg <= 0)
        return 'bodyweight.weightKg must be a positive number';
      return undefined;
    case 'settings':
      if (d.units !== 'kg' && d.units !== 'lb') return 'settings.units must be kg or lb';
      return undefined;
  }
}

export interface ValidateOptions {
  /** Server clock (ms or ISO); when given, timestamps too far in the future are rejected. */
  now?: number | string;
}

/** Validates one incoming change (shape, ids, timestamps, size). */
export function validateChange(input: unknown, opts: ValidateOptions = {}): ValidationResult<SyncChange> {
  const fail = (code: SyncIssueCode, message: string): ValidationResult<SyncChange> => {
    const c = isPlainObject(input) ? input : {};
    return {
      ok: false,
      error: {
        code,
        message,
        ...(typeof c.collection === 'string' ? { collection: c.collection } : {}),
        ...(typeof c.id === 'string' ? { id: c.id } : {}),
      },
    };
  };
  if (!isPlainObject(input)) return fail('INVALID_PAYLOAD', 'change must be an object');
  const { collection, id, updatedAt, deleted, data, deviceId, baseSeq } = input;
  if (!isSyncCollection(collection)) return fail('UNKNOWN_COLLECTION', `unknown collection ${String(collection)}`);
  if (typeof id !== 'string' || !id || id.length > SYNC_LIMITS.maxIdLength) return fail('INVALID_ID', 'invalid id');
  if (collection === 'settings' && id !== SETTINGS_RECORD_ID) return fail('INVALID_ID', 'settings id must be "settings"');
  if (!isValidIso(updatedAt)) return fail('INVALID_TIMESTAMP', 'updatedAt must be an ISO 8601 timestamp');
  if (opts.now !== undefined) {
    const now = typeof opts.now === 'number' ? opts.now : Date.parse(opts.now);
    if (Date.parse(updatedAt) - now > SYNC_LIMITS.maxFutureSkewMs)
      return fail('TIMESTAMP_IN_FUTURE', 'updatedAt is too far in the future');
  }
  if (deleted !== undefined && typeof deleted !== 'boolean') return fail('INVALID_PAYLOAD', 'deleted must be boolean');
  if (deviceId !== undefined && (typeof deviceId !== 'string' || deviceId.length > SYNC_LIMITS.maxIdLength))
    return fail('INVALID_PAYLOAD', 'invalid deviceId');
  if (baseSeq !== undefined && !isNonNegInt(baseSeq)) return fail('INVALID_PAYLOAD', 'baseSeq must be an integer >= 0');
  if (!isPlainObject(data)) return fail('INVALID_DATA', 'data must be an object');
  if (JSON.stringify(data).length > SYNC_LIMITS.maxRecordJsonLength) return fail('TOO_LARGE', 'record too large');
  if (collection !== 'settings' && data.id !== id) return fail('INVALID_DATA', 'data.id must equal id');
  if (data.updatedAt !== updatedAt) return fail('INVALID_DATA', 'data.updatedAt must equal updatedAt');
  const isDeleted = deleted === true;
  if (Boolean(data.deleted) !== isDeleted) return fail('INVALID_DATA', 'data.deleted must match deleted');
  if (collection === 'exercises' && data.builtIn === true)
    return fail('BUILT_IN_READONLY', 'built-in exercises are not synced');
  if (!isDeleted) {
    const err = dataShapeError(collection, data);
    if (err) return fail('INVALID_DATA', err);
  }
  const value: SyncChange = {
    collection,
    id,
    updatedAt,
    deleted: isDeleted,
    data: data as unknown as AnySyncRecord,
    ...(deviceId !== undefined ? { deviceId } : {}),
    ...(baseSeq !== undefined ? { baseSeq } : {}),
  };
  return { ok: true, value };
}

/** Validates a push payload. Invalid changes are reported individually; valid ones are kept. */
export function validatePushPayload(
  input: unknown,
  opts: ValidateOptions = {},
):
  | { ok: true; payload: SyncPushPayload; invalid: SyncValidationIssue[] }
  | { ok: false; error: SyncValidationIssue } {
  if (!isPlainObject(input)) return { ok: false, error: { code: 'INVALID_PAYLOAD', message: 'payload must be an object' } };
  const { deviceId, since, changes } = input;
  if (typeof deviceId !== 'string' || !deviceId || deviceId.length > SYNC_LIMITS.maxIdLength)
    return { ok: false, error: { code: 'INVALID_PAYLOAD', message: 'deviceId required' } };
  if (!isNonNegInt(since)) return { ok: false, error: { code: 'INVALID_PAYLOAD', message: 'since must be an integer >= 0' } };
  if (!Array.isArray(changes)) return { ok: false, error: { code: 'INVALID_PAYLOAD', message: 'changes must be an array' } };
  if (changes.length > SYNC_LIMITS.maxChangesPerPush)
    return { ok: false, error: { code: 'TOO_MANY_CHANGES', message: `at most ${SYNC_LIMITS.maxChangesPerPush} changes per push` } };
  const valid: SyncChange[] = [];
  const invalid: SyncValidationIssue[] = [];
  changes.forEach((c, index) => {
    const r = validateChange(c, opts);
    if (r.ok) valid.push({ ...r.value, deviceId: r.value.deviceId ?? deviceId });
    else invalid.push({ ...r.error, index });
  });
  return { ok: true, payload: { deviceId, since, changes: valid }, invalid };
}

// ---------------------------------------------------------------------------
// Server side

export interface MergeResult {
  /** insert: new record; replace: incoming overwrites; keep: existing stays; unchanged: idempotent re-push. */
  action: 'insert' | 'replace' | 'keep' | 'unchanged';
  /** The version that should be stored (seq is assigned by the caller for insert/replace). */
  winner: Omit<SyncChange, 'baseSeq'>;
  /** The losing version, when it must be preserved (NFR-14). */
  conflict?: SyncConflict;
}

function stripBase(c: SyncChange | ServerRecord): Omit<SyncChange, 'baseSeq'> {
  const out: Omit<SyncChange, 'baseSeq'> = {
    collection: c.collection,
    id: c.id,
    updatedAt: c.updatedAt,
    deleted: c.deleted,
    data: c.data,
  };
  if (c.deviceId !== undefined) out.deviceId = c.deviceId;
  return out;
}

export function conflictKey(v: Omit<SyncChange, 'baseSeq'>): string {
  return `${v.collection}:${v.id}:${v.updatedAt}:${v.deviceId ?? ''}:${v.deleted ? 'd' : 'l'}`;
}

/**
 * Merge an incoming change with the server's current version.
 * - No server version: insert.
 * - Identical content: unchanged (idempotent re-push).
 * - incoming.baseSeq === server.seq: the client edited the current server version
 *   (fast-forward) -> incoming wins regardless of clocks, no conflict.
 * - Otherwise the edits are concurrent: last-writer-wins via `compareVersions`
 *   (sessions: a finished workout first beats an unfinished one). If the loser is a live
 *   record whose content differs, it is returned as `conflict` so the server stores it.
 *   A losing tombstone is not a conflict (nothing is lost; "delete wins only if newer").
 */
export function mergeIncoming(existing: ServerRecord | undefined, incoming: SyncChange): MergeResult {
  const inc = stripBase(incoming);
  if (!existing) return { action: 'insert', winner: inc };
  const cur = stripBase(existing);
  if (sameContent(cur, inc)) return { action: 'unchanged', winner: cur };
  if (incoming.baseSeq !== undefined && incoming.baseSeq === existing.seq) return { action: 'replace', winner: inc };
  let cmp = incoming.collection === 'sessions' ? sessionRule(inc, cur) : 0;
  if (cmp === 0) cmp = compareVersions(inc, cur);
  const incomingWins = cmp > 0;
  const winner = incomingWins ? inc : cur;
  const loser = incomingWins ? cur : inc;
  const result: MergeResult = { action: incomingWins ? 'replace' : 'keep', winner };
  if (!loser.deleted && canonicalJson(loser.data) !== canonicalJson(winner.data)) {
    result.conflict = {
      key: conflictKey(loser),
      collection: loser.collection,
      id: loser.id,
      lost: loser,
      winnerUpdatedAt: winner.updatedAt,
      ...(winner.deviceId !== undefined ? { winnerDeviceId: winner.deviceId } : {}),
      reason: 'concurrent-edit',
    };
  }
  return result;
}

export interface ProcessPushOutput {
  /** Records to upsert (by collection+id), each with a fresh seq. */
  writes: ServerRecord[];
  /** Losing versions to store (upsert by `key`). */
  conflicts: SyncConflict[];
  /** One result per change in the payload (plus rejected ones). */
  results: PushResult[];
  /** Highest seq used (= input lastSeq when nothing was written). */
  lastSeq: number;
}

/**
 * Applies a validated push to the server state. `lookup` returns the current server version.
 * `lastSeq` is the user's current highest seq; new versions get lastSeq+1, +2, ...
 * Multiple changes to the same record in one payload are merged in order.
 */
export function processPush(
  lookup: (collection: SyncCollection, id: string) => ServerRecord | undefined,
  changes: readonly SyncChange[],
  lastSeq: number,
  rejected: readonly SyncValidationIssue[] = [],
): ProcessPushOutput {
  let seq = lastSeq;
  const pending = new Map<string, ServerRecord>();
  const conflicts = new Map<string, SyncConflict>();
  const results: PushResult[] = rejected.map((error) => ({
    collection: error.collection ?? '',
    id: error.id ?? '',
    status: 'rejected' as const,
    error,
  }));
  for (const change of changes) {
    const key = syncKey(change.collection, change.id);
    const existing = pending.get(key) ?? lookup(change.collection, change.id);
    const m = mergeIncoming(existing, change);
    if (m.conflict) conflicts.set(m.conflict.key, m.conflict);
    if (m.action === 'insert' || m.action === 'replace') {
      seq += 1;
      const rec: ServerRecord = { ...m.winner, seq };
      pending.set(key, rec);
      results.push({ collection: change.collection, id: change.id, status: 'applied', record: rec });
    } else {
      // existing is defined for keep/unchanged
      const rec = existing as ServerRecord;
      results.push({
        collection: change.collection,
        id: change.id,
        status: m.action === 'unchanged' ? 'unchanged' : 'superseded',
        record: rec,
      });
    }
  }
  return { writes: [...pending.values()], conflicts: [...conflicts.values()], results, lastSeq: seq };
}

/** Records with seq > since, ordered by seq, at most `limit`. */
export function changesSince(
  records: Iterable<ServerRecord>,
  since: number,
  limit: number = SYNC_LIMITS.defaultPullLimit,
): { changes: ServerRecord[]; cursor: number; hasMore: boolean } {
  const all = [...records].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq);
  const changes = all.slice(0, limit);
  const last = changes[changes.length - 1];
  return { changes, cursor: last ? last.seq : since, hasMore: all.length > changes.length };
}

// ---------------------------------------------------------------------------
// Client side

export interface ClientSyncState {
  deviceId: string;
  /** Highest server seq applied locally. */
  cursor: number;
  /** Keys (`collection:id`) changed locally since the last successful push. */
  dirty: Record<string, true>;
  /** Server seq each local record is based on. */
  baseSeqs: Record<string, number>;
}

export function initialClientSyncState(deviceId: string): ClientSyncState {
  return { deviceId, cursor: 0, dirty: {}, baseSeqs: {} };
}

export function hasPendingChanges(state: ClientSyncState): boolean {
  return Object.keys(state.dirty).length > 0;
}

export function markDirty(state: ClientSyncState, collection: SyncCollection, id: string): ClientSyncState {
  return { ...state, dirty: { ...state.dirty, [syncKey(collection, id)]: true } };
}

/** Stores a locally created/changed/tombstoned record and marks it dirty. */
export function recordLocalChange<C extends SyncCollection>(
  dataset: SyncDataset,
  state: ClientSyncState,
  collection: C,
  record: SyncRecordTypes[C],
): { dataset: SyncDataset; state: ClientSyncState } {
  const id = recordId(collection, record);
  const next = { ...dataset, [collection]: { ...dataset[collection], [id]: record } } as SyncDataset;
  return { dataset: next, state: markDirty(state, collection, id) };
}

/** Marks every record dirty (e.g. first sign-in with existing offline data). */
export function markAllDirty(dataset: SyncDataset, state: ClientSyncState): ClientSyncState {
  const dirty: Record<string, true> = { ...state.dirty };
  for (const c of SYNC_COLLECTIONS) for (const id of Object.keys(dataset[c])) dirty[syncKey(c, id)] = true;
  return { ...state, dirty };
}

function toChange(collection: SyncCollection, id: string, rec: AnySyncRecord, state: ClientSyncState): SyncChange {
  const c: SyncChange = {
    collection,
    id,
    updatedAt: rec.updatedAt,
    deleted: rec.deleted === true,
    data: rec,
    deviceId: state.deviceId,
  };
  const base = state.baseSeqs[syncKey(collection, id)];
  if (base !== undefined) c.baseSeq = base;
  return c;
}

/** Builds the push payload from dirty records (at most `maxChanges`; push again while dirty remain). */
export function buildPushPayload(
  dataset: SyncDataset,
  state: ClientSyncState,
  maxChanges: number = SYNC_LIMITS.maxChangesPerPush,
): SyncPushPayload {
  const changes: SyncChange[] = [];
  for (const key of Object.keys(state.dirty).sort()) {
    if (changes.length >= maxChanges) break;
    const { collection, id } = parseKey(key);
    const rec = dataset[collection]?.[id];
    if (rec) changes.push(toChange(collection, id, rec, state));
  }
  return { deviceId: state.deviceId, since: state.cursor, changes };
}

/**
 * Applies the server response to the local dataset.
 * - Pushed records still equal to what was pushed: no longer dirty; take the server version.
 * - Records edited locally after the push (or never pushed): kept locally and stay dirty;
 *   the server arbitrates on the next push. If our pushed version was applied, the base seq
 *   advances (the new edit is based on it); otherwise it stays, so the server sees the conflict.
 * - Clean records: take the server version.
 * - Versions with seq <= the known base seq are ignored (stale / out-of-order responses).
 * The cursor only moves forward.
 */
export function applySyncResponse(
  dataset: SyncDataset,
  state: ClientSyncState,
  pushed: readonly SyncChange[],
  response: Pick<SyncResponse, 'results' | 'changes' | 'cursor'>,
): { dataset: SyncDataset; state: ClientSyncState } {
  const ds: SyncDataset = { ...dataset };
  const touched = new Set<SyncCollection>();
  const dirty = { ...state.dirty };
  const baseSeqs = { ...state.baseSeqs };
  const pushedByKey = new Map(pushed.map((c) => [syncKey(c.collection, c.id), c]));
  const appliedKeys = new Set(
    response.results.filter((r) => r.status === 'applied').map((r) => `${r.collection}:${r.id}`),
  );

  const apply = (rec: ServerRecord) => {
    const key = syncKey(rec.collection, rec.id);
    const known = baseSeqs[key];
    if (known !== undefined && rec.seq <= known) {
      // stale; but a matching pushed version is still confirmed
      const p = pushedByKey.get(key);
      const local = ds[rec.collection][rec.id];
      if (dirty[key] && p && local && sameContent(p, toChange(rec.collection, rec.id, local, state)) && rec.seq === known)
        delete dirty[key];
      return;
    }
    if (dirty[key]) {
      const p = pushedByKey.get(key);
      const local = ds[rec.collection][rec.id];
      const unchangedSincePush = p && local && sameContent(p, toChange(rec.collection, rec.id, local, state));
      if (!unchangedSincePush) {
        if (p && appliedKeys.has(key)) baseSeqs[key] = rec.seq;
        return;
      }
      delete dirty[key];
    }
    if (!touched.has(rec.collection)) {
      (ds as Record<SyncCollection, Record<string, AnySyncRecord>>)[rec.collection] = { ...ds[rec.collection] };
      touched.add(rec.collection);
    }
    (ds[rec.collection] as Record<string, AnySyncRecord>)[rec.id] = rec.data;
    baseSeqs[key] = rec.seq;
  };

  for (const r of response.results) if (r.record) apply(r.record);
  for (const rec of response.changes) apply(rec);
  return {
    dataset: ds,
    state: { ...state, dirty, baseSeqs, cursor: Math.max(state.cursor, response.cursor) },
  };
}

/** Live (non-deleted) records of a collection. */
export function liveRecords<C extends SyncCollection>(dataset: SyncDataset, collection: C): SyncRecordTypes[C][] {
  return Object.values(dataset[collection]).filter((r) => !r.deleted) as SyncRecordTypes[C][];
}
