/** Generates unique ids. Injectable so tests can be deterministic. */
export type IdGenerator = () => string;

function fallbackUuidV4(): string {
  const hex: string[] = [];
  for (let i = 0; i < 16; i++) {
    hex.push(Math.floor(Math.random() * 256).toString(16).padStart(2, '0'));
  }
  // Set version (4) and variant (10xx) bits.
  hex[6] = ((parseInt(hex[6]!, 16) & 0x0f) | 0x40).toString(16).padStart(2, '0');
  hex[8] = ((parseInt(hex[8]!, 16) & 0x3f) | 0x80).toString(16).padStart(2, '0');
  const h = hex.join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Default id generator: crypto.randomUUID when available (Node, modern browsers), else a Math.random based UUID v4. */
export const defaultIdGenerator: IdGenerator = () => {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return fallbackUuidV4();
};

/** Deterministic id generator for tests: `${prefix}1`, `${prefix}2`, ... */
export function sequentialIdGenerator(prefix = 'id-'): IdGenerator {
  let n = 0;
  return () => `${prefix}${++n}`;
}
