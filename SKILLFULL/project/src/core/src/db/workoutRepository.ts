/**
 * Running workouts (FR-7 – FR-14, FR-16) and previous results (FR-18, FR-19).
 *
 * Every call writes straight to the database, so an active workout survives the app being
 * killed and is found again with getActive() (FR-13). At most one session is 'active'.
 * Set / exercise / note editing works for active and finished sessions alike, so the same
 * methods back history editing (FR-21).
 */
import { countedSets } from '../analytics/history';
import { now } from '../clock';
import type { EpochMs, SessionExercise, WorkoutSession, WorkoutSet } from '../types';
import type { ExerciseRepository } from './exerciseRepository';
import { moveItem, NotFoundError, q, Store, ValidationError } from './store';
import type { TemplateRepository, TemplateWithExercises } from './templateRepository';

export class ActiveWorkoutExistsError extends Error {
  constructor(readonly activeSessionId: string) {
    super('A workout is already in progress; finish or discard it first');
    this.name = 'ActiveWorkoutExistsError';
  }
}

export interface SessionExerciseWithSets extends SessionExercise {
  sets: WorkoutSet[];
}

export interface SessionDetail extends WorkoutSession {
  exercises: SessionExerciseWithSets[];
}

export interface PreviousSet {
  reps: number;
  weightKg: number;
  completed: boolean;
}

export interface LastPerformance {
  sessionId: string;
  sessionName: string;
  startedAt: EpochMs;
  sets: PreviousSet[];
}

export interface SetValues {
  reps?: number;
  weightKg?: number;
  completed?: boolean;
}

function validateSet(v: SetValues): void {
  if (v.reps !== undefined && (!Number.isInteger(v.reps) || v.reps < 0 || v.reps > 10000)) {
    throw new ValidationError('reps must be a non-negative integer');
  }
  if (v.weightKg !== undefined && (!Number.isFinite(v.weightKg) || v.weightKg < 0 || v.weightKg > 10000)) {
    throw new ValidationError('weightKg must be a non-negative number');
  }
}

export class WorkoutRepository {
  constructor(
    private readonly store: Store,
    private readonly exercises: ExerciseRepository,
    private readonly templates: TemplateRepository,
  ) {}

  // ---------------------------------------------------------------- sessions

  /** FR-13: the unfinished workout to resume, if any (most recently started). */
  getActive(): SessionDetail | undefined {
    const s = this.store.select('sessions', `${q('status')} = 'active'`, [], `${q('startedAt')} DESC`)[0];
    return s ? this.getDetail(s.id) : undefined;
  }

  /** FR-7: start an empty workout. startedAt is recorded automatically (FR-11). */
  startEmpty(name = ''): SessionDetail {
    return this.store.tx(() => {
      this.assertNoActive();
      const s = this.store.insert('sessions', {
        templateId: null,
        name: name.trim(),
        startedAt: now(),
        endedAt: null,
        note: '',
        status: 'active',
      });
      return this.getDetail(s.id)!;
    });
  }

  /**
   * FR-7: start from a template. Each template exercise gets `plannedSets` sets, pre-filled
   * (FR-19) per set index from the last performance, then the template targets, then the last
   * previous set, else 0.
   */
  startFromTemplate(templateId: string): SessionDetail {
    const tpl: TemplateWithExercises | undefined = this.templates.get(templateId);
    if (!tpl) throw new NotFoundError('template', templateId);
    return this.store.tx(() => {
      this.assertNoActive();
      const s = this.store.insert('sessions', {
        templateId,
        name: tpl.name,
        startedAt: now(),
        endedAt: null,
        note: '',
        status: 'active',
      });
      tpl.exercises.forEach((te, i) => {
        const se = this.store.insert('session_exercises', { sessionId: s.id, exerciseId: te.exerciseId, order: i, note: '' });
        const prev = this.getLastPerformance(te.exerciseId, { excludeSessionId: s.id })?.sets ?? [];
        const count = Math.max(1, te.plannedSets);
        for (let k = 0; k < count; k++) {
          const p = prev[k];
          const fallback = prev[prev.length - 1];
          this.store.insert('sets', {
            sessionExerciseId: se.id,
            order: k,
            reps: p?.reps ?? te.targetReps ?? fallback?.reps ?? 0,
            weightKg: p?.weightKg ?? te.targetWeightKg ?? fallback?.weightKg ?? 0,
            completed: false,
          });
        }
      });
      return this.getDetail(s.id)!;
    });
  }

  /** FR-12 / FR-11: finish the workout; endedAt is recorded automatically and it moves to history. */
  finish(sessionId: string): SessionDetail {
    const s = this.store.require('sessions', sessionId);
    if (s.status !== 'active') throw new ValidationError('Workout is already finished');
    const endedAt = Math.max(now(), s.startedAt);
    this.store.patch('sessions', sessionId, { status: 'finished', endedAt });
    return this.getDetail(sessionId)!;
  }

