import { describe, expect, it } from 'vitest';
import { defaultIdGenerator, sequentialIdGenerator, nowIso, newId, toIso, toMs } from '../src';

describe('ids', () => {
  it('default generator produces unique UUIDs', () => {
    const a = defaultIdGenerator();
    const b = defaultIdGenerator();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
  });

  it('falls back when crypto.randomUUID is unavailable', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      const ids = new Set(Array.from({ length: 50 }, () => defaultIdGenerator()));
      expect(ids.size).toBe(50);
      for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    } finally {
      if (original) Object.defineProperty(globalThis, 'crypto', original);
    }
  });

  it('sequential generator is deterministic', () => {
    const g = sequentialIdGenerator('x');
    expect([g(), g(), g()]).toEqual(['x1', 'x2', 'x3']);
  });
});

describe('context', () => {
  it('resolves now from string, number and Date', () => {
    expect(nowIso({ now: '2026-01-02T03:04:05Z' })).toBe('2026-01-02T03:04:05.000Z');
    expect(nowIso({ now: 0 })).toBe('1970-01-01T00:00:00.000Z');
    expect(nowIso({ now: new Date(1000) })).toBe('1970-01-01T00:00:01.000Z');
    expect(typeof nowIso()).toBe('string');
  });
  it('uses injected id generator', () => {
    expect(newId({ newId: () => 'fixed' })).toBe('fixed');
  });
  it('rejects invalid times', () => {
    expect(() => toIso('nope')).toThrow(RangeError);
    expect(() => toMs('nope')).toThrow(RangeError);
  });
});
