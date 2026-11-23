/**
 * Singleton user settings row (FR-33). Created with defaults on first access.
 * The lazily created default row has createdAt = updatedAt = 0 and is not queued for sync (T-016): a
 * fresh device must never overwrite the user's real, synced settings with defaults by last-writer-wins.
 * The first real edit bumps updatedAt and queues the row as usual.
 */
import type { ThemePreference, UserSettings, WeightUnit } from '../types';
import { WEIGHT_UNITS } from '../types';
import { Store, ValidationError } from './store';

export const SETTINGS_ID = 'settings';

export const DEFAULT_SETTINGS = {
  unit: 'kg' as WeightUnit,
  defaultRestSeconds: 90,
  theme: 'system' as ThemePreference,
  language: 'en',
};

export type SettingsPatch = Partial<Pick<UserSettings, 'unit' | 'defaultRestSeconds' | 'theme' | 'language'>>;

export class SettingsRepository {
  constructor(private readonly store: Store) {}

  get(): UserSettings {
    const existing = this.store.get('settings', SETTINGS_ID);
    if (existing) return existing;
    const row = this.store.get('settings', SETTINGS_ID, { includeDeleted: true });
    if (row) {
      // revive a tombstoned row rather than violating the primary key
      this.store.driver.run('UPDATE "settings" SET "deletedAt" = NULL WHERE "id" = ?', [SETTINGS_ID]);
      return this.store.patch('settings', SETTINGS_ID, DEFAULT_SETTINGS);
    }
    return this.store.tx(() => {
      const entity: UserSettings = { id: SETTINGS_ID, ...DEFAULT_SETTINGS, createdAt: 0, updatedAt: 0, deletedAt: null };
      this.store.writeRow('settings', entity, 'INSERT');
      this.store.driver.run(`DELETE FROM "sync_dirty" WHERE "tableName" = 'settings' AND "recordId" = ?`, [SETTINGS_ID]);
      return entity;
    });
  }

  update(patch: SettingsPatch): UserSettings {
    if (patch.unit !== undefined && !WEIGHT_UNITS.includes(patch.unit)) throw new ValidationError(`Unknown unit: ${patch.unit}`);
    if (patch.theme !== undefined && !['system', 'light', 'dark'].includes(patch.theme)) {
      throw new ValidationError(`Unknown theme: ${patch.theme}`);
    }
    if (
      patch.defaultRestSeconds !== undefined &&
      (!Number.isInteger(patch.defaultRestSeconds) || patch.defaultRestSeconds < 0 || patch.defaultRestSeconds > 3600)
    ) {
      throw new ValidationError('defaultRestSeconds must be an integer between 0 and 3600');
    }
    this.get();
    return this.store.patch('settings', SETTINGS_ID, patch);
  }
}
