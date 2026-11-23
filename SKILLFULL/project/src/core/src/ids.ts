/**
 * ID generation. Uses the Web Crypto API (`globalThis.crypto`), available in
 * Node >= 19, browsers and Hermes with a polyfill. No Node-only imports so the
 * package stays usable from React Native; the app may call setIdSource() with
 * e.g. expo-crypto's randomUUID.
 */
type UuidSource = () => string;

interface CryptoLike {
  randomUUID?: () => string;
  getRandomValues?: <T extends ArrayBufferView>(array: T) => T;
}

function uuidFromBytes(b: Uint8Array): string {
  b[6] = (b[6]! & 0x0f) | 0x40; // version 4
  b[8] = (b[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function defaultSource(): string {
  const c = (globalThis as { crypto?: CryptoLike }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return uuidFromBytes(bytes);
}

let source: UuidSource = defaultSource;

/** Returns a new random UUID (v4). */
export function newId(): string {
  return source();
}

/** Test/app hook: replace the id generator. Pass nothing to restore the default. */
export function setIdSource(fn?: UuidSource): void {
  source = fn ?? defaultSource;
}

/** @internal exported for tests */
export const __uuidFromBytes = uuidFromBytes;
