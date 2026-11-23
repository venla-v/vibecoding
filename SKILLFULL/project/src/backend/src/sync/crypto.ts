/**
 * NFR-18: encryption of synced user data at rest with AES-256-GCM (node:crypto).
 * Blob layout: 12-byte random IV | 16-byte auth tag | ciphertext. The record identity
 * (user, table, record id) is bound as additional authenticated data, so a ciphertext cannot be
 * moved to another user or record. The key version is stored next to each blob for rotation.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { DataEncryptionConfig } from '../config.js';

const IV_BYTES = 12;
const TAG_BYTES = 16;

export class DecryptionError extends Error {
  constructor(message = 'Could not decrypt stored data') {
    super(message);
    this.name = 'DecryptionError';
  }
}

export interface Sealed {
  keyVersion: number;
  blob: Buffer;
}

export class DataCipher {
  constructor(private readonly cfg: Pick<DataEncryptionConfig, 'currentVersion' | 'keys'>) {
    if (!cfg.keys.has(cfg.currentVersion)) throw new Error(`No data encryption key for version ${cfg.currentVersion}`);
  }

  encrypt(plaintext: string, aad: string): Sealed {
    const key = this.cfg.keys.get(this.cfg.currentVersion)!;
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(aad, 'utf8'));
    const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return { keyVersion: this.cfg.currentVersion, blob: Buffer.concat([iv, cipher.getAuthTag(), ct]) };
  }

  decrypt(blob: Uint8Array, keyVersion: number, aad: string): string {
    const key = this.cfg.keys.get(keyVersion);
    if (!key) throw new DecryptionError(`No data encryption key for version ${keyVersion}`);
    const buf = Buffer.from(blob);
    if (buf.length < IV_BYTES + TAG_BYTES) throw new DecryptionError();
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, IV_BYTES));
      decipher.setAAD(Buffer.from(aad, 'utf8'));
      decipher.setAuthTag(buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      return Buffer.concat([decipher.update(buf.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
    } catch {
      throw new DecryptionError();
    }
  }
}
