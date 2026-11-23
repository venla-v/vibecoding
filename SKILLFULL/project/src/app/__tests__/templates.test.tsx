import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppRoot } from '../src/App';
import { t } from '../src/i18n';
import { createTestDatabase } from './testDb';

/** Confirm every destructive Alert by pressing its destructive button. */
function mockConfirm() {
  return jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
    buttons?.find((b) => b.style === 'destructive')?.onPress?.();
  });
}

async function openTemplatesTab(db = createTestDatabase()) {
  await render(<AppRoot database={db} />);
  await fireEvent.press(await screen.findByLabelText(t('tabs.templates')));
  await screen.findByTestId('screen-templates');
  return db;
}

async function pickExercise(name: string) {
  await fireEvent.press(await screen.findByTestId('template-add-exercise'));
  await fireEvent.changeText(await screen.findByTestId('picker-search'), name);
  await fireEvent.press(screen.getByLabelText(t('picker.choose', { name })));
  await screen.findByTestId('screen-template-editor');
}

afterEach(() => jest.restoreAllMocks());

describe('TemplatesScreen / TemplateEditorScreen (FR-3 – FR-7)', () => {
  it('shows a guiding empty state and rejects an empty name (NFR-3)', async () => {
    const db = await openTemplatesTab();
    expect(screen.getByText(t('templates.empty'))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('templates-create'));
    expect(screen.getByText(t('templates.errorNameRequired'))).toBeTruthy();
    expect(db.templates.list()).toHaveLength(0);
  });

  it('creates a template, adds two exercises, reorders, sets planned sets and a lb target stored as kg', async () => {
    const db = createTestDatabase();
    db.settings.update({ unit: 'lb' });
    await openTemplatesTab(db);

    await fireEvent.changeText(screen.getByTestId('templates-new-name'), 'Push day');
    await fireEvent.press(screen.getByTestId('templates-create'));
    await screen.findByTestId('screen-template-editor');
    const tpl = db.templates.list()[0]!;
    expect(tpl.name).toBe('Push day');

    await pickExercise('Bench Press');
    await pickExercise('Overhead Press');
    let items = db.templates.get(tpl.id)!.exercises;
    expect(items.map((te) => db.exercises.getById(te.exerciseId)!.name)).toEqual(['Bench Press', 'Overhead Press']);

    // Reorder: move Overhead Press up (accessible label includes the exercise name).
    expect(screen.getByLabelText(t('templateEditor.moveUpLabel', { name: 'Bench Press' }))).toBeDisabled();
    await fireEvent.press(screen.getByLabelText(t('templateEditor.moveUpLabel', { name: 'Overhead Press' })));
    items = db.templates.get(tpl.id)!.exercises;
    expect(items.map((te) => db.exercises.getById(te.exerciseId)!.name)).toEqual(['Overhead Press', 'Bench Press']);

    const bench = items[1]!;
    // Planned sets: default 3, +1 → 4.
    await fireEvent.press(screen.getByLabelText(t('common.increase', { label: t('templateEditor.plannedSetsLabel', { name: 'Bench Press' }) })));
    // Target reps and weight (225 lb → 102.058 kg).
    const reps = screen.getByLabelText(t('templateEditor.targetRepsLabel', { name: 'Bench Press' }));
    await fireEvent.changeText(reps, '8');
    await fireEvent(reps, 'blur');
    const weight = screen.getByLabelText(t('templateEditor.targetWeightLabel', { name: 'Bench Press', unit: 'lb' }));
    await fireEvent.changeText(weight, '225');
    await fireEvent(weight, 'blur');

    let stored = db.templates.get(tpl.id)!.exercises.find((te) => te.id === bench.id)!;
    expect(stored.plannedSets).toBe(4);
    expect(stored.targetReps).toBe(8);
    expect(stored.targetWeightKg).toBeCloseTo(102.058, 3);
    expect(screen.getByLabelText(t('templateEditor.targetWeightLabel', { name: 'Bench Press', unit: 'lb' })).props.value).toBe('225');

    // Invalid input is rejected, clearing removes the target.
    await fireEvent.changeText(weight, 'abc');
    await fireEvent(weight, 'blur');
    expect(screen.getByText(t('templateEditor.invalidNumber'))).toBeTruthy();
    await fireEvent.changeText(weight, '');
    await fireEvent(weight, 'blur');
    stored = db.templates.get(tpl.id)!.exercises.find((te) => te.id === bench.id)!;
    expect(stored.targetWeightKg).toBeNull();

    // Rename persists.
    const nameInput = screen.getByTestId('template-name');
    await fireEvent.changeText(nameInput, 'Push A');
    await fireEvent(nameInput, 'blur');
    expect(db.templates.get(tpl.id)!.name).toBe('Push A');

    // Remove (confirmed).
    const alert = mockConfirm();
    await fireEvent.press(screen.getByLabelText(t('templateEditor.removeLabel', { name: 'Overhead Press' })));
    expect(alert).toHaveBeenCalled();
    expect(db.templates.get(tpl.id)!.exercises.map((te) => te.id)).toEqual([bench.id]);
  });

  it('lists templates with exercise counts, duplicates and deletes with confirmation (FR-6, NFR-5)', async () => {
    const db = createTestDatabase();
    const bench = db.exercises.search('Bench Press')[0]!;
    const squat = db.exercises.search('Squat')[0]!;
    const tpl = db.templates.create('Legs', [bench.id, squat.id]);
    await openTemplatesTab(db);
    expect(screen.getByText('Legs')).toBeTruthy();
    expect(screen.getByText(t('templates.exerciseCount', { count: 2 }))).toBeTruthy();

    await fireEvent.press(screen.getByLabelText(t('templates.duplicateLabel', { name: 'Legs' })));
    expect(db.templates.list().map((x) => x.name)).toEqual(['Legs', 'Legs (copy)']);
    expect(await screen.findByText('Legs (copy)')).toBeTruthy();

    // Cancelled delete keeps the template.
    const cancel = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await fireEvent.press(screen.getByLabelText(t('templates.deleteLabel', { name: 'Legs' })));
    expect(cancel).toHaveBeenCalled();
    expect(db.templates.list()).toHaveLength(2);
    cancel.mockRestore();

    mockConfirm();
    await fireEvent.press(screen.getByLabelText(t('templates.deleteLabel', { name: 'Legs' })));
    expect(db.templates.list().map((x) => x.id)).not.toContain(tpl.id);
    expect(screen.queryByTestId(`template-${tpl.id}`)).toBeNull();
  });

  it('starts a workout from a template and navigates to the active workout (FR-7)', async () => {
    const db = createTestDatabase();
    const bench = db.exercises.search('Bench Press')[0]!;
    const tpl = db.templates.create('Push', [bench.id]);
    await openTemplatesTab(db);
    await fireEvent.press(screen.getByLabelText(t('templates.startLabel', { name: 'Push' })));
    expect(await screen.findByTestId('screen-active-workout')).toBeTruthy();
    const active = db.workouts.getActive()!;
    expect(active.templateId).toBe(tpl.id);
    expect(active.exercises).toHaveLength(1);
  });

  it('offers to resume when a workout is already in progress', async () => {
    const db = createTestDatabase();
    const existing = db.workouts.startEmpty();
    db.templates.create('Push');
    await openTemplatesTab(db);
    await fireEvent.press(screen.getByLabelText(t('templates.startLabel', { name: 'Push' })));
    expect(screen.getByText(t('templates.activeExists'))).toBeTruthy();
    expect(db.workouts.getActive()!.id).toBe(existing.id);
    await fireEvent.press(screen.getByTestId('templates-resume'));
    expect(await screen.findByTestId('screen-active-workout')).toBeTruthy();
  });
});
