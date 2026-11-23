import { expect, it } from 'vitest';
import { plural } from '.';

it('picks the singular or plural form', () => {
  expect(plural(1, 'count.sets')).toBe('1 set');
  expect(plural(0, 'count.sets')).toBe('0 sets');
  expect(plural(2, 'count.exercises')).toBe('2 exercises');
});
