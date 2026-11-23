import { expect, it } from 'vitest';
import { completedSets, durationMinutes, finishedSessions } from './sessions';
import { session, set } from './testFixtures';

it('duration, completed sets and finished ordering', () => {
  const a = session(new Date(2026, 0, 2, 10), { x: [set(5, 50), set(5, 50, false)] }, { minutes: 45 });
  const b = session(new Date(2026, 0, 1, 10), { x: [set(5, 50)] });
  const active = session(new Date(2026, 0, 3, 10), {}, { active: true });
  const del = session(new Date(2026, 0, 4, 10), {}, { deleted: true });
  expect(durationMinutes(a)).toBe(45);
  expect(durationMinutes(active)).toBeNull();
  expect(completedSets(a)).toHaveLength(1);
  expect(finishedSessions([a, b, active, del]).map((s) => s.id)).toEqual([b.id, a.id]);
});
