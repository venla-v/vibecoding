/**
 * Key-value storage behind the persistent app store (TR-3). The AsyncStorage implementation is
 * used on devices (and localStorage on web); the in-memory one in tests. A SQLite-backed adapter
 * can be added later without touching the store.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface StorageAdapter {
  getAllKeys(): Promise<readonly string[]>;
  multiGet(keys: readonly string[]): Promise<ReadonlyArray<readonly [string, string | null]>>;
  multiSet(entries: ReadonlyArray<readonly [string, string]>): Promise<void>;
  multiRemove(keys: readonly string[]): Promise<void>;
}

/** AsyncStorage (SQLite on Android, files on iOS, localStorage on web). */
export function createAsyncStorageAdapter(): StorageAdapter {
  return {
    async getAllKeys() {
      return AsyncStorage.getAllKeys();
    },
    async multiGet(keys) {
      if (keys.length === 0) return [];
      return AsyncStorage.multiGet(keys.slice());
    },
    async multiSet(entries) {
      if (entries.length === 0) return;
      await AsyncStorage.multiSet(entries.map(([k, v]) => [k, v] as [string, string]));
    },
    async multiRemove(keys) {
      if (keys.length === 0) return;
      await AsyncStorage.multiRemove(keys.slice());
    },
  };
}

/** In-memory adapter for tests. `failWrites` simulates a full/broken disk. */
export class MemoryStorage implements StorageAdapter {
  readonly map = new Map<string, string>();
  failWrites = false;
  writeCount = 0;

  async getAllKeys() {
    return [...this.map.keys()];
  }
  async multiGet(keys: readonly string[]) {
    return keys.map((k) => [k, this.map.get(k) ?? null] as const);
  }
  async multiSet(entries: ReadonlyArray<readonly [string, string]>) {
    if (this.failWrites) throw new Error('write failed');
    this.writeCount++;
    for (const [k, v] of entries) this.map.set(k, v);
  }
  async multiRemove(keys: readonly string[]) {
    if (this.failWrites) throw new Error('write failed');
    this.writeCount++;
    for (const k of keys) this.map.delete(k);
  }
}
