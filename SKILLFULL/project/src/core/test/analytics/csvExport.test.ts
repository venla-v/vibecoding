import { describe, expect, it } from 'vitest';
import { csvEscape, exportBodyweightCsv, exportWorkoutsCsv, WORKOUT_CSV_HEADER } from '../../src/analytics';
import { at, bw, workout } from './fixtures';

describe('csvEscape', () => {
  it('quotes only when needed and doubles quotes', () => {
    expect(csvEscape('plain')).toBe('plain');
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('line1\nline2')).toBe('"line1\nline2"');
    expect(csvEscape(' padded')).toBe('" padded"');
    expect(csvEscape(null)).toBe('');
    expect(csvEscape(12.5)).toBe('12.5');
    expect(csvEscape(Number.NaN)).toBe('');
    expect(csvEscape(true)).toBe('true');
  });
});

describe('exportWorkoutsCsv (FR-34)', () => {
  const history = [
    workout({
      start: at(2026, 3, 2, 18, 5),
      minutes: 75,
      name: 'Push, day',
      note: 'felt "great"',
      exercises: [
        {
          exerciseId: 'bench',
          name: 'Bench Press',
          note: 'pause\nreps',
          sets: [{ reps: 5, kg: 100 }, { reps: 3, kg: 100, completed: false }, { reps: 1, kg: 1, deleted: true }],
        },
        { exerciseId: 'custom-1', sets: [] },
      ],
    }),
    workout({ start: at(2026, 3, 1, 9), minutes: 30, name: 'Empty' }),
    workout({ start: at(2026, 3, 3, 9), deleted: true, name: 'Gone' }),
  ];

  it('writes header, rows in order, converted weights and escaped fields', () => {
    const csv = exportWorkoutsCsv(history, 'lb');
    expect(csv.endsWith('\r\n')).toBe(true);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe(WORKOUT_CSV_HEADER.join(','));
    expect(lines[1]).toBe('2026-03-01,Empty,2026-03-01 09:00,2026-03-01 09:30,30,,,,,,,,');
    expect(lines[2]).toBe(
      '2026-03-02,"Push, day",2026-03-02 18:05,2026-03-02 19:20,75,Bench Press,1,5,220.5,lb,true,"pause\nreps","felt ""great"""',
    );
    expect(lines[3]).toContain(',Bench Press,2,3,220.5,lb,false,');
    expect(lines[4]).toBe('2026-03-02,"Push, day",2026-03-02 18:05,2026-03-02 19:20,75,custom-1,,,,,,,"felt ""great"""');
    expect(lines).toHaveLength(6); // header + 4 rows + trailing empty
    expect(csv).not.toContain('Gone');
  });
  it('uses kg when requested', () => {
    expect(exportWorkoutsCsv(history, 'kg')).toContain(',Bench Press,1,5,100,kg,true,');
  });
});

describe('exportBodyweightCsv (FR-34)', () => {
  it('sorts by date, skips tombstones and converts units', () => {
    const csv = exportBodyweightCsv([bw('2026-02-02', 80), bw('2026-01-01', 81), bw('2026-01-15', 99, { deleted: true })], 'lb');
    expect(csv).toBe('date,weight,unit\r\n2026-01-01,178.6,lb\r\n2026-02-02,176.4,lb\r\n');
  });
});
