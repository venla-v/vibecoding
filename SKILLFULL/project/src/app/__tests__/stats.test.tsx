import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { estimate1RM, fixedClock, formatWeight, setClock, type GymDatabase } from '@gym/core';
import { AppRoot } from '../src/App';
import { t } from '../src/i18n';
import { createTestDatabase } from './testDb';

const DAY = 24 * 3600 * 1000;
/** Wed 18 Nov 2026, 12:00 local. */
const NOW = new Date(2026, 10, 18, 12, 0).getTime();

/** Finished bench-press workouts `daysAgo` before NOW with the given top weights (5 reps, 60 min). */
function seed(db: GymDatabase, sessions: { daysAgo: number; kg: number }[]): string {
  const clock = fixedClock(NOW);
  setClock(clock);
  const bench = db.exercises.list().find((e) => /bench/i.test(e.name))!;
  for (const s of sessions) {
    clock.set(NOW - s.daysAgo * DAY);
    const w = db.workouts.startEmpty('Push');
    const se = db.workouts.addExercise(w.id, bench.id);
    db.workouts.updateSet(se.sets[0]!.id, { reps: 5, weightKg: s.kg, completed: true });
    db.workouts.addSet(se.id, { reps: 5, weightKg: s.kg - 10, completed: true });
    clock.advance(60 * 60000);
    db.workouts.finish(w.id);
  }
  clock.set(NOW);
  return bench.name;
}

const FIVE = [
  { daysAgo: 40, kg: 60 },
  { daysAgo: 25, kg: 62.5 },
  { daysAgo: 18, kg: 65 },
  { daysAgo: 10, kg: 67.5 },
  { daysAgo: 3, kg: 70 },
];

async function openStats(db: GymDatabase) {
  await render(<AppRoot database={db} />);
  const tabs = await screen.findAllByLabelText(t('tabs.stats'));
  await fireEvent.press(tabs[0]!);
  return screen.findByTestId('screen-stats');
}

afterEach(() => setClock());