  /** FR-12: discard (or delete, FR-21) a session with all its exercises and sets (soft delete). */
  discard(sessionId: string): boolean {
    return this.store.tx(() => {
      const ok = this.store.softDelete('sessions', sessionId);
      if (!ok) return false;
      const seIds = this.store
        .select('session_exercises', `${q('sessionId')} = ?`, [sessionId])
        .map((x) => x.id);
      for (const id of seIds) this.store.softDeleteWhere('sets', `${q('sessionExerciseId')} = ?`, [id]);
      this.store.softDeleteWhere('session_exercises', `${q('sessionId')} = ?`, [sessionId]);
      return true;
    });
  }

  /** FR-16 / FR-21: edit name, note, and (for history edits) start/end times. */
  updateSession(
    sessionId: string,
    patch: { name?: string; note?: string; startedAt?: EpochMs; endedAt?: EpochMs | null },
  ): WorkoutSession {
    const s = this.store.require('sessions', sessionId);
    const startedAt = patch.startedAt ?? s.startedAt;
    const endedAt = patch.endedAt === undefined ? s.endedAt : patch.endedAt;
    if (endedAt !== null && endedAt < startedAt) throw new ValidationError('End time must not be before start time');
    if (s.status === 'finished' && endedAt === null) throw new ValidationError('A finished workout needs an end time');
    return this.store.patch('sessions', sessionId, {
      name: patch.name?.trim(),
      note: patch.note,
      startedAt: patch.startedAt,
      ...(patch.endedAt !== undefined ? { endedAt: patch.endedAt } : {}),
    });
  }

  getSession(sessionId: string): WorkoutSession | undefined {
    return this.store.get('sessions', sessionId);
  }

  getDetail(sessionId: string): SessionDetail | undefined {
    const s = this.store.get('sessions', sessionId);
    if (!s) return undefined;
    return {
      ...s,
      exercises: this.listSessionExercises(sessionId).map((se) => ({ ...se, sets: this.listSets(se.id) })),
    };
  }

  /** FR-14: save a (typically empty-started) workout's exercises as a new template. */
  saveAsTemplate(sessionId: string, name: string): TemplateWithExercises {
    const detail = this.getDetail(sessionId);
    if (!detail) throw new NotFoundError('session', sessionId);
    return this.store.tx(() => {
      const tpl = this.templates.create(name);
      for (const se of detail.exercises) {
        if (!this.exercises.exists(se.exerciseId)) continue;
        this.templates.addExercise(tpl.id, se.exerciseId, { plannedSets: Math.min(50, Math.max(1, se.sets.length)) });
      }
      return this.templates.get(tpl.id)!;
    });
  }

  // ------------------------------------------------------- session exercises

  listSessionExercises(sessionId: string): SessionExercise[] {
    return this.store.select('session_exercises', `${q('sessionId')} = ?`, [sessionId], `${q('order')} ASC, ${q('createdAt')} ASC`);
  }

  /**
   * FR-8: add an exercise. Sets are pre-filled from the last performance (FR-18/19), one set
   * per previous set; with no history a single empty set is created.
   */
  addExercise(sessionId: string, exerciseId: string): SessionExerciseWithSets {
    this.store.require('sessions', sessionId);
    if (!this.exercises.exists(exerciseId)) throw new NotFoundError('exercise', exerciseId);
    return this.store.tx(() => {
      const order = this.listSessionExercises(sessionId).length;
      const se = this.store.insert('session_exercises', { sessionId, exerciseId, order, note: '' });
      const prev = this.getLastPerformance(exerciseId, { excludeSessionId: sessionId })?.sets ?? [];
      const seeds = prev.length > 0 ? prev : [{ reps: 0, weightKg: 0 }];
      seeds.forEach((p, k) =>
        this.store.insert('sets', { sessionExerciseId: se.id, order: k, reps: p.reps, weightKg: p.weightKg, completed: false }),
      );
      return { ...se, sets: this.listSets(se.id) };
    });
  }

  /** FR-8: remove an exercise (and its sets) from a session. */
  removeExercise(sessionExerciseId: string): void {
    const se = this.store.require('session_exercises', sessionExerciseId);
    this.store.tx(() => {
      this.store.softDeleteWhere('sets', `${q('sessionExerciseId')} = ?`, [se.id]);
      this.store.softDelete('session_exercises', se.id);
      this.store.renumber('session_exercises', this.listSessionExercises(se.sessionId).map((x) => x.id));
    });
  }

