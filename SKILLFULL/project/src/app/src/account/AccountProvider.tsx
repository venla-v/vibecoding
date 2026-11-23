/**
 * Account + sync wiring (FR-31, FR-32, FR-35, NFR-12, NFR-14, NFR-20).
 *
 * - Holds the AuthApiClient (tokens in secure storage) and the signed-in user.
 * - Owns one AutoSync (core) over SyncClient + HttpSyncTransport. It runs only while signed in,
 *   is notified after every local DB write (DatabaseProvider change listener), reacts to
 *   connectivity changes (NetInfo) and syncs periodically. Sync runs in the background and never
 *   throws into the UI; its state is exposed as `syncStatus`.
 * - The app works fully without an account: signed out, nothing is sent anywhere.
 * - T-016: signing in to a different account than the one this device last synced with, while local
 *   data exists, asks first (wipe / keep and upload / cancel) and never uploads silently. Sign-out and
 *   local wipes first abort and await any in-flight sync so a late pull cannot resurrect data.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AuthApiClient,
  AutoSync,
  HttpSyncTransport,
  SyncClient,
  type AutoSyncOptions,
  type OAuthProvider,
  type PublicUser,
  type SyncStatus,
  type SyncTransport,
} from '@gym/core';
import { appConfig } from '../config';
import { chooseAccountSwitch as defaultChooseAccountSwitch, type AccountSwitchChoice } from '../utils/confirm';
import { useDatabase } from '../db/DatabaseProvider';
import { netInfoConnectivity, type ConnectivitySource } from './connectivity';
import { SecureTokenStore } from './SecureTokenStore';
import { createSecureStorage, type KeyValueStorage } from './secureStorage';

/** Remembers which account this device last synced with (account switch => re-upload local data). */
export const SYNC_ACCOUNT_KEY = 'gym.sync.accountId';

export interface AccountContextValue {
  /** False until the stored session has been loaded. */
  ready: boolean;
  user: PublicUser | null;
  signedIn: boolean;
  syncStatus: SyncStatus;
  /** Local changes not yet uploaded. */
  pendingChanges: number;
  /** Resolves true when signed in, false when the user cancelled the account-switch question. */
  register(email: string, password: string): Promise<boolean>;
  login(email: string, password: string): Promise<boolean>;
  /** `nonce`: the raw nonce bound to the ID token (see platformSignIn). */
  oauthSignIn(provider: OAuthProvider, idToken: string, nonce?: string): Promise<boolean>;
  requestPasswordReset(email: string): Promise<void>;
  confirmPasswordReset(token: string, newPassword: string): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  /** Sign out; local data stays on the device. */
  signOut(): Promise<void>;
  /** Delete the server account and data, then wipe all local data (FR-35). Throws on API errors. */
  deleteAccount(password?: string): Promise<void>;
  /** Sync now (no-op when signed out); never rejects. */
  syncNow(): Promise<void>;
  /** The server-side copy of all data as JSON (GET /sync/export). */
  fetchServerExport(): Promise<unknown>;
}

const AccountContext = createContext<AccountContextValue | null>(null);

export interface AccountProviderProps {
  children: React.ReactNode;
  /** Inject a client (tests); default: real backend from config with secure token storage. */
  authClient?: AuthApiClient;
  /** Inject a sync transport (tests); default: HTTP against the auth client's base URL. */
  syncTransport?: SyncTransport;
  /** Connectivity events; default NetInfo. */
  connectivity?: ConnectivitySource;
  /** Storage for small account bookkeeping (account id of the last sync). */
  storage?: KeyValueStorage;
  autoSyncOptions?: Omit<AutoSyncOptions, 'isEnabled' | 'lastSyncedAt'>;
  /** Asks what to do with local data when switching accounts (tests inject this). */
  chooseAccountSwitch?: () => Promise<AccountSwitchChoice>;
}

