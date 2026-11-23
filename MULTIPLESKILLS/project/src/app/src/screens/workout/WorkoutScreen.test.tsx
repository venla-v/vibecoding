import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { db, resetDb } from '../../data/db';
import { ensureSeeded } from '../../data/exerciseLibrary';
import { getActiveSession, listFinishedSessions, listTemplates, saveSettings, saveTemplate } from '../../data/repo';
import { KG_PER_LB } from '../../domain';
import { session, set } from '../../domain/testFixtures';
import WorkoutScreen from './WorkoutScreen';

const BENCH = 'builtin-bench-press';

beforeEach(async () => {
  await resetDb();
  await ensureSeeded();
  await saveSettings({ unit: 'kg', restTimerSeconds: null });
});
afterEach(() => vi.useRealTimers());

const renderScreen = () =>
  render(
    <MemoryRouter initialEntries={['/workout']}>
      <Routes>
        <Route path="/workout/*" element={<WorkoutScreen />} />
      </Routes>
    </MemoryRouter>,
  );

const history = () => db.sessions.put(session(new Date('2026-11-01T10:00:00Z'), { [BENCH]: [set(8, 80), set(8, 80), set(6, 85)] }));

async function startEmptyWith(name: string) {
  renderScreen();
  await userEvent.click(await screen.findByRole('button', { name: /Start empty workout/ }));
  await userEvent.click(await screen.findByRole('button', { name: /Add exercise/ }));
  const dialog = screen.getByRole('dialog', { name: 'Choose exercise' });
  await userEvent.click(await within(dialog).findByRole('button', { name }));
  return screen.findByRole('region', { name });
}

const saved = async () => (await getActiveSession())!;

it('start empty, add exercise: shows last time and prefills sets from history', async () => {
  await history();
  const card = await startEmptyWith('Bench Press');
  expect(within(card).getByText('Last time: 2 × 8 @ 80 kg, 6 @ 85 kg')).toBeInTheDocument();
  expect(within(card).getByRole('textbox', { name: 'Set 1 weight, kg' })).toHaveValue('80');
  expect(within(card).getByRole('textbox', { name: 'Set 3 reps' })).toHaveValue('6');
  await waitFor(async () => expect((await saved()).exercises[0].sets.map((s) => s.weightKg)).toEqual([80, 80, 85]));
});

it('edit, complete, add set copies previous, delete set; persisted immediately', async () => {
  const card = await startEmptyWith('Bench Press');
  expect(within(card).getByText('First time doing this exercise.')).toBeInTheDocument();
  const weight = within(card).getByRole('textbox', { name: 'Set 1 weight, kg' });
  await userEvent.clear(weight);
  await userEvent.type(weight, '62.5');
  await userEvent.click(within(card).getByRole('button', { name: 'Set 1 reps plus 1' }));
  await userEvent.click(within(card).getByRole('button', { name: 'Set 1 weight plus 2.5 kg' }));
  const done = within(card).getByRole('button', { name: 'Set 1 done' });
  await userEvent.click(done);
  expect(done).toHaveAttribute('aria-pressed', 'true');

  await userEvent.click(within(card).getByRole('button', { name: 'Add set to Bench Press' }));
  expect(within(card).getByRole('textbox', { name: 'Set 2 weight, kg' })).toHaveValue('65');
  expect(within(card).getByRole('textbox', { name: 'Set 2 reps' })).toHaveValue('1');
  await waitFor(async () =>
    expect((await saved()).exercises[0].sets.map(({ reps, weightKg, completed }) => ({ reps, weightKg, completed }))).toEqual([
      { reps: 1, weightKg: 65, completed: true },
      { reps: 1, weightKg: 65, completed: false },
    ]),
  );

  await userEvent.click(within(card).getByRole('button', { name: 'Delete set 2' }));
  expect(within(card).queryByRole('textbox', { name: 'Set 2 reps' })).not.toBeInTheDocument();
  await waitFor(async () => expect((await saved()).exercises[0].sets).toHaveLength(1));
});

it('reorders and removes exercises (with confirmation)', async () => {
  await startEmptyWith('Bench Press');
  await userEvent.click(screen.getByRole('button', { name: /Add exercise/ }));
  await userEvent.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Squat' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Move Squat up' }));
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Squat', 'Bench Press']);

  await userEvent.click(screen.getByRole('button', { name: 'Remove Squat' }));
  await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Remove exercise?' })).getByRole('button', { name: 'Remove' }));
  expect(screen.queryByRole('region', { name: 'Squat' })).not.toBeInTheDocument();
  await waitFor(async () => expect((await saved()).exercises.map((e) => e.exerciseId)).toEqual([BENCH]));
});

