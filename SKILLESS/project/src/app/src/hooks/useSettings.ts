import type { UserSettings } from '@workout/core';
import { selectSettings, useAppStore } from '@/store';

/** Current user settings (units, theme, rest timer). */
export function useSettings(): UserSettings {
  return useAppStore(selectSettings);
}
