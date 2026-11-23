import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { formatWeight } from '@gym/core';
import { t } from '../src/i18n';
import { darkPalette, lightPalette } from '../src/theme/palettes';
import { harness, makeUser, openFromSettings, openSettings } from './accountHelpers';
import { createTestDatabase } from './testDb';

jest.mock('../src/export/shareFile', () => ({ shareExportFile: jest.fn(async () => 'shared') }));
import { shareExportFile } from '../src/export/shareFile';

async function settle(ms = 30) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

function backgroundOf(testID: string): string | undefined {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style)?.backgroundColor as string | undefined;
}

describe('Settings', () => {
  it('switching kg -> lb changes weights shown on other screens immediately (FR-33)', async () => {
    const db = createTestDatabase();
    db.bodyweight.add('2026-11-01', 80);
    const h = harness(db);
    await render(h.element);
    await openSettings();
    expect(screen.getByText(t('settings.unit.preview', { weight: formatWeight(100, 'kg') }))).toBeTruthy();

    await fireEvent.press(screen.getByTestId('settings-unit-lb'));
    expect(db.settings.get().unit).toBe('lb');
    expect(screen.getByText(t('settings.unit.preview', { weight: formatWeight(100, 'lb') }))).toBeTruthy();

    await fireEvent.press(screen.getByTestId('settings-bodyweight'));
    await screen.findByTestId('screen-bodyweight');
    expect(screen.getAllByText(new RegExp(formatWeight(80, 'lb').replace('.', '\\.'))).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(new RegExp(`${formatWeight(80, 'kg')}\\b`))).toHaveLength(0);
  });

  it('theme override applies to the whole app (NFR-4) and is stored', async () => {
    const db = createTestDatabase();
    const h = harness(db);
    await render(h.element);
    await openSettings();
    // jest's useColorScheme is light
    expect(backgroundOf('screen-settings')).toBe(lightPalette.background);
    await fireEvent.press(screen.getByTestId('settings-theme-dark'));
    expect(db.settings.get().theme).toBe('dark');
    expect(backgroundOf('screen-settings')).toBe(darkPalette.background);
    await fireEvent.press(screen.getByTestId('settings-theme-system'));
    expect(backgroundOf('screen-settings')).toBe(lightPalette.background);
  });

  it('applies a stored dark theme at startup', async () => {
    const db = createTestDatabase();
    db.settings.update({ theme: 'dark' });
    await render(harness(db).element);
    await openSettings();
    expect(backgroundOf('screen-settings')).toBe(darkPalette.background);
  });

  it('default rest timer can be changed and set to 0 (off)', async () => {
    const db = createTestDatabase();
    await render(harness(db).element);
    await openSettings();
    const field = screen.getByLabelText(t('settings.rest.label'));
    await fireEvent.changeText(field, '0');
    await fireEvent(field, 'endEditing', { nativeEvent: { text: '0' } });
    await fireEvent(field, 'blur');
    await waitFor(() => expect(db.settings.get().defaultRestSeconds).toBe(0));
    expect(screen.getByText(t('settings.rest.off'))).toBeTruthy();
  });

  it('shows the language selector with English', async () => {
    await render(harness(createTestDatabase()).element);
    await openSettings();
    expect(screen.getByTestId('settings-language-en')).toBeTruthy();
  });

  it('signed out: sync status says data is only on this device', async () => {
    await render(harness(createTestDatabase()).element);
    await openSettings();
    expect(screen.getByTestId('sync-status')).toHaveTextContent(t('sync.signedOut'));
    expect(screen.queryByTestId('sync-now')).toBeNull();
  });

  it('signed in: renders sync status, last sync, pending changes and Sync now works', async () => {
    const db = createTestDatabase();
    db.templates.create('A');
    const h = harness(db, { signedInAs: makeUser() });
    await render(h.element);
    await openSettings();
    await waitFor(() => expect(h.sync.push).toHaveBeenCalledTimes(1));
    await settle();
    expect(screen.getByTestId('sync-status')).toHaveTextContent(t('sync.state.idle'));
    expect(screen.getByTestId('sync-pending')).toHaveTextContent(t('sync.pending', { count: 0 }));
    expect(screen.getByTestId('sync-last').props.children).not.toBe(t('sync.never'));

    h.sync.pull.mockClear();
    await fireEvent.press(screen.getByTestId('sync-now'));
    await waitFor(() => expect(h.sync.pull).toHaveBeenCalled());
    await settle();
  });

  it('signed in, offline: status shows offline and the app keeps working (NFR-12)', async () => {
    const db = createTestDatabase();
    const h = harness(db, { signedInAs: makeUser() });
    h.sync.pull.mockRejectedValue(Object.assign(new Error('Network request failed'), { name: 'NetworkError' }));
    await render(h.element);
    await openSettings();
    await waitFor(() => expect(screen.getByTestId('sync-status')).toHaveTextContent(t('sync.state.offline')));
    await fireEvent.press(screen.getByTestId('settings-unit-lb'));
    expect(db.settings.get().unit).toBe('lb');
    await settle();
  });
});

