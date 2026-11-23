import React from 'react';
import { t } from '../../i18n';
import { ExerciseChoiceChips } from '../ExerciseChoiceChips';

export interface ExerciseOption {
  id: string;
  name: string;
}

/** Single-select exercise chips (horizontal scroll). `allLabel` adds an "all exercises" option with id ''. */
export function ExerciseSelector({
  exercises,
  value,
  onChange,
  allLabel,
  testID,
}: {
  exercises: readonly ExerciseOption[];
  value: string;
  onChange: (id: string) => void;
  allLabel?: string;
  testID: string;
}) {
  const options = [
    ...(allLabel ? [{ value: '', label: allLabel, accessibilityLabel: t('stats.exercise.select', { name: allLabel }) }] : []),
    ...exercises.map((e) => ({ value: e.id, label: e.name, accessibilityLabel: t('stats.exercise.select', { name: e.name }) })),
  ];
  return (
    <ExerciseChoiceChips testID={testID} layout="scroll" label={t('stats.exercise.label')} selected={value} onSelect={onChange} options={options} />
  );
}
