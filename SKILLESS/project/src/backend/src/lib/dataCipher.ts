import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class DecryptionError extends Error {}

/**
 * Encryption of user data at rest (NFR-18): AES-256-GCM, random 96-bit IV per value.
 *
 * Stored format (TEXT): `v1:<keyId>:<base64(iv | tag | ciphertext)>`.
 * - The key id lets keys rotate: new values use the current key; old values are still readable with a
 *   previous key until they are re-encrypted (see SyncRepository.reencryptAll).
 * - The caller passes associated data (AAD), e.g. user id + record key. A value copied to another user's
 *   row or another record then fails authentication instead of decrypting.
 */
export class DataCipher {
  private readonly keys: Map<string, Buffer>;

  constructor(
    private readonly currentKeyId: string,
    currentKey: Buffer,
    previousKeys: Record<string, Buffer> = {},
  ) {
    if (currentKey.length !== 32) throw new Error('data encryption key must be 32 bytes');
    if (currentKeyId.includes(':')) throw new Error('key id must not contain ":"');
    this.keys = new Map(Object.entries(previousKeys));
    this.keys.set(currentKeyId, currentKey);
  }

  get keyId(): string {
    return this.currentKeyId;
  }

  encrypt(plaintext: string, aad: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.keys.get(this.currentKeyId)!, iv);
    cipher.setAAD(Buffer.from(aad, 'utf8'));
    const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${VERSION}:${this.currentKeyId}:${Buffer.concat([iv, tag, ct]).toString('base64')}`;
  }

  decrypt(stored: string, aad: string): string {
    const parts = stored.split(':');
    if (parts.length !== 3 || parts[0] !== VERSION) throw new DecryptionError('unknown ciphertext format');
    const key = this.keys.get(parts[1]!);
    if (!key) throw new DecryptionError(`unknown encryption key id "${parts[1]}"`);
    const raw = Buffer.from(parts[2]!, 'base64');
    if (raw.length < IV_BYTES + TAG_BYTES) throw new DecryptionError('ciphertext too short');
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, IV_BYTES));
      decipher.setAAD(Buffer.from(aad, 'utf8'));
      decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
    } catch {
      throw new DecryptionError('ciphertext failed authentication (tampered or wrong key)');
    }
  }

  /** True when the value was encrypted with an older key and should be re-encrypted. */
  isStale(stored: string): boolean {
    return !stored.startsWith(`${VERSION}:${this.currentKeyId}:`);
  }
}
