import type {
  BodyweightEntry,
  Equipment,
  Exercise,
  MuscleGroup,
  Settings,
  WorkoutSession,
  WorkoutTemplate,
} from '../domain';
import { prefillSets } from '../domain';
import { db, SYNC_TABLES, type OutboxEntry, type SettingsRow, type SyncTable } from './db';
import { ensureSeeded } from './exerciseLibrary';

/** Error with a stable code the UI can translate. */
export class RepoError extends Error {
  constructor(public code: 'nameRequired' | 'nameDuplicate' | 'sessionActive' | 'notFound') {
    super(code);
  }
}

const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const alive = <T extends { deleted?: boolean }>(r: T | undefined): r is T => !!r && !r.deleted;

type Row = { id: string; updatedAt: string; deleted?: boolean };

/** Write a row with a fresh updatedAt and queue it for sync, in one transaction. */
async function write<T extends Row>(table: SyncTable, row: T): Promise<T> {
  const saved = { ...row, updatedAt: now() };
  await db.transaction('rw', db.table(table), db.outbox, async () => {
    await db.table(table).put(saved);
    await db.outbox.put({ table, id: saved.id });
  });
  return saved;
}

async function softDelete(table: SyncTable, id: string): Promise<void> {
  await db.transaction('rw', db.table(table), db.outbox, async () => {
    const row = await db.table(table).get(id);
    if (row) await write(table, { ...row, deleted: true });
  });
}

// ---------- exercises ----------

