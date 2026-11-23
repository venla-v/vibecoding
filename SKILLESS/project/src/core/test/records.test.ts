import { describe, expect, it } from 'vitest';
import { detectSessionPrs, detectSetPrs, getPersonalBests, setSetCompleted } from '../src';
import { session } from './fixtures';

const BENCH = 'bi-bench-press';
const SQUAT = 'bi-squat';

const h1 = session({ id: 'h1', start: '2026-09-01T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[5, 80], [8, 70]] }] });
const h2 = session({ id: 'h2', start: '2026-09-08T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[3, 85], [10, 60]] }] });
const history = [h1, h2];

describe('personal bests', () => {
  it('aggregates previous bests', () => {
    const b = getPersonalBests(history, BENCH)!;
    expect(b.heaviestWeightKg).toBe(85);
    expect(b.mostReps).toBe(10);
    expect(b.bestEstimatedOneRmKg).toBeCloseTo(85 * (1 + 3 / 30));
    expect(b.bestSetVolumeKg).toBe(600);
    expect(b.bestSessionVolumeKg).toBe(960);
    expect(b.repsByWeight.get(70_000)).toBe(8);
    expect(getPersonalBests(history, SQUAT)).toBeUndefined();
  });

  it('detectSetPrs flags each kind', () => {
    const b = getPersonalBests(history, BENCH)!;
    expect(detectSetPrs(b, { reps: 1, weightKg: 95 })).toEqual(['heaviestWeight', 'bestEstimatedOneRm']);
    expect(detectSetPrs(b, { reps: 9, weightKg: 70 })).toEqual(['mostRepsAtWeight', 'bestSetVolume']);
    expect(detectSetPrs(b, { reps: 12, weightKg: 40 })).toEqual(['mostReps']);
    expect(detectSetPrs(b, { reps: 5, weightKg: 80 })).toEqual([]);
    expect(detectSetPrs(b, { reps: 1, weightKg: 90 })).toEqual(['heaviestWeight']);
    expect(detectSetPrs(b, { reps: 0, weightKg: 200 })).toEqual([]);
    expect(detectSetPrs(undefined, { reps: 5, weightKg: 80 })).toEqual([]);
  });
});

describe('detectSessionPrs (FR-20)', () => {
  it('flags PR sets in a finished session; repeated record only once', () => {
    const s = session({
      id: 'n',
      start: '2026-09-15T10:00:00Z',
      exercises: [
        { exerciseId: BENCH, sets: [[2, 90], [2, 90], [5, 80]] },
        { exerciseId: SQUAT, sets: [[5, 140]] },
      ],
    });
    const r = detectSessionPrs([...history, s], s);
    expect(r.sets.map((x) => x.setId)).toEqual(['n-e0-x0']);
    expect(r.bySetId.get('n-e0-x0')).toContain('heaviestWeight');
    // first time squat: nothing flagged
    expect(r.sets.some((x) => x.exerciseId === SQUAT)).toBe(false);
    // 2*90*2 + 400 = 760 < 960: no session volume PR
    expect(r.sessionVolume).toEqual([]);
  });

  it('session volume PR', () => {
    const s = session({ id: 'v', start: '2026-09-15T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[10, 60], [10, 60]] }] });
    expect(detectSessionPrs(history, s).sessionVolume).toEqual([{ exerciseId: BENCH, volumeKg: 1200, previousBestKg: 960 }]);
  });

  it('compares only with sessions that started earlier', () => {
    const later = session({ id: 'l', start: '2026-12-01T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[1, 120]] }] });
    const s = session({ id: 'm', start: '2026-09-15T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[1, 100]] }] });
    expect(detectSessionPrs([...history, later], s).sets).toHaveLength(1);
  });

  it('active session: only completed sets are evaluated', () => {
    let s = session({ id: 'act', start: '2026-09-15T10:00:00Z', minutes: null, exercises: [{ exerciseId: BENCH, sets: [[1, 100, false]] }] });
    expect(detectSessionPrs(history, s).sets).toEqual([]);
    s = setSetCompleted(s, 'act-e0', 'act-e0-x0', true, { now: '2026-09-15T10:05:00Z' });
    expect(detectSessionPrs(history, s).sets.map((x) => x.kinds)).toEqual([['heaviestWeight', 'bestEstimatedOneRm']]);
  });

  it('ignores deleted and unfinished history sessions', () => {
    const del = session({ start: '2026-09-10T10:00:00Z', deleted: true, exercises: [{ exerciseId: BENCH, sets: [[1, 200]] }] });
    const unf = session({ start: '2026-09-11T10:00:00Z', minutes: null, exercises: [{ exerciseId: BENCH, sets: [[1, 200]] }] });
    const s = session({ start: '2026-09-15T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[1, 90]] }] });
    expect(detectSessionPrs([...history, del, unf], s).sets).toHaveLength(1);
  });
});
