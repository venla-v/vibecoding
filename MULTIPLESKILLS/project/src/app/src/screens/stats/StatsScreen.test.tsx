import 'fake-indexeddb/auto';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it } from 'vitest';
import { db, resetDb } from '../../data/db';
import { ensureSeeded } from '../../data/exerciseLibrary';
import { listBodyweight, listExercises, saveSettings } from '../../data/repo';
import { KG_PER_LB } from '../../domain';
import { session, set } from '../../domain/testFixtures';
import StatsScreen from './StatsScreen';

const DAY = 86_400_000;
let bench: string;

beforeEach(async () => {
  await resetDb();
  await ensureSeeded();
  bench = (await listExercises({ search: 'Bench Press' })).find((e) => e.name === 'Bench Press')!.id;
});

/** Sessions `daysAgo` before now, bench weight rising by 5 kg each. */
const seed = (daysAgo: number[]) =>
  db.sessions.bulkPut(daysAgo.map((d, i) => session(new Date(Date.now() - d * DAY), { [bench]: [set(5, 60 + i * 5), set(5, 50 + i * 5)] })));

const figure = (caption: string | RegExp) => screen.getByText(caption, { selector: 'figcaption' }).closest('figure') as HTMLElement;
async function tableRows(caption: string | RegExp) {
  const f = figure(caption);
  const toggle = within(f).queryByRole('button', { name: 'Show as table' });
  if (toggle) await userEvent.click(toggle);
  return within(f).getAllByRole('row').length - 1;
}

it('shows an empty state without finished workouts', async () => {
  render(<StatsScreen />);
  expect(await screen.findByText(/No finished workouts yet/)).toBeInTheDocument();
});

it('shows the workout count and changes buckets with the range buttons', async () => {
  await seed([20, 10, 2]);
  render(<StatsScreen />);
  expect(await screen.findByText('3 workouts in this period')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Week' }));
  expect(screen.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('1 workout in this period')).toBeInTheDocument();
  expect(await tableRows('Workouts')).toBe(7);

  await userEvent.click(screen.getByRole('button', { name: 'Year' }));
  expect(await tableRows('Workouts')).toBe(12);
  expect(screen.getByText('Total: 6 sets, 30 reps')).toBeInTheDocument();
});

it('charts top set and estimated 1RM for the exercise and hides the prediction with 3 sessions', async () => {
  await seed([14, 7, 1]);
  render(<StatsScreen />);
  const f = await waitFor(() => figure('Bench Press: progress (kg)'));
  expect(f.querySelectorAll('[data-series="Top set"] rect')).toHaveLength(3);
  expect(f.querySelectorAll('[data-series="Estimated 1RM"] circle')).toHaveLength(3);
  await userEvent.click(within(f).getByRole('button', { name: 'Show as table' }));
  expect(within(f).getByRole('table')).toHaveTextContent('Top set');
  expect(within(f).getByRole('table')).toHaveTextContent('70');

  expect(screen.getByText('Log this exercise in at least 4 sessions over 21 days to see a prediction.')).toBeInTheDocument();
  expect(screen.queryByText('Estimate')).not.toBeInTheDocument();
});

it('shows an estimate with projection for 6 sessions over 6 weeks', async () => {
  await seed([42, 35, 28, 21, 14, 7]);
  render(<StatsScreen />);
  expect(await screen.findByText('Estimate')).toBeInTheDocument();
  expect(screen.getByText(/Not training or medical advice/)).toBeInTheDocument();
  // +5 kg per session, one session per week.
  expect(screen.getByText(/Top set: \+5 kg per week/)).toBeInTheDocument();
  const f = await waitFor(() => figure('Bench Press: estimate (kg)'));
  expect(f.querySelector('[data-series="Top set (estimate)"] polyline')).toHaveAttribute('stroke-dasharray', '5 5');
});

it('adds bodyweight in lb, stores kg and shows it in the list and chart', async () => {
  await saveSettings({ unit: 'lb', restTimerSeconds: 90 });
  render(<StatsScreen />);
  const input = await screen.findByLabelText('Weight (lb)');
  await userEvent.click(screen.getByRole('button', { name: 'Add weight' }));
  expect(input).toHaveAttribute('aria-invalid', 'true');

  await userEvent.type(input, '176.4');
  await userEvent.click(screen.getByRole('button', { name: 'Add weight' }));
  await waitFor(async () => expect(await listBodyweight()).toHaveLength(1));
  const [entry] = await listBodyweight();
  expect(entry.weightKg).toBeCloseTo(176.4 * KG_PER_LB, 5);
  expect(await screen.findByText(/176.4 lb/, { selector: 'li span' })).toBeInTheDocument();
  expect(await tableRows('Bodyweight (lb)')).toBe(1);
  expect(figure('Bodyweight (lb)')).toHaveTextContent('176.4');

  await userEvent.click(screen.getByRole('button', { name: /Delete entry from/ }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
  await waitFor(async () => expect(await listBodyweight()).toHaveLength(0));
  expect(await screen.findByText('No bodyweight entries yet.')).toBeInTheDocument();
});
