import { expect, it } from 'vitest';
import { isNewBest, personalBests } from './records';
import { session, set } from './testFixtures';

it('personal bests and new-best detection', () => {
  const a = session(new Date(2026, 0, 1), { bench: [set(5, 100), set(12, 60), set(1, 120, false)] });
  const current = session(new Date(2026, 0, 2), { bench: [set(1, 140)] }, { active: true });
  const b = personalBests('bench', [a, current], current.id)!;
  expect(b.maxWeightKg).toBe(100);
  expect(b.maxReps).toBe(12);
  expect(b.maxE1RM).toBeCloseTo(100 * (1 + 5 / 30));
  expect(personalBests('squat', [a])).toBeNull();
  expect(isNewBest({ reps: 5, weightKg: 100 }, b)).toEqual({ weight: false, reps: false, e1rm: false });
  expect(isNewBest({ reps: 13, weightKg: 102.5 }, b)).toEqual({ weight: true, reps: true, e1rm: true });
  expect(isNewBest({ reps: 5, weightKg: 100 }, null)).toEqual({ weight: false, reps: false, e1rm: false });
});
