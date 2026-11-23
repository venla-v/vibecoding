import { useMemo } from 'react';
import {
  defaultIncrementKg,
  displayWeight,
  formatWeight,
  fromKg,
  parseWeightInput,
  toKg,
  type FormatWeightOptions,
  type WeightUnit,
} from '@workout/core';
import { selectUnits, useAppStore } from '@/store';

export interface WeightFormat {
  unit: WeightUnit;
  /** `80 kg` / `176.4 lb` (stored values are always kg). */
  format(kg: number, opts?: FormatWeightOptions): string;
  /** Number in the user's unit, rounded for display (e.g. for an input's initial text). */
  toDisplay(kg: number): number;
  /** Text for an input field in the user's unit (no unit suffix). */
  toInputText(kg: number): string;
  /** Parse user input in the user's unit → kg, or null if invalid. */
  parse(input: string): number | null;
  /** Exact conversion helpers. */
  fromKg(kg: number): number;
  toKg(value: number): number;
  /** Default +/- step in kg for steppers (2.5 kg or 5 lb). */
  incrementKg: number;
}

/** Weight display/input helpers for the current unit setting (FR-33). */
export function useWeightFormat(): WeightFormat {
  const unit = useAppStore(selectUnits);
  return useMemo(() => createWeightFormat(unit), [unit]);
}

export function createWeightFormat(unit: WeightUnit): WeightFormat {
  return {
    unit,
    format: (kg, opts) => formatWeight(kg, unit, opts),
    toDisplay: (kg) => displayWeight(kg, unit),
    toInputText: (kg) => String(displayWeight(kg, unit)),
    parse: (input) => parseWeightInput(input, unit),
    fromKg: (kg) => fromKg(kg, unit),
    toKg: (v) => toKg(v, unit),
    incrementKg: defaultIncrementKg(unit),
  };
}
