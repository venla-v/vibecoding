/**
 * Small async key/value storage for secrets (session tokens).
 * - iOS / Android: expo-secure-store (Keychain / Keystore-backed EncryptedSharedPreferences).
 * - Web: expo-secure-store is not available; falls back to localStorage so a session survives a
 *   reload (the web build is a preview/verification target, documented in README), and to memory
 *   when localStorage is unavailable.
 * All failures are swallowed: a broken store behaves like an empty one (the app works signed out).
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export class MemoryStorage implements KeyValueStorage {
  private readonly map = new Map<string, string>();
  async getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  async removeItem(key: string) {
    this.map.delete(key);
  }
}

interface WebStorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

class WebLocalStorage implements KeyValueStorage {
  constructor(private readonly ls: WebStorageLike) {}
  async getItem(key: string) {
    return this.ls.getItem(key);
  }
  async setItem(key: string, value: string) {
    this.ls.setItem(key, value);
  }
  async removeItem(key: string) {
    this.ls.removeItem(key);
  }
}

class NativeSecureStorage implements KeyValueStorage {
  async getItem(key: string) {
    return (await SecureStore.getItemAsync(key)) ?? null;
  }
  async setItem(key: string, value: string) {
    await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  }
  async removeItem(key: string) {
    await SecureStore.deleteItemAsync(key);
  }
}

/** Wraps a storage so errors never propagate (logged as "empty"). */
class SafeStorage implements KeyValueStorage {
  constructor(private readonly inner: KeyValueStorage) {}
  async getItem(key: string) {
    try {
      return await this.inner.getItem(key);
    } catch {
      return null;
    }
  }
  async setItem(key: string, value: string) {
    try {
      await this.inner.setItem(key, value);
    } catch {
      /* not persisted; the session lasts until the app is closed */
    }
  }
  async removeItem(key: string) {
    try {
      await this.inner.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}

export function createSecureStorage(): KeyValueStorage {
  if (Platform.OS === 'web') {
    const ls = (globalThis as { localStorage?: WebStorageLike }).localStorage;
    return new SafeStorage(ls ? new WebLocalStorage(ls) : new MemoryStorage());
  }
  return new SafeStorage(new NativeSecureStorage());
}
