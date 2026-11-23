/** TokenStore (from @gym/core) persisted in secure storage (NFR-19/NFR-21: tokens never in plain files). */
import type { StoredTokens, TokenStore } from '@gym/core';
import { createSecureStorage, type KeyValueStorage } from './secureStorage';

export const TOKENS_KEY = 'gym.auth.tokens';

export class SecureTokenStore implements TokenStore {
  constructor(
    private readonly storage: KeyValueStorage = createSecureStorage(),
    private readonly key: string = TOKENS_KEY,
  ) {}

  async load(): Promise<StoredTokens | null> {
    const raw = await this.storage.getItem(this.key);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as StoredTokens;
      return parsed && typeof parsed.accessToken === 'string' && typeof parsed.refreshToken === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }

  async save(tokens: StoredTokens): Promise<void> {
    await this.storage.setItem(this.key, JSON.stringify(tokens));
  }

  async clear(): Promise<void> {
    await this.storage.removeItem(this.key);
  }
}
