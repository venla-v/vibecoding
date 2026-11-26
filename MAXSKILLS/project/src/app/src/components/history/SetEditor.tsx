import { fromDisplayWeight, toDisplayWeight, type LoggedSet, type Unit } from '@workout/core';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { t } from '../../i18n';
import { useTheme } from '../../theme';
import { Button } from '../Button';
import { NumberField } from '../NumberField';

interface Props {
  set: LoggedSet; n: number; name: string; unit: Unit;
  onChange: (patch: { reps?: number; weightKg?: number }) => void;
  onDelete: () => void;
}

/** One editable set row; raw text stays local so invalid or partial input never overwrites the stored value. */
export function SetEditor({ set, n, name, unit, onChange, onDelete }: Props) {
  const { colors, spacing, fontSize } = useTheme();
  const [reps, setReps] = useState(String(set.reps));
  const [weight, setWeight] = useState(String(toDisplayWeight(set.weightKg, unit)));
  const [repsError, setRepsError] = useState<string>();
  const [weightError, setWeightError] = useState<string>();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs }}>
      <Text style={{ color: colors.text, fontSize: fontSize.body, minWidth: 48, paddingBottom: spacing.md }}>{t('history.detail.set_n', { n })}</Text>
      <View style={{ flex: 1 }}>
        <NumberField label={t('common.reps')} accessibilityLabel={t('history.detail.repsLabel', { n, name })} text={reps} error={repsError}
          onChangeValue={(text, v) => {
            setReps(text);
            const ok = v !== null && Number.isInteger(v);
            setRepsError(ok ? undefined : t('history.detail.invalidReps'));
            if (ok) onChange({ reps: v });
          }} />
      </View>
      <View style={{ flex: 1 }}>
        <NumberField label={t('history.detail.weight', { unit })} accessibilityLabel={t('history.detail.weightLabel', { n, unit, name })} text={weight} error={weightError}
          onChangeValue={(text, v) => {
            setWeight(text);
            setWeightError(v === null ? t('history.detail.invalidWeight') : undefined);
            if (v !== null) onChange({ weightKg: fromDisplayWeight(v, unit) });
          }} />
      </View>
      <View style={{ paddingBottom: spacing.sm }}>
        <Button variant="secondary" title="✕" accessibilityLabel={t('history.detail.deleteSetLabel', { n, name })} onPress={onDelete} />
      </View>
    </View>
  );
}