it('resumes the same session with logged sets after a restart (unmount/remount)', async () => {
  const card = await startEmptyWith('Bench Press');
  await userEvent.click(within(card).getByRole('button', { name: 'Set 1 done' }));
  const id = (await saved()).id;
  await waitFor(async () => expect((await saved()).exercises[0].sets[0].completed).toBe(true));
  cleanup(); // simulated app restart: unmount, then mount fresh from IndexedDB
  renderScreen();
  const again = await screen.findByRole('region', { name: 'Bench Press' });
  expect(within(again).getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
  expect((await saved()).id).toBe(id);
});

it('shows the stored name of a deleted custom exercise, not "Unknown exercise"', async () => {
  await db.exercises.put({ id: 'gone', name: 'Old Custom Lift', muscleGroup: 'chest', equipment: 'other', custom: true, deleted: true, updatedAt: '' } as never);
  await db.sessions.put({ id: 'a1', startedAt: new Date().toISOString(), exercises: [{ id: 'e1', exerciseId: 'gone', sets: [] }], updatedAt: '' });
  renderScreen();
  expect(await screen.findByRole('region', { name: 'Old Custom Lift' })).toBeInTheDocument();
  expect(screen.queryByText('Unknown exercise')).not.toBeInTheDocument();
});

it('finish saves to history and offers save-as-template for an empty start', async () => {
  const card = await startEmptyWith('Bench Press');
  await userEvent.click(within(card).getByRole('button', { name: 'Set 1 done' }));
  await userEvent.click(screen.getByRole('button', { name: 'Finish' }));
  await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Finish workout?' })).getByRole('button', { name: 'Finish' }));

  expect(await screen.findByRole('heading', { name: 'Workout saved' })).toBeInTheDocument();
  expect(screen.getByText('Completed sets: 1 of 1')).toBeInTheDocument();
  const [done] = await listFinishedSessions();
  expect(done.endedAt).toBeTruthy();
  expect(await getActiveSession()).toBeUndefined();

  await userEvent.click(screen.getByRole('button', { name: 'Save as template' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Please enter a name.');
  await userEvent.type(screen.getByRole('textbox', { name: 'Template name' }), 'Bench day');
  await userEvent.click(screen.getByRole('button', { name: 'Save as template' }));
  expect(await screen.findByText('Template “Bench day” saved.')).toBeInTheDocument();
  expect((await listTemplates()).map((t) => [t.name, t.exercises])).toEqual([['Bench day', [{ exerciseId: BENCH, plannedSets: 1 }]]]);

  await userEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(await screen.findByRole('button', { name: /Start empty workout/ })).toBeInTheDocument();
});

it('a workout started from a template does not offer save-as-template', async () => {
  await saveTemplate({ name: 'Push', exercises: [{ exerciseId: BENCH, plannedSets: 2, targetReps: 5, targetWeightKg: 100 }] });
  renderScreen();
  await userEvent.click(await screen.findByRole('button', { name: 'Start workout from Push' }));
  const card = await screen.findByRole('region', { name: 'Bench Press' });
  expect(within(card).getByRole('textbox', { name: 'Set 2 weight, kg' })).toHaveValue('100');
  await userEvent.click(screen.getByRole('button', { name: 'Finish' }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Finish' }));
  expect(await screen.findByRole('heading', { name: 'Workout saved' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save as template' })).not.toBeInTheDocument();
});

it('discard asks for confirmation (cancel keeps it, confirm removes it)', async () => {
  await startEmptyWith('Bench Press');
  await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
  await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Discard workout?' })).getByRole('button', { name: 'Cancel' }));
  expect(await getActiveSession()).toBeDefined();
  await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Discard' }));
  expect(await screen.findByText('Workout discarded.')).toBeInTheDocument();
  expect(await getActiveSession()).toBeUndefined();
  expect(await listFinishedSessions()).toEqual([]);
});

it('shows a new-best badge (text, not colour) when a completed set beats history', async () => {
  await history();
  const card = await startEmptyWith('Bench Press');
  await userEvent.click(within(card).getByRole('button', { name: 'Set 1 done' }));
  expect(within(card).queryByText(/New best/)).not.toBeInTheDocument();
  await userEvent.click(within(card).getByRole('button', { name: 'Set 3 weight plus 2.5 kg' }));
  await userEvent.click(within(card).getByRole('button', { name: 'Set 3 done' }));
  expect(within(card).getByText('New best: weight, estimated 1RM')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Bench Press: new best weight, estimated 1RM!');
});

it('weight typed in lb is stored in kg', async () => {
  await saveSettings({ unit: 'lb', restTimerSeconds: null });
  const card = await startEmptyWith('Bench Press');
  const weight = within(card).getByRole('textbox', { name: 'Set 1 weight, lb' });
  await userEvent.clear(weight);
  await userEvent.type(weight, '100');
  await userEvent.click(within(card).getByRole('button', { name: 'Set 1 weight plus 5 lb' }));
  expect(weight).toHaveValue('105');
  await waitFor(async () => expect((await saved()).exercises[0].sets[0].weightKg).toBeCloseTo(105 * KG_PER_LB, 6));
});

it('rest timer appears after completing a set and counts down', async () => {
  await saveSettings({ unit: 'kg', restTimerSeconds: 60 });
  const card = await startEmptyWith('Bench Press');
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  fireEvent.click(within(card).getByRole('button', { name: 'Set 1 done' }));
  expect(screen.getByRole('timer')).toHaveTextContent('Rest: 1:00 left');
  act(() => vi.advanceTimersByTime(10_000));
  expect(screen.getByRole('timer')).toHaveTextContent('Rest: 0:50 left');
  fireEvent.click(screen.getByRole('button', { name: /add 15 seconds/ }));
  expect(screen.getByRole('timer')).toHaveTextContent('Rest: 1:05 left');
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  act(() => vi.advanceTimersByTime(10_000));
  expect(screen.getByRole('timer')).toHaveTextContent('Rest: 1:05 left');
  fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
  act(() => vi.advanceTimersByTime(66_000));
  expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Rest over. Next set!');
});
