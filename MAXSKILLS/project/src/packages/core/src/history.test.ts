import { describe, expect, it } from 'vitest';
import { deleteSession, detectNewBests, finishedSessions, getExerciseHistory, getPreviousPerformance, HistoryValidationError, personalBests, updateFinishedSession } from './history';
import { estimate1Rm } from './oneRepMax';
import type { WorkoutSession } from './models';

const mk = (id: string, startedAt: string, sets: Array<[number, number, boolean]>, extra: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id, startedAt, endedAt: startedAt, status: 'finished', updatedAt: startedAt,
  exercises: [{ id: 'se' + id, exerciseId: 'bench', exerciseName: 'Bench', sets: sets.map(([reps, weightKg, completed], i) => ({ id: `${id}-${i}`, reps, weightKg, completed })) }],
  ...extra,
});
const h = [
  mk('old', '2026-01-01T10:00:00Z', [[10, 50, true]]),
  mk('new', '2026-02-01T10:00:00Z', [[8, 60, true], [6, 65, false]]),
  mk('gone', '2026-03-01T10:00:00Z', [[5, 100, true]], { deleted: true }),
  mk('act', '2026-04-01T10:00:00Z', [[5, 100, true]], { status: 'active' }),
];

describe('history', () => {
  it('lists finished, non-deleted, newest first', () => expect(finishedSessions(h).map((s) => s.id)).toEqual(['new', 'old']));
  it('previous performance uses completed sets of latest session', () => {
    const p = getPreviousPerformance(h, 'bench')!;
    expect(p.sessionId).toBe('new');
    expect(p.sets).toHaveLength(1);
    expect(getPreviousPerformance(h, 'bench', 'new')!.sessionId).toBe('old');
    expect(getPreviousPerformance(h, 'squat')).toBeNull();
  });
  it('falls back to all sets when none completed', () => {
    const p = getPreviousPerformance([mk('x', '2026-05-01T10:00:00Z', [[5, 40, false], [5, 40, false]])], 'bench')!;
    expect(p.sets).toHaveLength(2);
  });
  it('exercise history newest first', () => expect(getExerciseHistory(h, 'bench').map((r) => r.sessionId)).toEqual(['new', 'old']));
  it('update validates end >= start; delete tombstones', () => {
    expect(() => updateFinishedSession(h[0], { endedAt: '2025-01-01T00:00:00Z' })).toThrow(HistoryValidationError);
    expect(updateFinishedSession(h[0], { note: 'hi' }).note).toBe('hi');
    expect(deleteSession(h[0]).deleted).toBe(true);
  });
  it('e1rm', () => {
    expect(estimate1Rm(100, 1)).toBe(100);
    expect(estimate1Rm(100, 0)).toBe(0);
    expect(estimate1Rm(60, 30)).toBeCloseTo(120);
  });
  it('personal bests over completed sets and new-best detection', () => {
    const b = personalBests(h, 'bench');
    expect(b.maxWeightKg).toBe(60);
    expect(b.maxReps).toBe(10);
    expect(personalBests(h, 'bench', 'new').maxWeightKg).toBe(50);
    expect(detectNewBests({ id: 'z', reps: 12, weightKg: 70, completed: true }, b)).toEqual(['weight', 'reps', 'e1rm']);
    expect(detectNewBests({ id: 'z', reps: 3, weightKg: 40, completed: true }, b)).toEqual([]);
  });
});
