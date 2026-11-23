import 'fake-indexeddb/auto';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it } from 'vitest';
import { resetDb } from '../../data/db';
import { ensureSeeded } from '../../data/exerciseLibrary';
import { getActiveSession, listTemplates, saveSettings, saveTemplate, startSession } from '../../data/repo';
import { KG_PER_LB } from '../../domain';
import TemplatesScreen from './TemplatesScreen';

beforeEach(async () => {
  await resetDb();
  await ensureSeeded();
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/templates/*" element={<TemplatesScreen />} />
        <Route path="/workout" element={<h1>Workout page</h1>} />
      </Routes>
    </MemoryRouter>,
  );

async function pick(name: string) {
  await userEvent.click(screen.getByRole('button', { name: /Add exercise/ }));
  const dialog = screen.getByRole('dialog', { name: 'Choose exercise' });
  await userEvent.click(await within(dialog).findByRole('button', { name }));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
}

it('shows an empty state explaining how to start', async () => {
  renderAt('/templates');
  expect(await screen.findByText(/No templates yet/)).toBeInTheDocument();
});

it('creates a template with 2 exercises, reorders, sets planned sets and saves', async () => {
  renderAt('/templates');
  await userEvent.click(await screen.findByRole('link', { name: /New template/ }));

  // Name is required: inline error.
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByRole('textbox', { name: 'Template name' })).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByText('Please enter a name.')).toBeInTheDocument();

  await userEvent.type(screen.getByRole('textbox', { name: 'Template name' }), 'Push');
  await pick('Bench Press');
  await pick('Overhead Press');

  await userEvent.click(screen.getByRole('button', { name: 'Move Overhead Press up' }));
  expect(screen.getByText('Overhead Press moved to position 1.')).toHaveAttribute('role', 'status');
  await userEvent.click(screen.getByRole('button', { name: 'More sets for Bench Press' }));
  await userEvent.click(screen.getByRole('button', { name: 'Fewer sets for Overhead Press' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByRole('heading', { name: 'Push' })).toBeInTheDocument();
  expect(screen.getByText('2 exercises')).toBeInTheDocument();
  const [tpl] = await listTemplates();
  expect(tpl.exercises).toEqual([
    { exerciseId: 'builtin-overhead-press', plannedSets: 2 },
    { exerciseId: 'builtin-bench-press', plannedSets: 4 },
  ]);
});

it('remove takes an exercise out; planned sets stay within 1-10', async () => {
  renderAt('/templates/new');
  await userEvent.type(await screen.findByRole('textbox', { name: 'Template name' }), 'X');
  await pick('Deadlift');
  const fewer = screen.getByRole('button', { name: 'Fewer sets for Deadlift' });
  await userEvent.click(fewer);
  await userEvent.click(fewer);
  expect(fewer).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Remove Deadlift' }));
  expect(screen.queryByText('Deadlift')).not.toBeInTheDocument();
});

it('edit renames an existing template', async () => {
  const tpl = await saveTemplate({ name: 'Pull', exercises: [{ exerciseId: 'builtin-deadlift', plannedSets: 3 }] });
  renderAt('/templates');
  await userEvent.click(await screen.findByRole('link', { name: 'Edit Pull' }));
  const name = await screen.findByRole('textbox', { name: 'Template name' });
  expect(name).toHaveValue('Pull');
  expect(screen.getByRole('heading', { name: /Deadlift/ })).toBeInTheDocument();
  await userEvent.clear(name);
  await userEvent.type(name, 'Pull Day');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('heading', { name: 'Pull Day' })).toBeInTheDocument();
  expect((await listTemplates()).map((x) => [x.id, x.name])).toEqual([[tpl.id, 'Pull Day']]);
});

it('duplicate creates a "(copy)"', async () => {
  await saveTemplate({ name: 'Legs', exercises: [] });
  renderAt('/templates');
  await userEvent.click(await screen.findByRole('button', { name: 'Duplicate Legs' }));
  expect(await screen.findByRole('heading', { name: 'Legs (copy)' })).toBeInTheDocument();
});

it('delete asks for confirmation; cancel keeps it, confirm deletes', async () => {
  await saveTemplate({ name: 'Legs', exercises: [] });
  renderAt('/templates');
  await userEvent.click(await screen.findByRole('button', { name: 'Delete Legs' }));
  expect(screen.getByRole('alertdialog', { name: 'Delete template?' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Legs' })).toBeInTheDocument();
  expect(await listTemplates()).toHaveLength(1);

  await userEvent.click(screen.getByRole('button', { name: 'Delete Legs' }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Legs' })).not.toBeInTheDocument());
  expect(await listTemplates()).toHaveLength(0);
});

it('target weight entered in lb is stored in kg and shown back in lb', async () => {
  await saveSettings({ unit: 'lb', restTimerSeconds: 90 });
  renderAt('/templates/new');
  await userEvent.type(await screen.findByRole('textbox', { name: 'Template name' }), 'Lb');
  await pick('Deadlift');
  await userEvent.type(screen.getByRole('textbox', { name: 'Target weight in lb (optional): Deadlift' }), '225');
  await userEvent.type(screen.getByRole('textbox', { name: 'Target reps (optional): Deadlift' }), '5');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('heading', { name: 'Lb' });
  const [tpl] = await listTemplates();
  expect(tpl.exercises[0].targetReps).toBe(5);
  expect(tpl.exercises[0].targetWeightKg).toBeCloseTo(225 * KG_PER_LB, 6);

  await userEvent.click(screen.getByRole('link', { name: 'Edit Lb' }));
  expect(await screen.findByRole('textbox', { name: /Target weight in lb/ })).toHaveValue('225');
});

it('rejects invalid target numbers inline', async () => {
  renderAt('/templates/new');
  await userEvent.type(await screen.findByRole('textbox', { name: 'Template name' }), 'Bad');
  await pick('Deadlift');
  await userEvent.type(screen.getByRole('textbox', { name: /Target reps/ }), '-2');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Please fix the highlighted fields.');
  expect(screen.getByRole('textbox', { name: /Target reps/ })).toHaveAttribute('aria-invalid', 'true');
  expect(await listTemplates()).toHaveLength(0);
});

it('start workout creates a session and navigates; shows a message if one is active', async () => {
  const tpl = await saveTemplate({ name: 'Push', exercises: [{ exerciseId: 'builtin-bench-press', plannedSets: 3 }] });
  const { unmount } = renderAt('/templates');
  await userEvent.click(await screen.findByRole('button', { name: 'Start workout from Push' }));
  expect(await screen.findByRole('heading', { name: 'Workout page' })).toBeInTheDocument();
  expect((await getActiveSession())?.templateId).toBe(tpl.id);
  unmount();

  renderAt('/templates');
  await userEvent.click(await screen.findByRole('button', { name: 'Start workout from Push' }));
  expect(await screen.findByText(/A workout is already in progress/)).toBeInTheDocument();
  await expect(startSession(tpl.id)).rejects.toThrow('sessionActive');
});
