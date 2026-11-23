/** Test helpers for T-012: fake backend (fetch), fake sync transport, AppRoot with injected account deps. */
import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import {
  AuthApiClient,
  MemoryTokenStore,
  type GymDatabase,
  type PublicUser,
  type PullResponse,
  type PushRequest,
  type PushResponse,
  type StoredTokens,
  type SyncTransport,
} from '@gym/core';
import { AppRoot } from '../src/App';
import { MemoryStorage } from '../src/account/secureStorage';
import { t } from '../src/i18n';

export const BASE = 'https://api.test';

export interface Call {
  method: string;
  path: string;
  body: any;
  auth: string | null;
}

export function makeUser(email = 'me@example.com', hasPassword = true): PublicUser {
  return { id: 'user-1', email, createdAt: 0, hasPassword, providers: hasPassword ? [] : ['google'] };
}

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  } as unknown as Response;
}

function tokens(user: PublicUser) {
  return { accessToken: 'access-1', refreshToken: 'refresh-1', tokenType: 'Bearer', expiresIn: 900, user };
}

/** A tiny in-memory imitation of the backend's auth endpoints. Override responses via `overrides`. */
export function fakeBackend(overrides: Record<string, (body: any) => [number, unknown]> = {}) {
  const calls: Call[] = [];
  const fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(BASE, '').split('?')[0]!;
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ method, path, body, auth: headers.Authorization ?? null });
    const key = `${method} ${path}`;
    if (overrides[key]) {
      const [status, res] = overrides[key]!(body);
      return jsonResponse(status, res);
    }
    switch (key) {
      case 'POST /auth/register':
      case 'POST /auth/login':
        return jsonResponse(200, tokens(makeUser(body.email)));
      case 'POST /auth/oauth/apple':
      case 'POST /auth/oauth/google':
        return jsonResponse(200, tokens(makeUser('oauth@example.com', false)));
      case 'POST /auth/logout':
      case 'POST /auth/password-reset/request':
      case 'POST /auth/password-reset/confirm':
      case 'POST /auth/password/change':
      case 'DELETE /me':
        return jsonResponse(204, undefined);
      case 'GET /sync/export':
        return jsonResponse(200, { records: { templates: [] }, conflicts: [] });
      default:
        return jsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    }
  });
  return { fetch, calls };
}

/** Sync transport that accepts every push and has nothing to pull. */
export function fakeTransport() {
  const push = jest.fn(async (req: PushRequest): Promise<PushResponse> => ({ accepted: req.changes.length, conflicts: [], serverSeq: 1 }));
  const pull = jest.fn(async (since: number): Promise<PullResponse> => ({ changes: [], nextSince: since, hasMore: false }));
  const transport: SyncTransport = { push, pull };
  return { transport, push, pull };
}

export interface Harness {
  backend: ReturnType<typeof fakeBackend>;
  sync: ReturnType<typeof fakeTransport>;
  tokenStore: MemoryTokenStore;
  auth: AuthApiClient;
  element: React.ReactElement;
}

export interface HarnessOptions {
  signedInAs?: PublicUser;
  backend?: ReturnType<typeof fakeBackend>;
  /** Account bookkeeping storage (e.g. pre-filled with the last synced account id). */
  storage?: MemoryStorage;
  syncTransport?: SyncTransport;
  chooseAccountSwitch?: () => Promise<'wipe' | 'upload' | 'cancel'>;
}

export function harness(db: GymDatabase, opts: HarnessOptions = {}): Harness {
  const backend = opts.backend ?? fakeBackend();
  const sync = fakeTransport();
  const initial: StoredTokens | null = opts.signedInAs
    ? { accessToken: 'access-0', refreshToken: 'refresh-0', user: opts.signedInAs }
    : null;
  const tokenStore = new MemoryTokenStore(initial);
  const auth = new AuthApiClient({ baseUrl: BASE, tokenStore, fetch: backend.fetch });
  const element = (
    <AppRoot
      database={db}
      account={{
        authClient: auth,
        syncTransport: opts.syncTransport ?? sync.transport,
        connectivity: () => () => {},
        storage: opts.storage ?? new MemoryStorage(),
        ...(opts.chooseAccountSwitch ? { chooseAccountSwitch: opts.chooseAccountSwitch } : {}),
        autoSyncOptions: { debounceMs: 5, intervalMs: 0 },
      }}
    />
  );
  return { backend, sync, tokenStore, auth, element };
}

export async function openSettings() {
  const tabs = await screen.findAllByLabelText(t('tabs.settings'));
  await fireEvent.press(tabs[0]!);
  await screen.findByTestId('screen-settings');
}

export async function openFromSettings(testID: string, screenTestID: string) {
  await openSettings();
  await fireEvent.press(screen.getByTestId(testID));
  await screen.findByTestId(screenTestID);
}
