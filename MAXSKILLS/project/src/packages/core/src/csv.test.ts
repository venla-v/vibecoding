import { describe, expect, it } from 'vitest';
import type { BodyweightEntry, WorkoutSession } from './models';
import { exportBodyweightCsv, exportWorkoutsCsv } from './csv';

const s = (o: Partial<WorkoutSession> = {}, name = 'Bench', note?: string): WorkoutSession => ({
  id: 'w1', updatedAt: 'x', startedAt: '2026-03-17T10:00:00.000Z', endedAt: '2026-03-17T11:30:00.000Z', status: 'finished', note,
  exercises: [{ id: 'e', exerciseId: 'b', exerciseName: name, sets: [{ id: 'a', reps: 5, weightKg: 100, completed: true }, { id: 'b', reps: 3, weightKg: 100, completed: false }] }], ...o,
});

describe('exportWorkoutsCsv', () => {
  it('header and rows', () => {
    const lines = exportWorkoutsCsv([s()], 'kg').split('\r\n');
    expect(lines[0]).toBe('date,workout_id,exercise,set_number,reps,weight,unit,completed,duration_min,note');
    expect(lines[1]).toBe('2026-03-17,w1,Bench,1,5,100,kg,true,90,');
    expect(lines[2]).toBe('2026-03-17,w1,Bench,2,3,100,kg,false,90,');
    expect(lines).toHaveLength(3);
  });
  it('converts unit', () => {
    expect(exportWorkoutsCsv([s()], 'lb').split('\r\n')[1]).toContain(',220.5,lb,');
  });
  it('quotes commas, quotes and newlines', () => {
    const out = exportWorkoutsCsv([s({}, 'Curl, "EZ"', 'a\nb')], 'kg');
    expect(out).toContain('"Curl, ""EZ"""');
    expect(out).toContain('"a\nb"');
  });
  it('guards formula injection but not numbers', () => {
    const out = exportWorkoutsCsv([s({}, '=SUM(A1)', '@x')], 'kg');
    expect(out).toContain(",'=SUM(A1),");
    expect(out).toContain(",'@x\r\n");
    expect(exportWorkoutsCsv([s({}, '-5')], 'kg')).toContain(',-5,');
    expect(exportWorkoutsCsv([s({}, '-cmd')], 'kg')).toContain(",'-cmd,");
  });
  it('skips active and deleted; empty gives header only', () => {
    expect(exportWorkoutsCsv([s({ status: 'active' }), s({ deleted: true })], 'kg').split('\r\n')).toHaveLength(1);
  });
});

describe('exportBodyweightCsv', () => {
  it('exports non-deleted in date order', () => {
    const e = (date: string, w: number, deleted?: boolean): BodyweightEntry => ({ id: date, updatedAt: date, date, weightKg: w, deleted });
    expect(exportBodyweightCsv([e('2026-01-02', 80), e('2026-01-01', 100), e('2026-01-03', 1, true)], 'lb'))
      .toBe('date,weight,unit\r\n2026-01-01,220.5,lb\r\n2026-01-02,176.4,lb');
  });
});
