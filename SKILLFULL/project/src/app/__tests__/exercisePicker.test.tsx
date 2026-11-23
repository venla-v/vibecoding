import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { AppRoot } from '../src/App';
import { t } from '../src/i18n';
import { DatabaseProvider } from '../src/db/DatabaseProvider';
import { ExercisePickerScreen } from '../src/screens/ExercisePickerScreen';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { createTestDatabase } from './testDb';

/** Opens the picker in library mode via a template editor (the picker is a stack screen). */
async function openPickerForNewTemplate(db = createTestDatabase()) {
  const tpl = db.templates.create('Push');
  await render(<AppRoot database={db} />);
  await fireEvent.press(await screen.findByLabelText(t('tabs.templates')));
  await fireEvent.press(await screen.findByTestId(`template-edit-${tpl.id}`));
  await fireEvent.press(await screen.findByTestId('template-add-exercise'));
  await screen.findByTestId('screen-exercise-picker');
  return { db, tpl };
}

function listNames(): string[] {
  const list = screen.getByTestId('picker-list');
  return within(list)
    .queryAllByRole('button')
    .map((n) => String(n.props.accessibilityLabel));
}

describe('ExercisePickerScreen (FR-1, FR-2)', () => {
  it('search by name and muscle-group filter narrow the list', async () => {
    await openPickerForNewTemplate();
    const all = listNames();
    expect(all.length).toBeGreaterThan(20);

    await fireEvent.changeText(screen.getByTestId('picker-search'), 'curl');
    const curls = listNames();
    expect(curls.length).toBeGreaterThan(0);
    expect(curls.length).toBeLessThan(all.length);
    for (const label of curls) expect(label.toLowerCase()).toContain('curl');

    await fireEvent.changeText(screen.getByTestId('picker-search'), '');
    await fireEvent.press(screen.getByLabelText(t('picker.filterChip', { group: t('muscle.chest') })));
    const chest = listNames();
    expect(chest).toContain(t('picker.choose', { name: 'Bench Press' }));
    expect(chest).not.toContain(t('picker.choose', { name: 'Deadlift' }));
    // Muscle group shown as readable text, no raw ids.
    expect(screen.getAllByText(/Chest/).length).toBeGreaterThan(0);

    await fireEvent.changeText(screen.getByTestId('picker-search'), 'zzzz');
    expect(screen.getByText(t('picker.noResults'))).toBeTruthy();
  });

  it('creates a custom exercise, lists it and rejects duplicates and empty names', async () => {
    const { db } = await openPickerForNewTemplate();
    await fireEvent.press(screen.getByTestId('picker-toggle-custom'));
    await fireEvent.press(screen.getByTestId('picker-custom-save'));
    expect(screen.getByText(t('picker.errorNameRequired'))).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('picker-custom-name'), 'Landmine Press');
    await fireEvent.press(screen.getByTestId('picker-custom-muscle-shoulders'));
    await fireEvent.press(screen.getByTestId('picker-custom-equipment-barbell'));
    await fireEvent.press(screen.getByTestId('picker-custom-save'));

    const custom = db.exercises.listCustom();
    expect(custom).toHaveLength(1);
    expect(custom[0]).toMatchObject({ name: 'Landmine Press', muscleGroup: 'shoulders', equipment: 'barbell', isBuiltIn: false });
    expect(listNames()).toContain(t('picker.choose', { name: 'Landmine Press' }));

    // Duplicate (case-insensitive, also against built-ins).
    await fireEvent.press(screen.getByTestId('picker-toggle-custom'));
    await fireEvent.changeText(screen.getByTestId('picker-custom-name'), 'bench press');
    await fireEvent.press(screen.getByTestId('picker-custom-save'));
    expect(screen.getByText(t('picker.errorDuplicate', { name: 'bench press' }))).toBeTruthy();
    expect(db.exercises.listCustom()).toHaveLength(1);
  });

  it("with purpose 'workout' one tap adds the exercise to the active workout and goes back", async () => {
    const db = createTestDatabase();
    const session = db.workouts.startEmpty();
    const goBack = jest.fn();
    const navigation = { goBack, canGoBack: () => true } as never;
    await render(
      <ThemeProvider>
        <DatabaseProvider database={db}>
          <ExercisePickerScreen navigation={navigation} route={{ key: 'p', name: 'ExercisePicker', params: { purpose: 'workout' } } as never} />
        </DatabaseProvider>
      </ThemeProvider>,
    );
    await fireEvent.changeText(screen.getByTestId('picker-search'), 'Bench Press');
    await fireEvent.press(screen.getByLabelText(t('picker.choose', { name: 'Bench Press' })));
    const ses = db.workouts.listSessionExercises(session.id);
    expect(ses).toHaveLength(1);
    expect(db.exercises.getById(ses[0]!.exerciseId)?.name).toBe('Bench Press');
    expect(goBack).toHaveBeenCalledTimes(1);
  });
});
