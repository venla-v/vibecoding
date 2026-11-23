import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { fixedClock, setClock, type GymDatabase } from '@gym/core';
import { AppRoot } from '../src/App';
import { t } from '../src/i18n';
import { createTestDatabase } from './testDb';

const NOW = new Date(2026, 10, 18, 12, 0).getTime();

async function openBodyweight(db: GymDatabase) {
  setClock(fixedClock(NOW));
  await render(<AppRoot database={db} />);
  const tabs = await screen.findAllByLabelText(t('tabs.stats'));
  await fireEvent.press(tabs[0]!);
  await fireEvent.press(await screen.findByTestId('stats-bodyweight-link'));
  return screen.findByTestId('screen-bodyweight');
}

const chartLabel = () => screen.getByTestId('chart-bodyweight').props.accessibilityLabel as string;

afterEach(() => {
  setClock();
  jest.restoreAllMocks();
});

describe('Bodyweight (FR-26)', () => {
  it('shows empty states without entries', async () => {
    await openBodyweight(createTestDatabase());
    expect(screen.getByTestId('bodyweight-empty')).toHaveTextContent(t('bodyweight.empty'));
    expect(screen.getByTestId('chart-bodyweight-empty')).toHaveTextContent(t('bodyweight.chartEmpty'));
    expect(screen.getByTestId('bodyweight-date').props.value).toBe('2026-11-18');
  });

  it('adds entries (date defaults to today), lists newest first and updates the chart summary', async () => {
    const db = createTestDatabase();
    await openBodyweight(db);
    await fireEvent.changeText(screen.getByTestId('bodyweight-weight'), '80');
    await fireEvent.press(screen.getByTestId('bodyweight-submit'));
    await fireEvent.changeText(screen.getByTestId('bodyweight-date'), '2026-11-10');
    await fireEvent.changeText(screen.getByTestId('bodyweight-weight'), '81,5');
    await fireEvent.press(screen.getByTestId('bodyweight-submit'));

    const stored = db.bodyweight.list();
    expect(stored.map((e) => [e.date, e.weightKg])).toEqual([
      ['2026-11-10', 81.5],
      ['2026-11-18', 80],
    ]);
    const rows = screen.getAllByTestId(/^bodyweight-entry-/);
    expect(rows.map((r) => r.props.testID)).toEqual(stored.map((e) => `bodyweight-entry-${e.id}`).reverse());
    expect(chartLabel()).toBe('Bodyweight chart: latest 80 kg, lowest 80 kg, highest 81.5 kg; entries in this period: 2');
  });

  it('validates input', async () => {
    const db = createTestDatabase();
    await openBodyweight(db);
    await fireEvent.changeText(screen.getByTestId('bodyweight-date'), '2026-02-30');
    await fireEvent.changeText(screen.getByTestId('bodyweight-weight'), 'abc');
    await fireEvent.press(screen.getByTestId('bodyweight-submit'));
    expect(screen.getByText(t('bodyweight.errorDate'))).toBeTruthy();
    expect(screen.getByText(t('bodyweight.errorWeight'))).toBeTruthy();
    expect(db.bodyweight.list()).toHaveLength(0);
  });

  it('enters and shows weights in lb, stores kg', async () => {
    const db = createTestDatabase();
    db.settings.update({ unit: 'lb' });
    await openBodyweight(db);
    await fireEvent.changeText(screen.getByTestId('bodyweight-weight'), '176.4');
    await fireEvent.press(screen.getByTestId('bodyweight-submit'));
    expect(db.bodyweight.list()[0]!.weightKg).toBeCloseTo(80.01, 1);
    expect(chartLabel()).toContain('latest 176.4 lb');
  });

  it('edits and deletes (with confirmation) an entry', async () => {
    const db = createTestDatabase();
    const a = db.bodyweight.add('2026-11-01', 82);
    const b = db.bodyweight.add('2026-11-15', 81);
    await openBodyweight(db);
    expect(chartLabel()).toContain('latest 81 kg');

    await fireEvent.press(screen.getByTestId(`bodyweight-edit-${b.id}`));
    expect(screen.getByTestId('bodyweight-editing')).toBeTruthy();
    expect(screen.getByTestId('bodyweight-weight').props.value).toBe('81');
    await fireEvent.changeText(screen.getByTestId('bodyweight-weight'), '79.5');
    await fireEvent.press(screen.getByTestId('bodyweight-submit'));
    expect(db.bodyweight.list().find((e) => e.id === b.id)!.weightKg).toBe(79.5);
    expect(chartLabel()).toContain('latest 79.5 kg');
    expect(screen.queryByTestId('bodyweight-editing')).toBeNull();

    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await fireEvent.press(screen.getByTestId(`bodyweight-delete-${a.id}`));
    expect(db.bodyweight.list()).toHaveLength(2); // not yet confirmed (NFR-5)
    const confirm = alert.mock.calls[0]![2]!.find((x) => x.style === 'destructive')!;
    await act(async () => confirm.onPress!());
    expect(db.bodyweight.list().map((e) => e.id)).toEqual([b.id]);
    expect(screen.queryByTestId(`bodyweight-entry-${a.id}`)).toBeNull();
    expect(chartLabel()).toContain('entries in this period: 1');
  });

  it('applies the time range to the chart (FR-30)', async () => {
    const db = createTestDatabase();
    db.bodyweight.add('2025-01-10', 90);
    db.bodyweight.add('2026-11-15', 81);
    await openBodyweight(db);
    expect(chartLabel()).toContain('entries in this period: 1');
    await fireEvent.press(screen.getByTestId('bodyweight-range-all'));
    expect(chartLabel()).toContain('highest 90 kg; entries in this period: 2');
  });
});
