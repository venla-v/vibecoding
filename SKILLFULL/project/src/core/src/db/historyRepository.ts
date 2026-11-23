/** Workout history (FR-17, FR-21, FR-22). Editing uses WorkoutRepository's methods. */
import type { EpochMs } from '../types';
import { q, Store } from './store';
import type { PreviousSet, SessionDetail, WorkoutRepository } from './workoutRepository';

export interface SessionSummary {
  id: string;
  templateId: string | null;
  name: string;
  note: string;
  startedAt: EpochMs;
  endedAt: EpochMs | null;
  /** endedAt - startedAt (FR-11), 0 if unknown. */
  durationMs: number;
  exerciseCount: number;
  setCount: number;
  completedSetCount: number;
}

export interface ExerciseHistoryEntry {
  sessionId: string;
  sessionName: string;
  startedAt: EpochMs;
  endedAt: EpochMs | null;
  sessionExerciseId: string;
  note: string;
  sets: PreviousSet[];
}

export class HistoryRepository {
  constructor(
    private readonly store: Store,
    private readonly workouts: WorkoutRepository,
  ) {}

  /** Finished sessions, newest first, with counts and duration (FR-17, FR-21). */
  listSessions(opts: { limit?: number; offset?: number; from?: EpochMs; to?: EpochMs } = {}): SessionSummary[] {
    const rows = this.store.driver.all<Record<string, unknown>>(
      `SELECT s."id", s."templateId", s."name", s."note", s."startedAt", s."endedAt",
         (SELECT COUNT(*) FROM "session_exercises" se WHERE se."sessionId" = s."id" AND se."deletedAt" IS NULL) AS "exerciseCount",
         (SELECT COUNT(*) FROM "sets" st JOIN "session_exercises" se ON se."id" = st."sessionExerciseId"
            WHERE se."sessionId" = s."id" AND se."deletedAt" IS NULL AND st."deletedAt" IS NULL) AS "setCount",
         (SELECT COUNT(*) FROM "sets" st JOIN "session_exercises" se ON se."id" = st."sessionExerciseId"
            WHERE se."sessionId" = s."id" AND se."deletedAt" IS NULL AND st."deletedAt" IS NULL AND st."completed" = 1) AS "completedSetCount"
       FROM "sessions" s
       WHERE s."deletedAt" IS NULL AND s."status" = 'finished' AND s."startedAt" >= ? AND s."startedAt" <= ?
       ORDER BY s."startedAt" DESC, s."createdAt" DESC
       LIMIT ? OFFSET ?`,
      [opts.from ?? 0, opts.to ?? Number.MAX_SAFE_INTEGER, opts.limit ?? -1, opts.offset ?? 0],
    );
    return rows.map((r) => {
      const startedAt = Number(r.startedAt);
      const endedAt = r.endedAt == null ? null : Number(r.endedAt);
      return {
        id: String(r.id),
        templateId: (r.templateId as string | null) ?? null,
        name: String(r.name),
        note: String(r.note),
        startedAt,
        endedAt,
        durationMs: endedAt === null ? 0 : Math.max(0, endedAt - startedAt),
        exerciseCount: Number(r.exerciseCount),
        setCount: Number(r.setCount),
        completedSetCount: Number(r.completedSetCount),
      };
    });
  }

  /** Full detail of one session (FR-21). */
  getSession(sessionId: string): SessionDetail | undefined {
    return this.workouts.getDetail(sessionId);
  }

  /** All finished sessions with exercises and sets, oldest first (input for statistics / export). */
  listFinishedDetails(): SessionDetail[] {
    return this.store
      .select('sessions', `${q('status')} = 'finished'`, [], `${q('startedAt')} ASC, ${q('createdAt')} ASC`)
      .map((s) => this.workouts.getDetail(s.id)!);
  }

  /** FR-21: delete a past workout (soft delete with its exercises and sets). */
  deleteSession(sessionId: string): boolean {
    return this.workouts.discard(sessionId);
  }

  /** FR-22: every finished performance of one exercise, newest first by default. */
  getExerciseHistory(exerciseId: string, opts: { order?: 'asc' | 'desc' } = {}): ExerciseHistoryEntry[] {
    const dir = opts.order === 'asc' ? 'ASC' : 'DESC';
    const rows = this.store.driver.all<Record<string, unknown>>(
      `SELECT s."id" AS "sessionId", s."name" AS "sessionName", s."startedAt", s."endedAt",
              se."id" AS "sessionExerciseId", se."note"
       FROM "session_exercises" se JOIN "sessions" s ON s."id" = se."sessionId"
       WHERE se."exerciseId" = ? AND se."deletedAt" IS NULL AND s."deletedAt" IS NULL AND s."status" = 'finished'
       ORDER BY s."startedAt" ${dir}, se."order" ASC`,
      [exerciseId],
    );
    return rows.map((r) => ({
      sessionId: String(r.sessionId),
      sessionName: String(r.sessionName),
      startedAt: Number(r.startedAt),
      endedAt: r.endedAt == null ? null : Number(r.endedAt),
      sessionExerciseId: String(r.sessionExerciseId),
      note: String(r.note),
      sets: this.workouts
        .listSets(String(r.sessionExerciseId))
        .map((s) => ({ reps: s.reps, weightKg: s.weightKg, completed: s.completed })),
    }));
  }
}