  /** FR-8: move an exercise to position `toIndex` (0-based, clamped). */
  moveExercise(sessionExerciseId: string, toIndex: number): SessionExercise[] {
    const se = this.store.require('session_exercises', sessionExerciseId);
    return this.store.tx(() => {
      const list = this.listSessionExercises(se.sessionId);
      const from = list.findIndex((x) => x.id === se.id);
      this.store.renumber('session_exercises', moveItem(list, from, toIndex).map((x) => x.id));
      return this.listSessionExercises(se.sessionId);
    });
  }

  /** FR-16: note on a single exercise within a workout. */
  setExerciseNote(sessionExerciseId: string, note: string): SessionExercise {
    return this.store.patch('session_exercises', sessionExerciseId, { note });
  }

  // -------------------------------------------------------------------- sets

  listSets(sessionExerciseId: string): WorkoutSet[] {
    return this.store.select('sets', `${q('sessionExerciseId')} = ?`, [sessionExerciseId], `${q('order')} ASC, ${q('createdAt')} ASC`);
  }

  /**
   * FR-9: log a new set. Values not given are copied from the exercise's current last set
   * (so "add set" repeats the previous one), else 0.
   */
  addSet(sessionExerciseId: string, values: SetValues = {}): WorkoutSet {
    this.store.require('session_exercises', sessionExerciseId);
    validateSet(values);
    return this.store.tx(() => {
      const sets = this.listSets(sessionExerciseId);
      const last = sets[sets.length - 1];
      return this.store.insert('sets', {
        sessionExerciseId,
        order: sets.length,
        reps: values.reps ?? last?.reps ?? 0,
        weightKg: values.weightKg ?? last?.weightKg ?? 0,
        completed: values.completed ?? false,
      });
    });
  }

  /** FR-9 / FR-10: edit reps, weight or completed flag. */
  updateSet(setId: string, values: SetValues): WorkoutSet {
    validateSet(values);
    return this.store.patch('sets', setId, values);
  }

  /** FR-10: toggle the completed flag. */
  toggleSetCompleted(setId: string): WorkoutSet {
    const s = this.store.require('sets', setId);
    return this.store.patch('sets', setId, { completed: !s.completed });
  }

  /** FR-9: delete a set and close the gap in ordering. */
  deleteSet(setId: string): void {
    const s = this.store.require('sets', setId);
    this.store.tx(() => {
      this.store.softDelete('sets', setId);
      this.store.renumber('sets', this.listSets(s.sessionExerciseId).map((x) => x.id));
    });
  }

  // -------------------------------------------------------- previous results

  /**
   * FR-18/FR-19: the last real performance of an exercise. Uses the most recent finished session in
   * which the exercise has at least one live set with reps > 0, and returns that session's counted
   * sets (same rule as statistics, analytics `countedSets`): the completed sets with reps > 0, or, if
   * none was ticked off, all live sets with reps > 0. Sessions without such sets for the exercise
   * (e.g. all sets deleted or left at 0 reps) are skipped, so older real data is used instead (T-016).
   * If the exercise appears more than once in a session, the sets are concatenated in workout order.
   */
  getLastPerformance(exerciseId: string, opts: { excludeSessionId?: string } = {}): LastPerformance | undefined {
    const candidates = this.store.driver.all<{ id: string; name: string; startedAt: number }>(
      `SELECT DISTINCT s."id", s."name", s."startedAt", s."createdAt" FROM "sessions" s
       JOIN "session_exercises" se ON se."sessionId" = s."id"
       JOIN "sets" st ON st."sessionExerciseId" = se."id"
       WHERE se."exerciseId" = ? AND se."deletedAt" IS NULL AND s."deletedAt" IS NULL AND st."deletedAt" IS NULL
         AND st."reps" > 0 AND s."status" = 'finished' AND s."id" <> ?
       ORDER BY s."startedAt" DESC, s."createdAt" DESC`,
      [exerciseId, opts.excludeSessionId ?? ''],
    );
    for (const row of candidates) {
      const sets = this.store.driver
        .all<{ reps: number; weightKg: number; completed: number }>(
          `SELECT st."reps", st."weightKg", st."completed" FROM "sets" st
           JOIN "session_exercises" se ON se."id" = st."sessionExerciseId"
           WHERE se."sessionId" = ? AND se."exerciseId" = ? AND se."deletedAt" IS NULL AND st."deletedAt" IS NULL
           ORDER BY se."order" ASC, st."order" ASC, st."createdAt" ASC`,
          [row.id, exerciseId],
        )
        .map((x) => ({ reps: Number(x.reps), weightKg: Number(x.weightKg), completed: Boolean(x.completed) }));
      const counted = countedSets(sets);
      if (counted.length === 0) continue;
      return { sessionId: row.id, sessionName: row.name, startedAt: Number(row.startedAt), sets: counted };
    }
    return undefined;
  }

  private assertNoActive(): void {
    const active = this.store.select('sessions', `${q('status')} = 'active'`)[0];
    if (active) throw new ActiveWorkoutExistsError(active.id);
  }
}
