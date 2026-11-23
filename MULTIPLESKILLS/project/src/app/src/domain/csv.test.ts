import { expect, it } from 'vitest';
import { csvField, exportCsv } from './csv';
import { session, set } from './testFixtures';
import type { Exercise } from './types';

it('escapes per RFC 4180', () => {
  expect(csvField('plain')).toBe('plain');
  expect(csvField('a,"b"\nc')).toBe('"a,""b""\nc"');
});

it('exports workouts (one row per set) and bodyweight', () => {
  const ex: Exercise = { id: 'e1', name: 'Press, "strict"\nstanding', muscleGroup: 'shoulders', equipment: 'barbell', custom: true, updatedAt: '' };
  const s = session(new Date(2026, 10, 1, 9), { e1: [set(5, 100), set(3, 100, false)] }, { minutes: 30, note: 'good day' });
  const del = session(new Date(2026, 10, 2, 9), { e1: [set(1, 1)] }, { deleted: true });
  const r = exportCsv(
    { exercises: [ex], sessions: [s, del], bodyweight: [{ id: 'b', date: '2026-11-01', weightKg: 80, updatedAt: '' }] },
    'lb',
  );
  const lines = r.workouts.split('\r\n');
  expect(lines[0]).toBe('date,workout_start,workout_end,duration_min,exercise,set_no,reps,weight,unit,completed,note,workout_note');
  expect(r.workouts).toContain(`2026-11-01,${s.startedAt},${s.endedAt},30,"Press, ""strict""\nstanding",1,5,220.5,lb,true,,good day\r\n`);
  expect(r.workouts).toContain(',2,3,220.5,lb,false,,good day');
  expect(r.workouts.match(/\r\n/g)).toHaveLength(3); // header + 2 sets, deleted session excluded
  expect(r.bodyweight).toBe('date,weight,unit\r\n2026-11-01,176.4,lb\r\n');
});
