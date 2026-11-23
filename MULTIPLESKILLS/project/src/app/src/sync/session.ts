import { db } from '../data/db';
import { useLiveQuery } from '../data/hooks';
import { getMeta, queueAllForSync, setMeta, wipeLocalData } from '../data/repo';
import { api } from './api';
import { ACCOUNT_KEY, CURSOR_KEY, STATE_KEY, patchSyncState, syncNow, type StoredAccount, type SyncState } from './syncEngine';

export type AccountView =
  | ({ status: 'signedOut' } & SyncState)
  | ({ status: 'signedIn' | 'syncing'; email: string } & SyncState);

/** Live account + sync state from Dexie meta. undefined while loading. */
export function useAccount(): AccountView | undefined {
  return useLiveQuery(async () => {
    const account = await getMeta<StoredAccount>(ACCOUNT_KEY);
    const state = (await getMeta<SyncState>(STATE_KEY)) ?? {};
    if (!account) return { ...state, status: 'signedOut' as const };
    return { ...state, status: state.syncing ? ('syncing' as const) : ('signedIn' as const), email: account.email };
  }, []);
}

async function token(): Promise<string> {
  const a = await getMeta<StoredAccount>(ACCOUNT_KEY);
  if (!a) throw new Error('not signed in');
  return a.token;
}

/**
 * Sign up or in, then do a full sync: every local row is queued, so data created before the account
 * existed is uploaded, and the account's data is pulled (cursor reset) and merged (NFR-31).
 */
export async function signIn(mode: 'register' | 'login', email: string, password: string): Promise<void> {
  const res = mode === 'register' ? await api.register(email, password) : await api.login(email, password);
  await db.meta.delete(CURSOR_KEY);
  await setMeta(STATE_KEY, {});
  await queueAllForSync();
  await setMeta(ACCOUNT_KEY, { token: res.token, email: res.user.email } satisfies StoredAccount);
  void syncNow();
}

/** Thrown when signing out with data removal while changes are not uploaded yet (would lose data). */
export class UnsyncedChangesError extends Error {}

export async function signOut(keepData: boolean): Promise<void> {
  const t = await token();
  if (!keepData) {
    await syncNow();
    if ((await db.outbox.count()) > 0) throw new UnsyncedChangesError('unsynced');
  }
  await api.logout(t).catch(() => undefined); // offline: the session still expires on the server
  if (keepData) await Promise.all([ACCOUNT_KEY, CURSOR_KEY, STATE_KEY].map((k) => db.meta.delete(k)));
  else await wipeLocalData();
}

export const changePassword = async (current: string, next: string) => api.changePassword(await token(), current, next);

/** FR-35: deletes the account and all server data, then everything on this device. */
export async function deleteAccount(password: string): Promise<void> {
  await api.deleteAccount(await token(), password);
  await wipeLocalData();
}

export const exportServerData = async () => api.exportAccount(await token());
export const requestPasswordReset = (email: string) => api.requestPasswordReset(email);
export const confirmPasswordReset = (code: string, newPassword: string) => api.confirmPasswordReset(code, newPassword);
export const dismissConflicts = () => patchSyncState({ conflicts: undefined });