export async function listExercises(filter: { search?: string; muscleGroup?: MuscleGroup } = {}): Promise<Exercise[]> {
  const q = filter.search?.trim().toLowerCase() ?? '';
  const all = await db.exercises.toArray();
  return all
    .filter((x) => alive(x) && (!filter.muscleGroup || x.muscleGroup === filter.muscleGroup) && x.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getExercise(id: string): Promise<Exercise | undefined> {
  const x = await db.exercises.get(id);
  return alive(x) ? x : undefined;
}

export async function addCustomExercise(input: { name: string; muscleGroup: MuscleGroup; equipment: Equipment }): Promise<Exercise> {
  const name = input.name.trim();
  if (!name) throw new RepoError('nameRequired');
  const all = await listExercises();
  if (all.some((x) => x.name.toLowerCase() === name.toLowerCase())) throw new RepoError('nameDuplicate');
  return write('exercises', { id: uuid(), name, muscleGroup: input.muscleGroup, equipment: input.equipment, custom: true, updatedAt: '' });
}

// ---------- templates ----------

export async function listTemplates(): Promise<WorkoutTemplate[]> {
  return (await db.templates.toArray()).filter(alive).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getTemplate(id: string): Promise<WorkoutTemplate | undefined> {
  const x = await db.templates.get(id);
  return alive(x) ? x : undefined;
}

/** Create (no id) or update a template. */
export async function saveTemplate(t: Omit<WorkoutTemplate, 'id' | 'updatedAt'> & { id?: string }): Promise<WorkoutTemplate> {
  const name = t.name.trim();
  if (!name) throw new RepoError('nameRequired');
  return write('templates', { ...t, id: t.id ?? uuid(), name, updatedAt: '' });
}

export async function duplicateTemplate(id: string): Promise<WorkoutTemplate> {
  const t = await getTemplate(id);
  if (!t) throw new RepoError('notFound');
  return saveTemplate({ name: `${t.name} (copy)`, exercises: t.exercises.map((e) => ({ ...e })) });
}

/** Soft delete; sessions keep their templateId (TR-10). */
export const deleteTemplate = (id: string) => softDelete('templates', id);

// ---------- sessions ----------

export async function getActiveSession(): Promise<WorkoutSession | undefined> {
  return (await db.sessions.toArray()).find((s) => alive(s) && !s.endedAt);
}

/** Start a workout, optionally from a template with sets prefilled from history (FR-7, FR-19). */
export async function startSession(templateId?: string): Promise<WorkoutSession> {
  return db.transaction('rw', db.sessions, db.templates, db.outbox, async () => {
    if (await getActiveSession()) throw new RepoError('sessionActive');
    const template = templateId ? await getTemplate(templateId) : undefined;
    if (templateId && !template) throw new RepoError('notFound');
    const history = await db.sessions.toArray();
    const exercises = (template?.exercises ?? []).map((te) => ({
      id: uuid(),
      exerciseId: te.exerciseId,
      // No history: fall back to the template's targets.
      sets: prefillSets(te.exerciseId, history, uuid, te.plannedSets).map((s) =>
        s.reps === 0 && s.weightKg === 0 ? { ...s, reps: te.targetReps ?? 0, weightKg: te.targetWeightKg ?? 0 } : s,
      ),
    }));
    return write('sessions', { id: uuid(), templateId, startedAt: now(), exercises, updatedAt: '' });
  });
}

/** Persist the active session on every change (FR-13, NFR-13). */
export const saveActiveSession = (s: WorkoutSession) => write('sessions', s);

/** Finish: sets endedAt and drops exercises without sets. */
export async function finishSession(id: string): Promise<WorkoutSession> {
  return db.transaction('rw', db.sessions, db.outbox, async () => {
    const s = await getSession(id);
    if (!s) throw new RepoError('notFound');
    return write('sessions', { ...s, endedAt: now(), exercises: s.exercises.filter((e) => e.sets.length > 0) });
  });
}

export const discardSession = (id: string) => softDelete('sessions', id);

export async function listFinishedSessions(): Promise<WorkoutSession[]> {
  return (await db.sessions.toArray())
    .filter((s) => alive(s) && s.endedAt)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function getSession(id: string): Promise<WorkoutSession | undefined> {
  const x = await db.sessions.get(id);
  return alive(x) ? x : undefined;
}

/** Edit a history entry. */
export const updateSession = (s: WorkoutSession) => write('sessions', s);

export const deleteSession = (id: string) => softDelete('sessions', id);

/** FR-14: planned sets = number of sets logged per exercise. */
export async function saveSessionAsTemplate(sessionId: string, name: string): Promise<WorkoutTemplate> {
  const s = await getSession(sessionId);
  if (!s) throw new RepoError('notFound');
  return saveTemplate({
    name,
    exercises: s.exercises.filter((e) => e.sets.length).map((e) => ({ exerciseId: e.exerciseId, plannedSets: e.sets.length })),
  });
}

// ---------- bodyweight ----------

export async function listBodyweight(): Promise<BodyweightEntry[]> {
  return (await db.bodyweight.toArray()).filter(alive).sort((a, b) => a.date.localeCompare(b.date));
}

/** One entry per date: an existing entry for the date is replaced. */
export async function addBodyweight(date: string, weightKg: number): Promise<BodyweightEntry> {
  return db.transaction('rw', db.bodyweight, db.outbox, async () => {
    const existing = (await db.bodyweight.where('date').equals(date).toArray()).find(alive);
    return write('bodyweight', { id: existing?.id ?? uuid(), date, weightKg, updatedAt: '' });
  });
}

export const deleteBodyweight = (id: string) => softDelete('bodyweight', id);

// ---------- settings ----------

export const DEFAULT_SETTINGS: Settings = { unit: 'kg', restTimerSeconds: 90 };

export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get('settings');
  return { unit: row?.unit ?? DEFAULT_SETTINGS.unit, restTimerSeconds: row ? row.restTimerSeconds : DEFAULT_SETTINGS.restTimerSeconds };
}

export async function saveSettings(s: Settings): Promise<Settings> {
  await write<SettingsRow>('settings', { unit: s.unit, restTimerSeconds: s.restTimerSeconds, id: 'settings', updatedAt: '' });
  return getSettings();
}

// ---------- sync support ----------

export interface SyncRecord {
  table: SyncTable;
  id: string;
  updatedAt: string;
  deleted: boolean;
  data: unknown;
}

export async function pendingChanges(): Promise<SyncRecord[]> {
  const out: SyncRecord[] = [];
  for (const { table, id } of await db.outbox.toArray()) {
    const row = (await db.table(table).get(id)) as Row | undefined;
    if (row) out.push({ table, id, updatedAt: row.updatedAt, deleted: !!row.deleted, data: row });
  }
  return out;
}

/** Remove pushed changes from the outbox; with updatedAt given, only if the row was not changed since. */
export async function clearPending(keys: (OutboxEntry & { updatedAt?: string })[]): Promise<void> {
  await db.transaction('rw', [db.outbox, ...SYNC_TABLES.map((t) => db.table(t))], async () => {
    for (const k of keys) {
      const row = (await db.table(k.table).get(k.id)) as Row | undefined;
      if (k.updatedAt && row && row.updatedAt !== k.updatedAt) continue;
      await db.outbox.delete([k.table, k.id]);
    }
  });
}

/** Upsert remote records unless the local copy is newer. Never queues them for sync. */
export async function applyRemoteChanges(records: SyncRecord[]): Promise<void> {
  await db.transaction('rw', [db.outbox, ...SYNC_TABLES.map((t) => db.table(t))], async () => {
    for (const r of records) {
      if (!SYNC_TABLES.includes(r.table)) continue;
      const local = (await db.table(r.table).get(r.id)) as Row | undefined;
      if (local && local.updatedAt >= r.updatedAt) continue;
      await db.table(r.table).put({ ...(r.data as object), id: r.id, updatedAt: r.updatedAt, deleted: r.deleted });
      await db.outbox.delete([r.table, r.id]);
    }
  });
}

/** Queue every user-made row for upload (full resync, e.g. first sign-in). Seeded built-ins (updatedAt = epoch) are skipped. */
export async function queueAllForSync(): Promise<void> {
  const epoch = new Date(0).toISOString();
  await db.transaction('rw', [db.outbox, ...SYNC_TABLES.map((t) => db.table(t))], async () => {
    for (const table of SYNC_TABLES) {
      const rows = ((await db.table(table).toArray()) as Row[]).filter((r) => r.updatedAt !== epoch);
      await db.outbox.bulkPut(rows.map((r) => ({ table, id: r.id })));
    }
  });
}

export async function getMeta<T = unknown>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

/** Remove all local data (account deletion / reset) and reseed the built-in library. */
export async function wipeLocalData(): Promise<void> {
  await Promise.all(db.tables.map((t) => t.clear()));
  await ensureSeeded();
}
