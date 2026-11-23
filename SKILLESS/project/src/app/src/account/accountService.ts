/**
 * Optional account + sync session (FR-31, FR-32, FR-35, NFR-12, NFR-20, NFR-22, NFR-31).
 *
 * The app works fully without an account. Signing in stores the bearer token (secure storage),
 * uploads all local data on the first sign-in of this device (so nothing recorded offline is lost)
 * and pulls the server data, then keeps syncing automatically. A 401 from any authenticated call
 * (expired or revoked session) signs the device out but keeps the local data.
 */
import { markAllDirty, type SyncDataset, type ClientSyncState } from '@workout/core';
import type { AppStore } from '@/store';
import {
  ApiClient,
  ApiError,
  type AuthResult,
  type JsonExport,
  type PublicUser,
  type SessionStorage,
  type SocialProvider,
  type StoredSession,
} from '@/api';
import { SyncEngine, startAutoSync, type AutoSyncOptions, type SyncStatus } from '@/sync';

export type AccountStatus = 'loading' | 'signedOut' | 'signedIn';

export interface AccountSnapshot {
  status: AccountStatus;
  user?: PublicUser;
  /** Shown once after the server ended the session (NFR-22). */
  notice?: 'sessionExpired';
  sync: SyncStatus;
}

/** Returns an ID token from the platform's Apple / Google sign-in (needs native modules + store setup). */
export type IdTokenProvider = () => Promise<string>;

export interface AccountServiceOptions {
  store: AppStore;
  api: ApiClient | ((hooks: { getToken: () => string | null; onUnauthorized: () => void }) => ApiClient);
  sessionStorage: SessionStorage;
  socialProviders?: Partial<Record<SocialProvider, IdTokenProvider>>;
  /** Automatic sync settings; `false` disables automatic sync (manual "Sync now" only). */
  autoSync?: Omit<AutoSyncOptions, 'engine' | 'store'> | false;
  maxChanges?: number;
}

const IDLE_SYNC: SyncStatus = { phase: 'idle', conflicts: 0, rejected: 0 };

export class AccountService {
  readonly api: ApiClient;
  private session: StoredSession | null = null;
  private snapshot: AccountSnapshot = { status: 'loading', sync: IDLE_SYNC };
  private listeners = new Set<() => void>();
  private engine: SyncEngine | null = null;
  private stopAuto: (() => void) | null = null;
  private unsubEngine: (() => void) | null = null;

  constructor(private readonly opts: AccountServiceOptions) {
    this.api =
      typeof opts.api === 'function'
        ? opts.api({ getToken: () => this.session?.token ?? null, onUnauthorized: () => void this.handleUnauthorized() })
        : opts.api;
  }

  // --- observable state ---
  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getSnapshot = (): AccountSnapshot => this.snapshot;
  private update(patch: Partial<AccountSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }

  get token(): string | null {
    return this.session?.token ?? null;
  }

  hasSocialProvider(p: SocialProvider): boolean {
    return typeof this.opts.socialProviders?.[p] === 'function';
  }

  /** Loads a stored session (app start). */
  async init(): Promise<void> {
    let stored: StoredSession | null = null;
    try {
      stored = await this.opts.sessionStorage.load();
    } catch {
      stored = null;
    }
    if (stored) {
      this.session = stored;
      this.update({ status: 'signedIn', user: stored.user });
      this.startSync();
    } else {
      this.update({ status: 'signedOut', user: undefined });
    }
  }

  dispose() {
    this.stopSync();
    this.listeners.clear();
  }

  // --- auth ---
  async signIn(email: string, password: string): Promise<void> {
    await this.onAuthenticated(await this.api.login(email.trim(), password));
  }
  async register(email: string, password: string): Promise<void> {
    await this.onAuthenticated(await this.api.register(email.trim(), password));
  }
  async socialSignIn(provider: SocialProvider): Promise<void> {
    const getIdToken = this.opts.socialProviders?.[provider];
    if (!getIdToken) throw new ApiError('unknown', 0, `${provider} sign-in is not available`);
    const idToken = await getIdToken();
    await this.onAuthenticated(await this.api.socialSignIn(provider, idToken));
  }
  requestPasswordReset(email: string): Promise<void> {
    return this.api.forgotPassword(email.trim());
  }
  resetPassword(token: string, newPassword: string): Promise<void> {
    return this.api.resetPassword(token.trim(), newPassword);
  }
  changePassword(currentPassword: string, newPassword: string): Promise<{ revokedSessions: number }> {
    return this.api.changePassword(currentPassword, newPassword);
  }

