import { nowIso, type OpContext } from './context';
import { CoreValidationError } from './errors';
import type { UserSettings } from './models';

export const DEFAULT_REST_TIMER_SECONDS = 90;

/** Default settings: kilograms (§2.4), system theme. */
export function defaultSettings(ctx?: OpContext): UserSettings {
  return { units: 'kg', theme: 'system', restTimerSeconds: DEFAULT_REST_TIMER_SECONDS, updatedAt: nowIso(ctx) };
}

export function updateSettings(
  settings: UserSettings,
  changes: Partial<Pick<UserSettings, 'units' | 'theme' | 'restTimerSeconds'>>,
  ctx?: OpContext,
): UserSettings {
  if (changes.units !== undefined && changes.units !== 'kg' && changes.units !== 'lb') {
    throw new CoreValidationError('INVALID_VALUE', 'units must be kg or lb');
  }
  if (changes.theme !== undefined && !['system', 'light', 'dark'].includes(changes.theme)) {
    throw new CoreValidationError('INVALID_VALUE', 'invalid theme');
  }
  if (
    changes.restTimerSeconds !== undefined &&
    (!Number.isInteger(changes.restTimerSeconds) || changes.restTimerSeconds < 0)
  ) {
    throw new CoreValidationError('INVALID_VALUE', 'restTimerSeconds must be a non-negative integer');
  }
  return { ...settings, ...changes, updatedAt: nowIso(ctx) };
}
