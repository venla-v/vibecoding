import { act, renderHook } from '@testing-library/react-native';
import { fixedClock } from '@gym/core';
import { useRestTimer } from '../src/hooks/useRestTimer';
import { formatCountdown, formatElapsed, formatPreviousSets } from '../src/utils/workoutFormat';
import { prKindsForSets, prLabel } from '../src/utils/workoutRecords';

describe('useRestTimer (FR-15)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('counts down with fake timers, supports +15 s and skip', async () => {
    const { result } = await renderHook(() => useRestTimer());
    expect(result.current.running).toBe(false);
    await act(async () => result.current.start(90));
    expect(result.current).toMatchObject({ running: true, remaining: 90 });
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(result.current.remaining).toBe(60);
    await act(async () => result.current.addSeconds(15));
    await act(async () => {
      jest.advanceTimersByTime(250);
    });
    expect(result.current.remaining).toBe(75);
    await act(async () => {
      jest.advanceTimersByTime(75_000);
    });
    expect(result.current).toMatchObject({ running: false, remaining: 0 });

    await act(async () => result.current.start(10));
    await act(async () => result.current.skip());
    expect(result.current).toMatchObject({ running: false, remaining: 0 });
  });

  it('uses an injected clock', async () => {
    const clock = fixedClock(1_000_000);
    const { result } = await renderHook(() => useRestTimer({ now: clock }));
    await act(async () => result.current.start(60));
    clock.advance(45_500);
    await act(async () => {
      jest.advanceTimersByTime(250);
    });
    expect(result.current.remaining).toBe(15);
    await act(async () => result.current.start(0));
    expect(result.current.remaining).toBe(15);
  });
});

describe('workout formatting', () => {
  it('formats elapsed time and countdowns', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(65_000)).toBe('1:05');
    expect(formatElapsed(3_723_000)).toBe('1:02:03');
    expect(formatElapsed(-5)).toBe('0:00');
    expect(formatCountdown(90)).toBe('1:30');
  });

  it('groups previous sets in the user unit (FR-18)', () => {
    const sets = [
      { reps: 8, weightKg: 80, completed: true },
      { reps: 8, weightKg: 80, completed: true },
      { reps: 8, weightKg: 80, completed: false },
      { reps: 6, weightKg: 85, completed: true },
    ];
    expect(formatPreviousSets(sets, 'kg')).toBe('3 × 8 @ 80 kg, 1 × 6 @ 85 kg');
    expect(formatPreviousSets(sets, 'lb')).toBe('3 × 8 @ 176.4 lb, 1 × 6 @ 187.4 lb');
  });
});

describe('PR badges (FR-20)', () => {
  const set = (id: string, reps: number, weightKg: number, completed = true) =>
    ({ id, reps, weightKg, completed }) as never;

  it('badges only completed sets that beat history and earlier sets of this workout', () => {
    const previous = [{ reps: 5, weightKg: 100 }];
    const result = prKindsForSets(previous, [set('a', 5, 100), set('b', 6, 100), set('c', 6, 100), set('d', 3, 120, false)]);
    expect(result).toEqual({ b: ['reps', 'e1rm'] });
    expect(prLabel(result.b!)).toBe('PR: reps, est. 1RM');
  });

  it('reports nothing without previous history', () => {
    expect(prKindsForSets([], [set('a', 5, 100), set('b', 5, 110)])).toEqual({});
  });
});
