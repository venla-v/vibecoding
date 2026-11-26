import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { User } from './api';

export interface Session { token: string; user: User }
export interface SessionStore { load(): Promise<Session | null>; save(session: Session | null): Promise<void> }

const KEY = 'gymlog.session';
// Keychain/Keystore on native; the web has no secure store, so AsyncStorage (localStorage) there.
const backend = Platform.OS === 'web'
  ? { get: () => AsyncStorage.getItem(KEY), set: (v: string) => AsyncStorage.setItem(KEY, v), del: () => AsyncStorage.removeItem(KEY) }
  : { get: () => SecureStore.getItemAsync(KEY), set: (v: string) => SecureStore.setItemAsync(KEY, v), del: () => SecureStore.deleteItemAsync(KEY) };

/** Never log the token or the email (NFR-26). */
export const sessionStore: SessionStore = {
  async load() {
    try {
      const raw = await backend.get();
      const s = raw ? (JSON.parse(raw) as Session) : null;
      return s && typeof s.token === 'string' && s.user ? s : null;
    } catch {
      return null;
    }
  },
  save: (s) => (s ? backend.set(JSON.stringify(s)) : backend.del()),
};
