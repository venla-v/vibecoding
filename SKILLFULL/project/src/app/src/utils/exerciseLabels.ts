/** Human-readable (translated) labels for exercise muscle groups and equipment (FR-1, NFR-7). */
import type { Equipment, MuscleGroup } from '@gym/core';
import { t, type TranslationKey } from '../i18n';

export const EQUIPMENT_OPTIONS: readonly Equipment[] = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'];

export function muscleGroupLabel(group: MuscleGroup): string {
  return t(`muscle.${group}` as TranslationKey);
}

export function equipmentLabel(equipment: Equipment): string {
  return t(`equipment.${equipment}` as TranslationKey);
}