describe('Statistics screen (FR-23..FR-30)', () => {
  it('counts workouts in the selected range and updates when the range changes (FR-23, FR-30)', async () => {
    const db = createTestDatabase();
    seed(db, FIVE);
    await openStats(db);
    // default range: month (from 18 Oct) → 4 workouts; last one on Sun 15 Nov, latest week starts Mon 16 Nov
    expect(screen.getByTestId('stats-workout-total')).toHaveTextContent(t('stats.workouts.total', { count: 4 }));
    expect(screen.getByLabelText(/^Workouts per week: 0 in the latest week, 4 total$/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('time-range-week'));
    expect(screen.getByTestId('stats-workout-total')).toHaveTextContent(t('stats.workouts.total', { count: 1 }));
    expect(screen.getByLabelText(/^Workouts per day: 0 in the latest day, 1 total$/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('time-range-all'));
    expect(screen.getByTestId('stats-workout-total')).toHaveTextContent(t('stats.workouts.total', { count: 5 }));

    // duration (FR-24) and sets/reps totals (FR-25) follow the range too
    expect(screen.getByTestId('stats-duration-summary')).toHaveTextContent('Average 1 h 00 min · longest 1 h 00 min');
    expect(screen.getByTestId('stats-sets-reps-totals')).toHaveTextContent('10 sets · 50 reps');
  });

  it('switches sets and reps to a single exercise (FR-25)', async () => {
    const db = createTestDatabase();
    const name = seed(db, FIVE.slice(-2));
    // add a squat-only workout
    const clock = fixedClock(NOW - DAY);
    setClock(clock);
    const squat = db.exercises.list().find((e) => /squat/i.test(e.name))!;
    const w = db.workouts.startEmpty('Legs');
    const se = db.workouts.addExercise(w.id, squat.id);
    db.workouts.updateSet(se.sets[0]!.id, { reps: 3, weightKg: 100, completed: true });
    clock.advance(30 * 60000);
    db.workouts.finish(w.id);
    clock.set(NOW);

    await openStats(db);
    expect(screen.getByTestId('stats-sets-reps-totals')).toHaveTextContent('5 sets · 23 reps');
    const benchId = db.exercises.list().find((e) => e.name === name)!.id;
    await fireEvent.press(screen.getByTestId(`sets-reps-exercise-${benchId}`));
    expect(screen.getByTestId('stats-sets-reps-totals')).toHaveTextContent('4 sets · 20 reps');
    expect(screen.getByLabelText(new RegExp(`^Sets per week for ${name}: .*4 total$`))).toBeTruthy();
  });

  it('shows exercise progress in lb when the unit is lb (FR-27, FR-31)', async () => {
    const db = createTestDatabase();
    const name = seed(db, FIVE);
    db.settings.update({ unit: 'lb' });
    await openStats(db);
    const top = formatWeight(70, 'lb');
    const e1rm = formatWeight(estimate1RM(70, 5), 'lb');
    expect(top).toBe('154.3 lb');
    expect(screen.getByTestId('stats-progress-latest')).toHaveTextContent(t('stats.progress.latest', { top, e1rm }));
    const chart = screen.getByTestId('chart-progress');
    expect(chart.props.accessibilityLabel).toContain(`${name} progress over 4 sessions`);
    expect(chart.props.accessibilityLabel).toContain(`latest top set ${top}`);
    // two series distinguished by legend text describing the line style (NFR-6)
    expect(within(chart).getByText(t('stats.progress.topSet'))).toBeTruthy();
    expect(within(chart).getByText(t('stats.progress.e1rm'))).toBeTruthy();
  });

  it('hides the prediction with an explanation when there is too little data (FR-29, TR-7)', async () => {
    const db = createTestDatabase();
    seed(db, FIVE.slice(-3));
    await openStats(db);
    expect(screen.getByTestId('prediction-unavailable')).toHaveTextContent(
      'Log this exercise in at least 4 sessions over 2 weeks to see a prediction. Sessions so far: 3.',
    );
    expect(screen.queryByTestId('chart-prediction')).toBeNull();
    expect(screen.queryByTestId('prediction-estimate-label')).toBeNull();
  });

  it('shows the prediction labelled as an estimate with enough data (FR-28, FR-29)', async () => {
    const db = createTestDatabase();
    seed(db, FIVE);
    await openStats(db);
    expect(screen.getByTestId('prediction-estimate-label')).toHaveTextContent('Estimate — not training or medical advice');
    expect(screen.getByTestId('prediction-summary')).toHaveTextContent(/^In 8 weeks: estimated 1RM about [\d.]+ kg, top set about [\d.]+ kg$/);
    const chart = screen.getByTestId('chart-prediction');
    expect(chart.props.accessibilityLabel).toMatch(/^Estimate, not advice\./);
    expect(within(chart).getByText(t('stats.prediction.e1rmProjection'))).toBeTruthy();
    expect(within(chart).getByText(t('stats.prediction.topSetProjection'))).toBeTruthy();
    // upward trend in the seeded data → projected top set above the last logged 70 kg
    const m = /top set about ([\d.]+) kg/.exec(String(screen.getByTestId('prediction-summary').props.children))!;
    expect(Number(m[1])).toBeGreaterThan(70);
  });

  it('shows empty states without any history (NFR-6)', async () => {
    await openStats(createTestDatabase());
    expect(screen.getByTestId('chart-workouts-empty')).toHaveTextContent(t('stats.workouts.empty'));
    expect(screen.getByTestId('chart-duration-empty')).toBeTruthy();
    expect(screen.getByTestId('chart-sets-empty')).toBeTruthy();
    expect(screen.getByTestId('stats-progress-none')).toHaveTextContent(t('stats.progress.noExercises'));
    expect(screen.queryByTestId('stats-prediction')).toBeNull();
  });

  it('opens the bodyweight screen from the stats tab', async () => {
    await openStats(createTestDatabase());
    await fireEvent.press(screen.getByTestId('stats-bodyweight-link'));
    expect(await screen.findByTestId('screen-bodyweight')).toBeTruthy();
  });
});
