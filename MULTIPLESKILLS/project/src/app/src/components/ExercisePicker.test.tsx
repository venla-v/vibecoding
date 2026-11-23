import 'fake-indexeddb/auto';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { resetDb } from '../data/db';
import { ensureSeeded } from '../data/exerciseLibrary';
import { listExercises } from '../data/repo';
import ExercisePicker from './ExercisePicker';

beforeEach(async () => {
  await resetDb();
  await ensureSeeded();
});

const list = () => screen.getByRole('dialog', { name: 'Choose exercise' });

it('searches by name and filters by muscle group', async () => {
  render(<ExercisePicker onPick={() => {}} onClose={() => {}} />);
  await screen.findByRole('button', { name: 'Bench Press' });
  expect(screen.getByRole('searchbox', { name: 'Search exercises' })).toHaveFocus();

  await userEvent.type(screen.getByRole('searchbox'), 'curl');
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Bench Press' })).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Barbell Curl' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Biceps' })).toBeInTheDocument();

  await userEvent.clear(screen.getByRole('searchbox'));
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filter by muscle group' }), 'back');
  await screen.findByRole('button', { name: 'Deadlift' });
  expect(within(list()).queryByRole('button', { name: 'Bench Press' })).not.toBeInTheDocument();
  expect(within(list()).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Back']);
});

it('picks an exercise and closes when not multiple', async () => {
  const onPick = vi.fn();
  const onClose = vi.fn();
  render(<ExercisePicker onPick={onPick} onClose={onClose} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Deadlift' }));
  expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'Deadlift' }));
  expect(onClose).toHaveBeenCalledOnce();
});

it('Escape closes', async () => {
  const onClose = vi.fn();
  render(<ExercisePicker onPick={() => {}} onClose={onClose} />);
  await screen.findByRole('button', { name: 'Deadlift' });
  await userEvent.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledOnce();
});

it('adds a custom exercise and shows a translated error for duplicates', async () => {
  const onPick = vi.fn();
  render(<ExercisePicker onPick={onPick} onClose={() => {}} multiple />);
  await userEvent.click(await screen.findByRole('button', { name: /New custom exercise/ }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Exercise name' }), 'bench press');
  await userEvent.click(screen.getByRole('button', { name: 'Add exercise' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('An exercise with this name already exists.');

  const name = screen.getByRole('textbox', { name: 'Exercise name' });
  await userEvent.clear(name);
  await userEvent.type(name, 'Zercher Squat');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Muscle group' }), 'legs');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Equipment' }), 'barbell');
  await userEvent.click(screen.getByRole('button', { name: 'Add exercise' }));

  await waitFor(() => expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'Zercher Squat', custom: true })));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect((await listExercises({ search: 'zercher' }))[0]).toMatchObject({ muscleGroup: 'legs', equipment: 'barbell' });
  expect(await screen.findByRole('button', { name: /Zercher Squat/ })).toBeInTheDocument();
});
