import { describe, expect, it } from 'vitest';
import {
  detectPersonalRecords,
  isE1rmPR,
  isRepsPR,
  isWeightPR,
  personalBests,
  previousSetsForExercise,
} from '../../src/analytics';
import { at, workout } from './fixtures';

const prev = [
  { weightKg: 100, reps: 5 },
  { weightKg: 90, reps: 8 },
  { weightKg: 80, reps: 10 },
];

describe('PR detection (FR-20)', () => {
  it('detects a heavier weight', () => {
    expect(isWeightPR(prev, { weightKg: 102.5, reps: 1 })).toBe(true);
    expect(isWeightPR(prev, { weightKg: 100, reps: 6 })).toBe(false);
  });
  it('detects more reps at the same or heavier weight', () => {
    expect(isRepsPR(prev, { weightKg: 100, reps: 6 })).toBe(true);
    expect(isRepsPR(prev, { weightKg: 90, reps: 8 })).toBe(false);
    // at 85 kg the best comparable is 90x8 / 100x5 → 9 reps beats 8
    expect(isRepsPR(prev, { weightKg: 85, reps: 9 })).toBe(true);
    // heavier than everything: no comparable sets, so not a reps PR (it is a weight PR)
    expect(isRepsPR(prev, { weightKg: 110, reps: 2 })).toBe(false);
  });
  it('detects a better estimated 1RM', () => {
    expect(isE1rmPR(prev, { weightKg: 100, reps: 6 })).toBe(true); // 120 > 116.67
    expect(isE1rmPR(prev, { weightKg: 100, reps: 5 })).toBe(false);
  });
  it('combines kinds and reports nothing without history or for empty sets', () => {
    expect(detectPersonalRecords(prev, { weightKg: 105, reps: 5 })).toEqual(['weight', 'e1rm']);
    expect(detectPersonalRecords(prev, { weightKg: 100, reps: 6 })).toEqual(['reps', 'e1rm']);
    expect(detectPersonalRecords([], { weightKg: 100, reps: 5 })).toEqual([]);
    expect(detectPersonalRecords(prev, { weightKg: 200, reps: 0 })).toEqual([]);
  });
  it('supports bodyweight exercises (0 kg) via reps PR only', () => {
    expect(detectPersonalRecords([{ weightKg: 0, reps: 10 }], { weightKg: 0, reps: 12 })).toEqual(['reps']);
  });
});

describe('history helpers', () => {
  const history = [
    workout({ start: at(2026, 1, 1), exercises: [{ exerciseId: 'bench', sets: [{ reps: 5, kg: 80 }, { reps: 5, kg: 90, completed: false }] }] }),
    workout({ start: at(2026, 1, 3), exercises: [{ exerciseId: 'squat', sets: [{ reps: 5, kg: 120 }] }] }),
  ];
  it('collects counted previous sets, optionally excluding a session', () => {
    expect(previousSetsForExercise(history, 'bench')).toEqual([{ weightKg: 80, reps: 5 }]);
    expect(previousSetsForExercise(history, 'bench', { excludeSessionId: history[0]!.session.id })).toEqual([]);
  });
  it('summarises personal bests', () => {
    expect(personalBests(prev)).toEqual({ maxWeightKg: 100, bestE1rmKg: 100 * (1 + 5 / 30), maxReps: 10 });
    expect(personalBests([])).toEqual({ maxWeightKg: null, bestE1rmKg: null, maxReps: null });
  });
});
