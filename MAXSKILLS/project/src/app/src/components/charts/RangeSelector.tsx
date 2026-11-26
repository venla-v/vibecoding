import type { StatsRange } from '@workout/core';
import { View } from 'react-native';
import { t } from '../../i18n';
import { Button } from '../Button';

const RANGES: StatsRange[] = ['week', 'month', '6months', 'year', 'all'];

/** FR-30: time range buttons; state lives in the screen only. */
export function RangeSelector({ value, onChange }: { value: StatsRange; onChange: (r: StatsRange) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('stats.range.label')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {RANGES.map((r) => <Button key={r} variant="secondary" title={t(`stats.range.${r}`)} selected={r === value} onPress={() => onChange(r)} />)}
    </View>
  );
}
