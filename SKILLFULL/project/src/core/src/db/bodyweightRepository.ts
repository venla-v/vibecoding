/** Bodyweight log (FR-26). Weights in kg, dates as ISO yyyy-mm-dd. */
import type { BodyweightEntry, IsoDate } from '../types';
import { q, Store, ValidationError } from './store';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function validate(date: IsoDate | undefined, weightKg: number | undefined): void {
  if (date !== undefined && (!ISO_DATE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)))) {
    throw new ValidationError('date must be an ISO date (yyyy-mm-dd)');
  }
  if (weightKg !== undefined && (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 1000)) {
    throw new ValidationError('weightKg must be a positive number');
  }
}

export class BodyweightRepository {
  constructor(private readonly store: Store) {}

  add(date: IsoDate, weightKg: number): BodyweightEntry {
    validate(date, weightKg);
    return this.store.insert('bodyweight', { date, weightKg });
  }

  update(id: string, patch: { date?: IsoDate; weightKg?: number }): BodyweightEntry {
    validate(patch.date, patch.weightKg);
    return this.store.patch('bodyweight', id, patch);
  }

  delete(id: string): boolean {
    return this.store.softDelete('bodyweight', id);
  }

  /** Live entries ordered by date ascending (graph order), optionally limited to a date range (inclusive). */
  list(opts: { from?: IsoDate; to?: IsoDate } = {}): BodyweightEntry[] {
    return this.store.select(
      'bodyweight',
      `${q('date')} >= ? AND ${q('date')} <= ?`,
      [opts.from ?? '0000-00-00', opts.to ?? '9999-99-99'],
      `${q('date')} ASC, ${q('createdAt')} ASC`,
    );
  }
}
