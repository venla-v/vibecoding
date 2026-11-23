import type { BucketSize, TimeRange } from '@workout/core';
import { formatDate, formatNumber, t } from '@/i18n';

/** Local offset for core stats (pass to every core range function). */
export function localUtcOffsetMinutes(): number {
  return -new Date().getTimezoneOffset();
}

/** Axis/table label for a core bucket label (`YYYY-MM-DD` or `YYYY-MM`, local calendar). */
export function formatBucketLabel(label: string, bucket: BucketSize, short = false): string {
  const iso = label.length === 7 ? `${label}-01T00:00:00Z` : `${label}T00:00:00Z`;
  const opts: Intl.DateTimeFormatOptions =
    bucket === 'month'
      ? { month: 'short', year: short ? '2-digit' : 'numeric', timeZone: 'UTC' }
      : bucket === 'day' && short
        ? { weekday: 'short', timeZone: 'UTC' }
        : { day: 'numeric', month: 'short', ...(short ? {} : { year: 'numeric' }), timeZone: 'UTC' };
  return formatDate(iso, opts);
}

/** Short date for a timestamp (ms) on chart axes. */
export function formatShortDate(ms: number): string {
  return formatDate(new Date(ms), { day: 'numeric', month: 'short', year: '2-digit' });
}

/** Number with at most `digits` decimals. */
export function formatValue(v: number, digits = 1): string {
  return formatNumber(v, { maximumFractionDigits: digits });
}

export function rangeOptions(): Array<{ value: TimeRange; label: string; accessibilityLabel: string }> {
  return (['week', 'month', '6months', 'year', 'all'] as const).map((r) => ({
    value: r,
    label: t(`stats.range.${r}`),
    accessibilityLabel: t(`stats.rangeLong.${r}`),
  }));
}
