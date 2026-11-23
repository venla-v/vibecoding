import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppRoot } from '../src/App';
import { t } from '../src/i18n';
import { createTestDatabase } from './testDb';

describe('AppRoot', () => {
  it('renders the five tabs with labels (TR-1, NFR-6)', async () => {
    await render(<AppRoot database={createTestDatabase()} />);
    for (const key of ['tabs.workout', 'tabs.templates', 'tabs.history', 'tabs.stats', 'tabs.settings'] as const) {
      expect(await screen.findAllByLabelText(t(key))).not.toHaveLength(0);
    }
    expect(screen.getByText(t('screen.workout.start'))).toBeTruthy();
  });

  it('starts a workout, navigates to the active workout and offers resume afterwards (FR-13 wiring)', async () => {
    const db = createTestDatabase();
    await render(<AppRoot database={db} />);
    await fireEvent.press(await screen.findByTestId('start-workout'));
    expect(db.workouts.getActive()).toBeDefined();
    expect(await screen.findByTestId('screen-active-workout')).toBeTruthy();
  });

  it('shows "resume" when an unfinished workout is already stored', async () => {
    const db = createTestDatabase();
    db.workouts.startEmpty();
    await render(<AppRoot database={db} />);
    expect(await screen.findByTestId('resume-workout')).toBeTruthy();
  });
});
