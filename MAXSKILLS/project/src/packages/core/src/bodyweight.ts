import { type BodyweightEntry, newId, nowIso } from './models';

export class BodyweightValidationError extends Error {
  constructor(public code: 'invalid-date' | 'invalid-weight', message: string) { super(message); this.name = 'BodyweightValidationError'; }
}

export function upsertBodyweight(entries: BodyweightEntry[], date: string, weightKg: number): BodyweightEntry[] {
  const d = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date)
    throw new BodyweightValidationError('invalid-date', 'Date must be a valid YYYY-MM-DD');
  if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 500)
    throw new BodyweightValidationError('invalid-weight', 'Bodyweight must be between 20 and 500 kg');
  const existing = entries.find((e) => e.date === date); // also revives a tombstone, keeping its id
  const next: BodyweightEntry = { id: existing?.id ?? newId(), date, weightKg, updatedAt: nowIso() };
  return existing ? entries.map((e) => (e === existing ? next : e)) : [...entries, next];
}

export const deleteBodyweight = (entries: BodyweightEntry[], id: string): BodyweightEntry[] =>
  entries.map((e) => (e.id === id ? { ...e, deleted: true, updatedAt: nowIso() } : e));
