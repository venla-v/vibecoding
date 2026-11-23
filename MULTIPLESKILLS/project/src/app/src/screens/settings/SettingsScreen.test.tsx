import 'fake-indexeddb/auto';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { db, resetDb } from '../../data/db';
import { ensureSeeded } from '../../data/exerciseLibrary';
import { addBodyweight, getMeta, getSettings, listTemplates, saveTemplate, setMeta } from '../../data/repo';
import { ACCOUNT_KEY, syncNow } from '../../sync/syncEngine';
import SettingsScreen from './SettingsScreen';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  await resetDb();
  await ensureSeeded();
  fetchMock = vi.fn(async (url: string) =>
    url.endsWith('/sync') ? json({ cursor: 1, changes: [], conflicts: [] }) : new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const renderAt = (path = '/settings') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/settings/*" element={<SettingsScreen />} />
      </Routes>
    </MemoryRouter>,
  );

it('switches the weight unit and persists it', async () => {
  renderAt();
  const group = await screen.findByRole('group', { name: 'Weight unit' });
  await userEvent.click(within(group).getByRole('button', { name: 'lb' }));
  await waitFor(async () => expect((await getSettings()).unit).toBe('lb'));
  expect(within(group).getByRole('button', { name: 'lb' })).toHaveAttribute('aria-pressed', 'true');

  await userEvent.click(within(screen.getByRole('group', { name: 'Rest timer' })).getByRole('button', { name: 'Off' }));
  await waitFor(async () => expect((await getSettings()).restTimerSeconds).toBeNull());
});

it('validates the sign-up form before calling the server', async () => {
  renderAt();
  expect(await screen.findByText(/account is optional/)).toBeInTheDocument();
  const form = screen.getByRole('form', { name: 'Create account' });
  await userEvent.type(within(form).getByLabelText('Email'), 'not-an-email');
  await userEvent.type(within(form).getByLabelText('Password'), 'short');
  await userEvent.click(within(form).getByRole('button', { name: 'Create account' }));
  expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
  expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();

  await userEvent.click(within(form).getByRole('button', { name: 'Show password' }));
  expect(within(form).getByLabelText('Password')).toHaveAttribute('type', 'text');
});

it('signs up and shows the signed-in state', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith('/auth/register') ? json({ token: 'tok', user: { id: 'u', email: 'a@b.cd' } }, 201) : json({ cursor: 1, changes: [], conflicts: [] }));
  renderAt();
  const form = await screen.findByRole('form', { name: 'Create account' });
  await userEvent.type(within(form).getByLabelText('Email'), 'a@b.cd');
  await userEvent.type(within(form).getByLabelText('Password'), 'long enough');
  await userEvent.click(within(form).getByRole('button', { name: 'Create account' }));
  expect(await screen.findByText('Signed in as a@b.cd')).toBeInTheDocument();
  expect(await getMeta(ACCOUNT_KEY)).toEqual({ token: 'tok', email: 'a@b.cd' });
  expect(await syncNow()).toBe('ok'); // let the background sync started by sign-up finish before the DB is reset
});

it('shows a neutral message after requesting a password reset', async () => {
  fetchMock.mockResolvedValue(json({ ok: true }, 202));
  renderAt('/settings/forgot');
  await userEvent.type(screen.getByLabelText('Email'), 'a@b.cd');
  await userEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
  expect(await screen.findByText(/If an account exists for this email, we sent a reset code/)).toBeInTheDocument();
  expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/password-reset/request');
});

it('deletes the account after confirmation and wipes local data', async () => {
  await setMeta(ACCOUNT_KEY, { token: 'tok', email: 'a@b.cd' });
  await saveTemplate({ name: 'Push day', exercises: [] });
  renderAt();
  const form = await screen.findByRole('form', { name: 'Delete account' });
  await userEvent.type(within(form).getByLabelText('Password'), 'secret123');
  await userEvent.click(within(form).getByRole('button', { name: 'Delete account' }));

  const dialog = screen.getByRole('alertdialog', { name: 'Delete account permanently?' });
  expect(fetchMock).not.toHaveBeenCalledWith('/api/account', expect.anything());
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete account' }));

  expect(await screen.findByText('Your account and all its data have been deleted.')).toBeInTheDocument();
  const call = fetchMock.mock.calls.find((c) => c[0] === '/api/account')!;
  expect(call[1]).toMatchObject({ method: 'DELETE', body: JSON.stringify({ password: 'secret123' }) });
  expect(await listTemplates()).toEqual([]);
  expect(await getMeta(ACCOUNT_KEY)).toBeUndefined();
  expect(screen.getByRole('form', { name: 'Create account' })).toBeInTheDocument();
});

it('keeps data and shows an error when the delete password is wrong', async () => {
  await setMeta(ACCOUNT_KEY, { token: 'tok', email: 'a@b.cd' });
  await saveTemplate({ name: 'Push day', exercises: [] });
  fetchMock.mockResolvedValue(json({ error: 'password is wrong' }, 403));
  renderAt();
  const form = await screen.findByRole('form', { name: 'Delete account' });
  await userEvent.type(within(form).getByLabelText('Password'), 'wrong-pass');
  await userEvent.click(within(form).getByRole('button', { name: 'Delete account' }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete account' }));
  expect(await screen.findByText('The password is wrong.')).toBeInTheDocument();
  expect(await listTemplates()).toHaveLength(1);
});

it('exports workouts and bodyweight as CSV files', async () => {
  await addBodyweight('2026-11-01', 80);
  const files: { name: string; blob: Blob }[] = [];
  let blob: Blob | undefined;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => ((blob = b), 'blob:x'), revokeObjectURL: () => {} }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    files.push({ name: this.download, blob: blob! });
  });
  renderAt();
  await userEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
  await waitFor(() => expect(files.map((f) => f.name)).toEqual(['workouts.csv', 'bodyweight.csv']));
  expect((await files[0].blob.text()).split('\r\n')[0]).toMatch(/^date,workout_start,/);
  expect(await files[1].blob.text()).toMatch(/^date,.*\r\n2026-11-01,80/);
  click.mockRestore();
});

it('renders the privacy policy', async () => {
  renderAt('/settings/privacy');
  expect(screen.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeInTheDocument();
  expect(screen.getByText(/European Union/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Your rights' })).toBeInTheDocument();
  expect(screen.getByText(/not been reviewed by a lawyer/)).toBeInTheDocument();
});

it('sign out keeping data removes the session but not the data', async () => {
  await setMeta(ACCOUNT_KEY, { token: 'tok', email: 'a@b.cd' });
  await saveTemplate({ name: 'Push day', exercises: [] });
  renderAt();
  await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByText('You are signed out.')).toBeInTheDocument();
  expect(await getMeta(ACCOUNT_KEY)).toBeUndefined();
  expect(await listTemplates()).toHaveLength(1);
  expect(await db.outbox.count()).toBe(1);
});