  private async onAuthenticated(res: AuthResult): Promise<void> {
    const { store } = this.opts;
    const lastAccountId = await this.opts.sessionStorage.loadLastAccountId().catch(() => null);
    const s = store.getState();
    if (s.status === 'ready' && lastAccountId !== res.user.id) {
      // First sign-in with this account on this device: upload everything recorded so far (FR-31)
      // and pull the account's data from the start (NFR-31). Sync positions of another account
      // do not apply here, so they are reset.
      s.actions.applySyncResult({ dataset: s.data, state: resetForNewAccount(s.data, s.sync) });
    }
    const session: StoredSession = { token: res.token, user: res.user, expiresAt: res.expiresAt };
    this.session = session;
    await this.opts.sessionStorage.save(session);
    await this.opts.sessionStorage.saveLastAccountId(res.user.id).catch(() => undefined);
    this.update({ status: 'signedIn', user: res.user, notice: undefined });
    this.startSync();
  }

  /** Signs out this device. Pending local changes are pushed first when possible; local data stays. */
  async signOut(): Promise<void> {
    if (this.engine && Object.keys(this.opts.store.getState().sync.dirty).length > 0) {
      await this.engine.syncNow().catch(() => undefined);
    }
    try {
      await this.api.logout();
    } catch {
      // offline or already revoked: the local sign-out still happens
    }
    await this.endSession();
  }

  /** Revokes every session of the account (all devices), then signs out here. */
  async signOutAll(): Promise<void> {
    await this.api.logoutAll();
    await this.endSession();
  }

  /**
   * FR-35 / TR-9: deletes the account and all server data, then the data on this device.
   * `password` for accounts with a password; otherwise the typed word DELETE.
   */
  async deleteAccount(confirmation: { password: string } | { confirm: 'DELETE' }): Promise<void> {
    await this.api.deleteAccount(confirmation);
    this.stopSync();
    await this.opts.store.getState().actions.clearAllData();
    await this.opts.sessionStorage.saveLastAccountId(null).catch(() => undefined);
    await this.endSession();
  }

  /** Removes all data on this device (signed-out users; NFR-24). */
  async deleteLocalData(): Promise<void> {
    await this.opts.store.getState().actions.clearAllData();
    await this.opts.sessionStorage.saveLastAccountId(null).catch(() => undefined);
  }

  exportServerJson(): Promise<JsonExport> {
    return this.api.exportJson();
  }

  syncNow() {
    if (!this.engine) return Promise.resolve(undefined);
    return this.engine.syncNow();
  }

  clearNotice() {
    if (this.snapshot.notice) this.update({ notice: undefined });
  }

  private async handleUnauthorized(): Promise<void> {
    if (!this.session) return;
    await this.endSession();
    this.update({ notice: 'sessionExpired' });
  }

  private async endSession() {
    this.stopSync();
    this.session = null;
    await this.opts.sessionStorage.clear().catch(() => undefined);
    this.update({ status: 'signedOut', user: undefined, sync: IDLE_SYNC });
  }

  // --- sync wiring ---
  private startSync() {
    this.stopSync();
    const engine = new SyncEngine({ store: this.opts.store, api: this.api, maxChanges: this.opts.maxChanges });
    this.engine = engine;
    this.unsubEngine = engine.subscribe(() => this.update({ sync: engine.status }));
    if (this.opts.autoSync !== false) {
      this.stopAuto = startAutoSync({ ...(this.opts.autoSync ?? {}), engine, store: this.opts.store });
    }
  }

  private stopSync() {
    this.stopAuto?.();
    this.stopAuto = null;
    this.unsubEngine?.();
    this.unsubEngine = null;
    this.engine?.dispose();
    this.engine = null;
  }
}

/** Sync state for a device that starts syncing with an account: everything dirty, from seq 0. */
export function resetForNewAccount(data: SyncDataset, sync: ClientSyncState): ClientSyncState {
  return { ...markAllDirty(data, sync), cursor: 0, baseSeqs: {} };
}
