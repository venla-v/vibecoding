/**
 * Where the signed-in session (bearer token + user) is kept.
 * Device: `expo-secure-store` (iOS Keychain / Android Keystore). Web: localStorage (no secure
 * store exists in browsers). Tests: `MemorySessionStorage`.
 */
import { Platform } from 'react-native';
import type { PublicUser } from './client';

export interface StoredSession {
  token: string;
  user: PublicUser;
  expiresAt?: string;
}

export interface SessionStorage {
  load(): Promise<StoredSession | null>;
  save(session: StoredSession): Promise<void>;
  clear(): Promise<void>;
  /** Id of the account this device's local data was last synced with (survives sign-out). */
  loadLastAccountId(): Promise<string | null>;
  saveLastAccountId(id: string | null): Promise<void>;
}

const SESSION_KEY = 'wl1.session';
const LAST_ACCOUNT_KEY = 'wl1.lastAccountId';

interface KeyValue {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

function parseSession(raw: string | null): StoredSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as StoredSession;
    return typeof s?.token === 'string' && s.user && typeof s.user.id === 'string' ? s : null;
  } catch {
    return null;
  }
}

class KeyValueSessionStorage implements SessionStorage {
  constructor(private readonly kv: KeyValue) {}
  async load() {
    return parseSession(await this.kv.get(SESSION_KEY));
  }
  save(session: StoredSession) {
    return this.kv.set(SESSION_KEY, JSON.stringify(session));
  }
  clear() {
    return this.kv.remove(SESSION_KEY);
  }
  loadLastAccountId() {
    return this.kv.get(LAST_ACCOUNT_KEY);
  }
  saveLastAccountId(id: string | null) {
    return id === null ? this.kv.remove(LAST_ACCOUNT_KEY) : this.kv.set(LAST_ACCOUNT_KEY, id);
  }
}

export class MemorySessionStorage extends KeyValueSessionStorage {
  readonly values = new Map<string, string>();
  constructor(initial?: StoredSession) {
    const values = new Map<string, string>();
    super({
      get: async (k) => values.get(k) ?? null,
      set: async (k, v) => void values.set(k, v),
      remove: async (k) => void values.delete(k),
    });
    this.values = values;
    if (initial) values.set(SESSION_KEY, JSON.stringify(initial));
  }
}

function webKeyValue(): KeyValue {
  const ls = (globalThis as { localStorage?: Storage }).localStorage;
  return {
    get: async (k) => ls?.getItem(k) ?? null,
    set: async (k, v) => ls?.setItem(k, v),
    remove: async (k) => ls?.removeItem(k),
  };
}

function secureKeyValue(): KeyValue {
  // Loaded lazily so web bundles / tests do not need the native module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const SecureStore = require('expo-secure-store') as typeof import('expo-secure-store');
  const opts = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  return {
    get: (k) => SecureStore.getItemAsync(k, opts),
    set: (k, v) => SecureStore.setItemAsync(k, v, opts),
    remove: (k) => SecureStore.deleteItemAsync(k, opts),
  };
}

/** Default storage for the current platform. */
export function createDefaultSessionStorage(): SessionStorage {
  return new KeyValueSessionStorage(Platform.OS === 'web' ? webKeyValue() : secureKeyValue());
}
