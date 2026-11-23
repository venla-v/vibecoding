import React from 'react';
import { TIME_RANGE_KEYS, type TimeRangeKey } from '@gym/core';
import { t, type TranslationKey } from '../../i18n';
import { ExerciseChoiceChips } from '../ExerciseChoiceChips';

export function timeRangeLabel(key: TimeRangeKey): string {
  return t(`stats.range.${key}` as TranslationKey);
}

/** FR-30: one selector for the time range applied to all graphs on a screen. */
export function TimeRangeSelector({ value, onChange, testID = 'time-range' }: { value: TimeRangeKey; onChange: (k: TimeRangeKey) => void; testID?: string }) {
  return (
    <ExerciseChoiceChips
      testID={testID}
      layout="scroll"
      label={t('stats.range.label')}
      selected={value}
      onSelect={onChange}
      options={TIME_RANGE_KEYS.map((k) => ({ value: k, label: timeRangeLabel(k), accessibilityLabel: t('stats.range.selectA11y', { range: timeRangeLabel(k) }) }))}
    />
  );
}
