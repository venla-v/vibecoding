/**
 * Locale-aware date/time/duration formatting for the UI (NFR-7).
 * Dates and times use Intl via toLocale*String in the current i18n locale; durations use
 * translation keys so other languages can reorder or rename the units.
 */
import { getLocale, t } from '../i18n';
import type { EpochMs } from '@gym/core';

/** e.g. "Tue, Nov 17, 2026". */
export function formatDate(ms: EpochMs, locale: string = getLocale()): string {
  return new Date(ms).toLocaleDateString(locale, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
}

/** e.g. "09:05" / "9:05 AM" depending on locale. */
export function formatTime(ms: EpochMs, locale: string = getLocale()): string {
  return new Date(ms).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

/**
 * Duration in whole minutes: "45 min", "1 h 05 min", "2 h 00 min".
 * Negative or non-finite input is treated as 0. Seconds are rounded to the nearest minute.
 */
export function formatDuration(ms: number): string {
  const totalMin = Number.isFinite(ms) && ms > 0 ? Math.round(ms / 60000) : 0;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return t('format.durationMinutes', { m });
  return t('format.durationHoursMinutes', { h, m: String(m).padStart(2, '0') });
}
