import { formatWeight, type LoggedSet, type Unit } from '@workout/core';
import { t } from '../../i18n';

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export function fmtDuration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  return t('history.duration', { h: Math.floor(min / 60), m: String(min % 60).padStart(2, '0') });
}
export const fmtSet = (s: LoggedSet, unit: Unit) => `${s.reps} × ${formatWeight(s.weightKg, unit)}`;
