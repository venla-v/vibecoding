import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../src/db';
import { BENCH, makeDb, SQUAT, T0 } from './helpers';

const HOUR = 3600_000;
const DAY = 24 * HOUR;

function seed() {
  const ctx = makeDb();
  const { db, clock } = ctx;
  const ids: string[] = [];
  for (let i = 0; i < 3; i++) {
    const s = db.workouts.startEmpty(`W${i}`);
    const b = db.workouts.addExercise(s.id, BENCH);
    db.workouts.updateSet(b.sets[0]!.id, { reps: 5, weightKg: 80 + i * 5, completed: true });
    if (i === 1) db.workouts.addExercise(s.id, SQUAT);
    clock.advance(HOUR);
    db.workouts.finish(s.id);
    clock.advance(DAY);
    ids.push(s.id);
  }
  return { ...ctx, ids };
}

describe('HistoryRepository (FR-17, FR-21, FR-22)', () => {
  it('lists finished sessions newest first with counts and duration', () => {
    const { db, ids } = seed();
    db.workouts.startEmpty(); // active session is not history
    const list = db.history.listSessions();
    expect(list.map((x) => x.id)).toEqual([...ids].reverse());
    expect(list[1]).toMatchObject({ name: 'W1', exerciseCount: 2, setCount: 2, completedSetCount: 1, durationMs: HOUR });
    expect(db.history.listSessions({ limit: 1, offset: 1 }).map((x) => x.id)).toEqual([ids[1]]);
    expect(db.history.listSessions({ from: T0 + DAY }).map((x) => x.id)).toEqual([ids[2], ids[1]]);
  });

  it('views and edits a finished session', () => {
    const { db, ids } = seed();
    const d = db.history.getSession(ids[0]!)!;
    expect(d.exercises[0]!.sets[0]!.weightKg).toBe(80);
    db.workouts.updateSet(d.exercises[0]!.sets[0]!.id, { weightKg: 82.5 });
    db.workouts.addExercise(d.id, SQUAT);
    db.workouts.updateSession(d.id, { name: 'Renamed', note: 'edited', endedAt: d.startedAt + 2 * HOUR });
    const e = db.history.getSession(ids[0]!)!;
    expect(e.name).toBe('Renamed');
    expect(e.exercises[0]!.sets[0]!.weightKg).toBe(82.5);
    expect(e.exercises).toHaveLength(2);
    expect(db.history.listSessions().find((x) => x.id === d.id)!.durationMs).toBe(2 * HOUR);
    expect(() => db.workouts.updateSession(d.id, { endedAt: d.startedAt - 1 })).toThrow(ValidationError);
    expect(() => db.workouts.updateSession(d.id, { endedAt: null })).toThrow(ValidationError);
  });

  it('deletes a session', () => {
    const { db, ids } = seed();
    expect(db.history.deleteSession(ids[1]!)).toBe(true);
    expect(db.history.listSessions().map((x) => x.id)).toEqual([ids[2], ids[0]]);
    expect(db.history.getSession(ids[1]!)).toBeUndefined();
  });

  it('returns the full history of one exercise (FR-22)', () => {
    const { db, ids } = seed();
    const h = db.history.getExerciseHistory(BENCH);
    expect(h.map((x) => x.sessionId)).toEqual([...ids].reverse());
    expect(h.map((x) => x.sets[0]!.weightKg)).toEqual([90, 85, 80]);
    expect(db.history.getExerciseHistory(BENCH, { order: 'asc' }).map((x) => x.sessionId)).toEqual(ids);
    expect(db.history.getExerciseHistory(SQUAT)).toHaveLength(1);
  });

  it('lists finished details oldest first for statistics', () => {
    const { db, ids } = seed();
    const all = db.history.listFinishedDetails();
    expect(all.map((x) => x.id)).toEqual(ids);
    expect(all[1]!.exercises).toHaveLength(2);
  });
});
