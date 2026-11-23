import 'fake-indexeddb/auto';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it } from 'vitest';
import { db, resetDb } from '../../data/db';
import { ensureSeeded } from '../../data/exerciseLibrary';
import { getSession, saveSettings } from '../../data/repo';
import { KG_PER_LB, type WorkoutSession } from '../../domain';
import HistoryScreen from './HistoryScreen';

const BENCH = 'builtin-bench-press';
const SQUAT = 'builtin-squat';

const session = (id: string, day: number, exercises: WorkoutSession['exercises'], extra: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id,
  startedAt: `2026-0${day < 10 ? 3 : 4}-${String(day).padStart(2, '0')}T10:00:00.000Z`,
  endedAt: `2026-0${day < 10 ? 3 : 4}-${String(day).padStart(2, '0')}T11:05:00.000Z`,
  exercises,
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...extra,
});
const ex = (id: string, exerciseId: string, sets: [number, number, boolean?][]) => ({
  id,
  exerciseId,
  sets: sets.map(([reps, weightKg, completed = true], i) => ({ id: `${id}-s${i}`, reps, weightKg, completed })),
});

beforeEach(async () => {
  await resetDb();
  await ensureSeeded();
  await db.sessions.bulkPut([
    session('old', 2, [ex('o1', BENCH, [[5, 80]])]),
    session('new', 12, [ex('n1', BENCH, [[5, 100], [3, 105], [8, 60, false]]), ex('n2', SQUAT, [[5, 140]])], { note: 'Felt strong' }),
    session('active', 20, [ex('a1', BENCH, [[5, 200]])], { endedAt: undefined }),
    session('gone', 15, [ex('g1', BENCH, [[5, 300]])], { deleted: true }),
    session('squatOnly', 5, [ex('q1', SQUAT, [[3, 150]])]),
  ]);
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/history/*" element={<HistoryScreen />} />
      </Routes>
    </MemoryRouter>,
  );

it('lists finished workouts newest first with duration; hides unfinished and deleted ones', async () => {
  renderAt('/history');
  const rows = await screen.findAllByRole('link', { name: /65 min/ });
  expect(rows).toHaveLength(3);
  expect(rows[0]).toHaveTextContent('2 exercises · 3 sets');
  expect(rows[0]).toHaveTextContent('1515 kg volume'); // 500 + 315 + 700; the not-done set is excluded
  expect(rows[0]).toHaveTextContent('Apr 12');
  expect(rows[2]).toHaveTextContent('1 exercise · 1 set');
  expect(screen.queryByText(/200 kg/)).not.toBeInTheDocument();
  // Grouped by month: April then March.
  const months = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
  expect(months).toHaveLength(2);
});

it('shows an empty state', async () => {
  await resetDb();
  renderAt('/history');
  expect(await screen.findByText(/No finished workouts yet/)).toBeInTheDocument();
});

it('detail shows sets and completion; exercise name links to its history', async () => {
  renderAt('/history/new');
  expect(await screen.findByText('Felt strong')).toBeInTheDocument();
  expect(screen.getByText('65 min')).toBeInTheDocument();
  expect(screen.getByText('5 × 100 kg')).toBeInTheDocument();
  expect(screen.getByText('8 × 60 kg').parentElement).toHaveTextContent('(not done)');
  await userEvent.click(screen.getByRole('link', { name: 'Bench Press' }));
  expect(await screen.findByRole('heading', { name: 'History of Bench Press' })).toBeInTheDocument();
});

it('edits a set weight in lb, stores kg and persists on save; cancel discards', async () => {
  await saveSettings({ unit: 'lb', restTimerSeconds: 90 });
  renderAt('/history/new');
  await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  const weight = screen.getByRole('spinbutton', { name: 'Weight in lb, set 1 of Bench Press' });
  await userEvent.clear(weight);
  await userEvent.type(weight, '225');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect((await getSession('new'))!.exercises[0].sets[0].weightKg).toBe(100);

  await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
  const w2 = screen.getByRole('spinbutton', { name: 'Weight in lb, set 1 of Bench Press' });
  await userEvent.clear(w2);
  await userEvent.type(w2, '225');
  await userEvent.click(screen.getByRole('button', { name: 'Delete set 3 of Bench Press' }));
  await userEvent.click(screen.getByRole('button', { name: 'Add set to Squat' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Workout note' }), '!');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Workout saved.')).toBeInTheDocument();
  const saved = (await getSession('new'))!;
  expect(saved.exercises[0].sets[0].weightKg).toBeCloseTo(225 * KG_PER_LB, 6);
  expect(saved.exercises[0].sets[1].weightKg).toBe(105); // untouched weight keeps exact kg
  expect(saved.exercises[0].sets).toHaveLength(2);
  expect(saved.exercises[1].sets).toHaveLength(2);
  expect(saved.note).toBe('Felt strong!');
  expect(screen.getByText('5 × 225 lb')).toBeInTheDocument();
});

it('rejects an end time before the start time', async () => {
  renderAt('/history/new');
  await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  const end = screen.getByLabelText('End');
  await userEvent.clear(end);
  await userEvent.type(end, '2020-01-01T08:00');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByText('End must be after start.')).toBeInTheDocument();
  expect((await getSession('new'))!.endedAt).toBe('2026-04-12T11:05:00.000Z');
});

it('delete asks for confirmation: cancel keeps, confirm removes and returns to the list', async () => {
  renderAt('/history/new');
  await userEvent.click(await screen.findByRole('button', { name: 'Delete workout' }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  expect(await getSession('new')).toBeDefined();

  await userEvent.click(screen.getByRole('button', { name: 'Delete workout' }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
  await waitFor(async () => expect(await getSession('new')).toBeUndefined());
  expect(await screen.findAllByRole('link', { name: /65 min/ })).toHaveLength(2);
});

it('exercise history lists only workouts with that exercise and shows personal bests', async () => {
  renderAt(`/history/exercise/${SQUAT}`);
  expect(await screen.findByRole('heading', { name: 'History of Squat' })).toBeInTheDocument();
  const items = screen.getAllByRole('heading', { level: 2 }).filter((h) => h.querySelector('a'));
  expect(items).toHaveLength(2);
  const bests = within(screen.getByRole('region', { name: 'Personal bests' }));
  expect(bests.getByText('150 kg')).toBeInTheDocument(); // heaviest
  expect(bests.getByText('5')).toBeInTheDocument(); // most reps
  expect(bests.getByText('165 kg')).toBeInTheDocument(); // 150 * (1 + 3/30) beats 140 * (1 + 5/30)
  expect(screen.getByText(/Best set: 5 × 140 kg/)).toBeInTheDocument();
});
