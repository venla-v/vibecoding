import { sequentialIdGenerator, type OpContext } from '../src';

export function ctxAt(now: string, prefix = 'id-'): OpContext & { newId: () => string } {
  return { now, newId: sequentialIdGenerator(prefix) };
}
