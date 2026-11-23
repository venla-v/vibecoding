import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { ScryptParams } from '../config.js';

function scrypt(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password.normalize('NFKC'), salt, keyLength, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

const maxmem = (p: ScryptParams) => 256 * p.N * p.r;

/**
 * Hashes a password with scrypt (memory-hard KDF, NFR-19) and a random 16-byte salt.
 * Format: scrypt$N$r$p$<salt b64>$<hash b64>, so params can be raised later without breaking old hashes.
 */
export async function hashPassword(password: string, params: ScryptParams): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, params.keyLength, { N: params.N, r: params.r, p: params.p, maxmem: maxmem(params) });
  return ['scrypt', params.N, params.r, params.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, nRaw, rRaw, pRaw, saltB64, hashB64] = parts as [string, string, string, string, string, string];
  const params = { N: Number(nRaw), r: Number(rRaw), p: Number(pRaw) };
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    ...params,
    maxmem: maxmem({ ...params, keyLength: expected.length }),
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let dummyHash: Promise<string> | undefined;
/** Burns comparable CPU time when the user does not exist, to reduce user enumeration via timing. */
export async function dummyVerify(password: string, params: ScryptParams): Promise<void> {
  dummyHash ??= hashPassword('dummy-password-for-timing', params);
  await verifyPassword(password, await dummyHash);
}
