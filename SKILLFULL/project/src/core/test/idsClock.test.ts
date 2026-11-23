import { afterEach, describe, expect, it } from 'vitest';
import { fixedClock, newId, now, setClock, setIdSource } from '../src';

afterEach(() => {
  setClock();
  setIdSource();
});

describe('newId', () => {
  it('returns unique v4 UUIDs', () => {
    const a = newId();
    const b = newId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
  });
  it('can be overridden for tests', () => {
    let i = 0;
    setIdSource(() => `id-${++i}`);
    expect([newId(), newId()]).toEqual(['id-1', 'id-2']);
    setIdSource();
    expect(newId()).not.toMatch(/^id-/);
  });
});

describe('clock', () => {
  it('defaults to Date.now', () => {
    const before = Date.now();
    const t = now();
    expect(t).toBeGreaterThanOrEqual(before);
    expect(t).toBeLessThanOrEqual(Date.now());
  });
  it('can be injected and advanced', () => {
    const c = fixedClock(1000);
    setClock(c);
    expect(now()).toBe(1000);
    c.advance(500);
    expect(now()).toBe(1500);
    c.set(42);
    expect(now()).toBe(42);
  });
});

describe('uuid fallback formatting', () => {
  it('formats bytes as a v4 uuid', async () => {
    const { __uuidFromBytes } = await import('../src/ids');
    const id = __uuidFromBytes(new Uint8Array(16).fill(255));
    expect(id).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });
});