describe('Sync conflicts (NFR-14)', () => {
  it('lists a conflict readably and dismisses it', async () => {
    const db = createTestDatabase();
    const tpl = db.templates.create('Push day');
    db.syncState.recordConflict({
      tableName: 'templates',
      recordId: tpl.id,
      source: 'pull',
      winner: 'local',
      losingRow: { ...tpl, name: 'Push day (phone)', updatedAt: tpl.updatedAt - 1000 },
      winningUpdatedAt: tpl.updatedAt,
    });
    await render(harness(db).element);
    await openFromSettings('settings-conflicts', 'screen-sync-conflicts');
    expect(screen.getByText(t('conflicts.recordNamed', { type: t('conflicts.table.templates'), name: 'Push day' }))).toBeTruthy();
    expect(
      screen.getByText(
        t('conflicts.change', { field: t('conflicts.field.name'), kept: 'Push day', replaced: 'Push day (phone)' }),
      ),
    ).toBeTruthy();
    expect(screen.getByText(new RegExp(t('conflicts.source.thisDevice')))).toBeTruthy();

    const [conflict] = db.syncState.listConflicts();
    await fireEvent.press(screen.getByTestId(`conflict-dismiss-${conflict!.id}`));
    expect(screen.getByTestId('conflicts-empty')).toBeTruthy();
    expect(db.syncState.listConflicts()).toHaveLength(0);
  });
});

describe('Export and privacy screens', () => {
  it('exports workouts and bodyweight as CSV via the share step (FR-34)', async () => {
    const db = createTestDatabase();
    db.bodyweight.add('2026-11-01', 80);
    await render(harness(db).element);
    await openFromSettings('settings-export', 'screen-export');
    await fireEvent.press(screen.getByTestId('export-bodyweight'));
    await waitFor(() => expect(shareExportFile).toHaveBeenCalled());
    const file = (shareExportFile as jest.Mock).mock.calls.at(-1)![0];
    expect(file.filename).toMatch(/^gym-bodyweight-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(file.content.split(/\r?\n/)[0]).toBe('date,weight,unit');
    expect(await screen.findByTestId('export-message')).toHaveTextContent(t('export.done.shared', { file: file.filename }));

    await fireEvent.press(screen.getByTestId('export-workouts'));
    await waitFor(() => expect((shareExportFile as jest.Mock).mock.calls.at(-1)![0].filename).toMatch(/^gym-workouts-/));
    expect(screen.queryByTestId('export-server')).toBeNull(); // only when signed in
  });

  it('signed in: offers the server JSON export', async () => {
    const h = harness(createTestDatabase(), { signedInAs: makeUser() });
    await render(h.element);
    await openFromSettings('settings-export', 'screen-export');
    await fireEvent.press(screen.getByTestId('export-server'));
    await waitFor(() => expect(h.backend.calls.some((c) => c.path === '/sync/export' && c.auth === 'Bearer access-0')).toBe(true));
    await waitFor(() => expect((shareExportFile as jest.Mock).mock.calls.at(-1)![0].mimeType).toBe('application/json'));
    await settle();
  });

  it('privacy policy renders all sections incl. no analytics and prediction disclaimer', async () => {
    await render(harness(createTestDatabase()).element);
    await openFromSettings('settings-privacy', 'screen-privacy');
    for (const id of ['device', 'account', 'health', 'purpose', 'storage', 'rights', 'tracking', 'prediction', 'contact']) {
      expect(screen.getByTestId(`privacy-${id}`)).toBeTruthy();
    }
    expect(screen.getByText(/no third-party analytics/)).toBeTruthy();
    expect(screen.getByText(/not training or medical advice/)).toBeTruthy();
    expect(screen.getByText(/European Union/)).toBeTruthy();
  });
});
