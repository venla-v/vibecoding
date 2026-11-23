import { describe, expect, it } from 'vitest';
import {
  createCustomExercise,
  createTemplate,
  csvField,
  deleteTemplate,
  exportAllCsv,
  exportBodyweightCsv,
  exportWorkoutsCsv,
  toCsv,
} from '../src';
import { session } from './fixtures';
import { ctxAt } from './helpers';

describe('CSV helpers (RFC 4180)', () => {
  it('quotes and escapes fields', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('line1\nline2')).toBe('"line1\nline2"');
    expect(csvField(null)).toBe('');
    expect(csvField(undefined)).toBe('');
    expect(csvField(2.5)).toBe('2.5');
    expect(csvField(-3)).toBe('-3');
    expect(csvField(true)).toBe('true');
  });
  it('neutralises spreadsheet formulas in text', () => {
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField('+1,2')).toBe(`"'+1,2"`);
  });
  it('joins rows with CRLF', () => {
    expect(toCsv([['a', 'b'], [1, 'x y']])).toBe('a,b\r\n1,x y\r\n');
  });
});

describe('exports (FR-34)', () => {
  const ctx = ctxAt('2026-11-17T12:00:00Z', 'x-');
  const custom = createCustomExercise([], { name: 'Landmine Press', muscleGroup: 'shoulders' }, ctx);
  const template = deleteTemplate(createTemplate('Push, heavy', ['bi-bench-press'], ctx), ctx);
  const s1 = session({
    id: 'w1',
    start: '2026-11-10T10:00:00Z',
    minutes: 45,
    name: 'Push, heavy',
    templateId: template.id,
    notes: 'Good "day"',
    exercises: [
      { exerciseId: 'bi-bench-press', sets: [[5, 100], [5, 100, false]], notes: 'paused' },
      { exerciseId: custom.id, sets: [] },
    ],
  });
  const s0 = session({ id: 'w0', start: '2026-11-01T10:00:00Z', minutes: 30, exercises: [] });
  const unfinished = session({ id: 'w2', start: '2026-11-12T10:00:00Z', minutes: null, exercises: [{ exerciseId: 'bi-squat', sets: [[1, 1]] }] });

  it('workouts CSV: one row per set, chronological, unit in header', () => {
    const csv = exportWorkoutsCsv([s1, unfinished, s0], { unit: 'kg', exercises: [custom], templates: [template] });
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe(
      'date,workout_id,workout_name,template_name,started_at,ended_at,duration_min,exercise_id,exercise_name,set_number,reps,weight_kg,completed,exercise_notes,workout_notes',
    );
    expect(lines).toHaveLength(5);
    expect(lines[1]).toBe('2026-11-01,w0,,,2026-11-01T10:00:00.000Z,2026-11-01T10:30:00.000Z,30,,,,,,,,');
    expect(lines[2]).toBe(
      '2026-11-10,w1,"Push, heavy","Push, heavy",2026-11-10T10:00:00.000Z,2026-11-10T10:45:00.000Z,45,bi-bench-press,Bench Press,1,5,100,true,paused,"Good ""day"""',
    );
    expect(lines[3]).toContain(',2,5,100,false,');
    expect(lines[4]).toContain(`${custom.id},Landmine Press,,,,,`);
    expect(csv).not.toContain('w2');
  });

  it('converts weights to lb', () => {
    const csv = exportWorkoutsCsv([s1], { unit: 'lb' });
    expect(csv).toContain('weight_lb');
    expect(csv).toContain(',1,5,220.46,true,');
  });

  it('bodyweight CSV and combined export', () => {
    const bw = [
      { id: 'b2', date: '2026-11-15', weightKg: 80, updatedAt: '2026-11-15T00:00:00Z' },
      { id: 'b1', date: '2026-11-14', weightKg: 80.5, updatedAt: '2026-11-14T00:00:00Z' },
      { id: 'b3', date: '2026-11-16', weightKg: 99, updatedAt: '2026-11-16T00:00:00Z', deleted: true },
    ];
    expect(exportBodyweightCsv(bw, { unit: 'kg' })).toBe('date,weight_kg\r\n2026-11-14,80.5\r\n2026-11-15,80\r\n');
    const all = exportAllCsv({ sessions: [s1], bodyweight: bw, exercises: [custom], templates: [template] }, { unit: 'kg' }, ctx);
    expect(all.exportedAt).toBe('2026-11-17T12:00:00.000Z');
    expect(all.files.map((f) => f.filename)).toEqual(['workouts.csv', 'bodyweight.csv']);
    expect(all.files[0]!.content).toContain('Landmine Press');
  });
});