export function AccountProvider({
  children,
  authClient,
  syncTransport,
  connectivity = netInfoConnectivity,
  storage,
  autoSyncOptions,
  chooseAccountSwitch = defaultChooseAccountSwitch,
}: AccountProviderProps) {
  const { db, refresh, addChangeListener, version } = useDatabase();
  const signedInRef = useRef(false);
  const onExpiredRef = useRef<() => void>(() => {});
  const [user, setUser] = useState<PublicUser | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [ready, setReady] = useState(false);

  const [auth] = useState(
    () =>
      authClient ??
      new AuthApiClient({
        baseUrl: appConfig.apiBaseUrl,
        tokenStore: new SecureTokenStore(),
        onSessionExpired: () => onExpiredRef.current(),
      }),
  );
  const [kv] = useState(() => storage ?? createSecureStorage());

  const [{ autoSync, client }] = useState(() => {
    const transport =
      syncTransport ??
      new HttpSyncTransport({
        baseUrl: auth.baseUrl,
        getAccessToken: () => auth.getAccessToken(),
        refreshAccessToken: () => auth.refreshAccessToken(),
      });
    const client = new SyncClient(db, transport);
    const syncable = {
      sync: async () => {
        try {
          return await client.sync();
        } finally {
          // Pulled rows changed the DB: re-run queries (without re-triggering a sync).
          refresh();
          if (signedInRef.current && !(await auth.isSignedIn())) onExpiredRef.current();
        }
      },
    };
    const auto = new AutoSync(syncable, {
      ...autoSyncOptions,
      isEnabled: () => signedInRef.current,
      lastSyncedAt: db.syncState.getLastSyncedAt(),
    });
    return { autoSync: auto, client };
  });
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => autoSync.getStatus());

  const setSignedOut = useCallback(() => {
    signedInRef.current = false;
    autoSync.stop();
    setSignedIn(false);
    setUser(null);
  }, [autoSync]);
  onExpiredRef.current = setSignedOut;

  /** Stop syncing and wait until no sync can write to the local database any more. */
  const haltSync = useCallback(async () => {
    await client.abort();
    await autoSync.stopAndWait();
  }, [autoSync, client]);

  const startSession = useCallback(
    async (u: PublicUser | null): Promise<boolean> => {
      if (u) {
        const previous = await kv.getItem(SYNC_ACCOUNT_KEY);
        if (previous && previous !== u.id) {
          // Different account than the one this device last synced with (e.g. a shared device): the
          // local data may belong to someone else, so never upload it without an explicit choice.
          const choice: AccountSwitchChoice = db.hasLocalUserData() ? await chooseAccountSwitch() : 'upload';
          if (choice === 'cancel') {
            try {
              await auth.logout();
            } catch {
              /* local tokens are cleared regardless */
            }
            return false;
          }
          if (choice === 'wipe') {
            await haltSync();
            db.deleteAllLocalData();
            refresh();
          } else {
            // Explicitly kept: forget the old cursor and upload all local data to this account.
            db.syncState.reset({ markAllDirty: true });
          }
        }
        if (previous !== u.id) await kv.setItem(SYNC_ACCOUNT_KEY, u.id);
        // No previous account (device never synced): local data is uploaded - "back up my offline data".
      }
      signedInRef.current = true;
      setUser(u);
      setSignedIn(true);
      autoSync.start(); // first sync uploads local data queued before sign-in
      return true;
    },
    [autoSync, auth, chooseAccountSwitch, db, haltSync, kv, refresh],
  );

  // Restore a stored session.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        if (await auth.isSignedIn()) {
          const u = await auth.currentUser();
          if (alive) await startSession(u);
        }
      } catch {
        /* treat unreadable storage as signed out */
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [auth, startSession]);

  // Status, local-change notifications, connectivity, cleanup.
  useEffect(() => autoSync.subscribe(setSyncStatus), [autoSync]);
  useEffect(
    () =>
      addChangeListener(() => {
        if (signedInRef.current) autoSync.notifyLocalChange();
      }),
    [addChangeListener, autoSync],
  );
  useEffect(() => connectivity((online) => autoSync.onConnectivityChange(online)), [connectivity, autoSync]);
  useEffect(() => () => autoSync.stop(), [autoSync]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pendingChanges = useMemo(() => db.syncState.countDirty(), [db, version, syncStatus]);

  const value = useMemo<AccountContextValue>(
    () => ({
      ready,
      user,
      signedIn,
      syncStatus,
      pendingChanges,
      register: async (email, password) => startSession((await auth.register(email.trim(), password)).user),
      login: async (email, password) => startSession((await auth.login(email.trim(), password)).user),
      oauthSignIn: async (provider, idToken, nonce) => startSession((await auth.oauthSignIn(provider, idToken, nonce)).user),
      requestPasswordReset: (email) => auth.requestPasswordReset(email.trim()),
      confirmPasswordReset: (token, newPassword) => auth.confirmPasswordReset(token.trim(), newPassword),
      changePassword: (currentPassword, newPassword) => auth.changePassword(currentPassword, newPassword),
      signOut: async () => {
        setSignedOut();
        await haltSync();
        await auth.logout();
      },
      deleteAccount: async (password) => {
        await auth.deleteAccount(password);
        setSignedOut();
        // A sync that was in flight must not write the user's rows back after the wipe (T-016).
        await haltSync();
        db.deleteAllLocalData();
        await kv.removeItem(SYNC_ACCOUNT_KEY);
        refresh();
      },
      syncNow: () => autoSync.syncNow(),
      fetchServerExport: () => auth.authorized<unknown>({ path: '/sync/export' }),
    }),
    [ready, user, signedIn, syncStatus, pendingChanges, auth, startSession, setSignedOut, haltSync, db, kv, refresh, autoSync],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountContextValue {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error('useAccount must be used inside <AccountProvider>');
  return ctx;
}
