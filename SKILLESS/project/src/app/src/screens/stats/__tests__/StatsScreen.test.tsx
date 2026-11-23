import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { WorkoutSession } from '@workout/core';
import { AppProviders } from '@/AppProviders';
import { MemoryStorage, createAppStore, recordKey } from '@/store';
import { StatsScreen } from '../StatsScreen';

const DAY = 86_400_000;

function session(id: string, daysAgo: number, exercises: Array<[string, Array<[number, number]>]>): WorkoutSession {
  const start = Date.now() - daysAgo * DAY - 2 * 3_600_000;
  return {
    id,
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(start + 60 * 60_000).toISOString(),
    updatedAt: new Date(start).toISOString(),
    exercises: exercises.map(([exerciseId, sets], ei) => ({
      id: `${id}-e${ei}`,
      exerciseId,
      sets: sets.map(([reps, weightKg], si) => ({ id: `${id}-e${ei}-s${si}`, reps, weightKg, completed: true })),
    })),
  };
}

const bench = (w: number): [string, Array<[number, number]>] => ['bi-bench-press', [[5, w], [5, w], [5, w]]];
const squat: [string, Array<[number, number]>] = ['bi-squat', [[5, 100], [5, 100]]];

/** Bench: 6 sessions over 100 days (enough for a prediction). Squat: 2 sessions (not enough). */
const SEED: WorkoutSession[] = [
  session('s1', 100, [bench(60)]),
  session('s2', 40, [bench(62.5)]),
  session('s3', 20, [bench(65)]),
  session('s4', 5, [bench(67.5)]),
  session('s5', 3, [bench(70), squat]),
  session('s6', 1, [bench(72.5), squat]),
];

async function setup(sessions: WorkoutSession[] = SEED) {
  const storage = new MemoryStorage();
  await storage.multiSet(sessions.map((s) => [recordKey('sessions', s.id), JSON.stringify(s)] as const));
  const store = createAppStore({ storage, debounceMs: 0 });
  await store.getState().actions.hydrate();
  await render(
    <AppProviders store={store}>
      <StatsScreen />
    </AppProviders>,
  );
  await screen.findByTestId('screen-stats');
  return { store };
}

describe('StatsScreen', () => {
  it('shows an empty state without workouts', async () => {
    await setup([]);
    expect(screen.getByTestId('stats-empty')).toBeTruthy();
    expect(screen.getByTestId('stats-bodyweight-link')).toBeTruthy();
  });

  it('shows counts for the selected range and updates when the range changes (FR-23, FR-25, FR-30)', async () => {
    await setup();
    // default: month
    expect(screen.getByTestId('stats-total-workouts')).toHaveTextContent('4');
    expect(screen.getByTestId('stats-total-sets')).toHaveTextContent(String(4 * 3 + 2 * 2));
    expect(screen.getByTestId('stats-avg-duration')).toHaveTextContent('1:00:00');

    await fireEvent.press(screen.getByTestId('stats-range-week'));
    expect(screen.getByTestId('stats-total-workouts')).toHaveTextContent('3');
    expect(screen.getByTestId('stats-total-reps')).toHaveTextContent(String((3 * 3 + 2 * 2) * 5));
    expect(screen.getByTestId('stats-range-week')).toBeSelected();
    // week buckets by day: 7 bars, 3 workouts in total
    expect(screen.getByTestId('stats-workouts-chart-image').props.accessibilityLabel).toMatch(/7 periods\. Total 3/);

    await fireEvent.press(screen.getByTestId('stats-range-6months'));
    expect(screen.getByTestId('stats-total-workouts')).toHaveTextContent('6');

    await fireEvent.press(screen.getByTestId('stats-range-all'));
    expect(screen.getByTestId('stats-total-workouts')).toHaveTextContent('6');
  });

  it('shows durations, per-exercise sets and a data table', async () => {
    await setup();
    expect(screen.getByTestId('stats-duration-chart-image').props.accessibilityLabel).toContain('4 points, from 60 min');

    await fireEvent.press(screen.getByTestId('stats-sets-exercise'));
    await fireEvent.press(screen.getByTestId('stats-sets-exercise-option-bi-squat'));
    expect(screen.getByTestId('stats-setsreps-chart-image').props.accessibilityLabel).toMatch(/Total 4,/);
    await fireEvent.press(screen.getByTestId('stats-metric-reps'));
    expect(screen.getByTestId('stats-setsreps-chart-image').props.accessibilityLabel).toMatch(/Total 20,/);

    await fireEvent.press(screen.getByTestId('stats-workouts-chart-table-toggle'));
    expect(within(screen.getByTestId('stats-workouts-chart-table')).getAllByText('1').length).toBeGreaterThan(0);
  });

  it('shows exercise progress and a labelled prediction with enough data (FR-27, FR-28, FR-29)', async () => {
    await setup();
    await fireEvent.press(screen.getByTestId('stats-range-6months'));
    const progress = screen.getByTestId('stats-progress-chart-image').props.accessibilityLabel as string;
    expect(progress).toContain('Top set: 6 points, from 60 kg');
    expect(progress).toContain('to 72.5 kg');
    expect(progress).toContain('Est. 1RM: 6 points');

    expect(screen.getByTestId('stats-prediction')).toBeTruthy();
    expect(screen.getByTestId('stats-estimate-label')).toHaveTextContent(/Estimate — not training advice/);
    const pred = screen.getByTestId('stats-prediction-chart-image').props.accessibilityLabel as string;
    expect(pred).toContain('Top set (projected)');
    expect(pred).toContain('Est. 1RM (projected)');
    expect(pred).toMatch(/are estimates\./);
    expect(screen.getByTestId('stats-prediction-trend-top')).toHaveTextContent(/^Top set: \+[\d.]+ kg per week/);
    expect(screen.getByLabelText('Top set (projected), dashed line, triangles')).toBeTruthy();
  });

  it('hides the prediction and explains why with fewer than 4 sessions (TR-7, FR-29)', async () => {
    await setup();
    await fireEvent.press(screen.getByTestId('stats-progress-exercise'));
    await fireEvent.press(screen.getByTestId('stats-progress-exercise-option-bi-squat'));
    expect(screen.queryByTestId('stats-prediction')).toBeNull();
    expect(screen.queryByTestId('stats-prediction-chart-image')).toBeNull();
    expect(screen.getByTestId('stats-prediction-reason')).toHaveTextContent(
      'Needs at least 4 sessions of this exercise in the last 180 days (you have 2).',
    );
  });
});

describe('StatsScreen performance (NFR-10)', () => {
  it('renders 3 years of history (624 workouts) and switches ranges quickly', async () => {
    const many: WorkoutSession[] = [];
    for (let i = 0; i < 624; i++) {
      const d = Math.floor(i * 1.75) + 1;
      many.push(session(`p${i}`, d, [bench(60 + (624 - i) * 0.02), squat, ['bi-deadlift', [[5, 120], [5, 120], [5, 120]]]]));
    }
    const t0 = Date.now();
    await setup(many);
    expect(screen.getByText('Bench Press')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('stats-range-all'));
    expect(screen.getByTestId('stats-total-workouts')).toHaveTextContent('624');
    expect(Date.now() - t0).toBeLessThan(5000);
  });
});
