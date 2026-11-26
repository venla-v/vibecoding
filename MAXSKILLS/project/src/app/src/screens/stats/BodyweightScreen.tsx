import {
  bodyweightSeries, BodyweightValidationError, deleteBodyweight, formatWeight, fromDisplayWeight, toDisplayWeight, upsertBodyweight,
  type StatsRange,
} from '@workout/core';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, confirmAction, EmptyState, Heading, NumberField, Screen, TextField } from '../../components';
import { fromSeries } from '../../components/charts/Chart';
import { LineChart } from '../../components/charts/LineChart';
import { RangeSelector } from '../../components/charts/RangeSelector';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import type { StatsScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

const pad = (n: number) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

export default function BodyweightScreen(_props: StatsScreenProps<'Bodyweight'>) {
  const { repo, version, unit, upsert } = useAppData();
  const { colors, fontSize, spacing } = useTheme();
  const [range, setRange] = useState<StatsRange>('6months');
  const [date, setDate] = useState(today);
  const [weightText, setWeightText] = useState('');
  const [weight, setWeight] = useState<number | null>(null);
  const [error, setError] = useState<{ field: 'date' | 'weight'; message: string } | null>(null);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { entries, points } = useMemo(() => {
    const list = repo.list('bodyweights');
    return {
      entries: [...list].sort((a, b) => b.date.localeCompare(a.date)),
      points: fromSeries(bodyweightSeries(list, range, new Date()), (kg) => toDisplayWeight(kg, unit)),
    };
  }, [repo, version, range, unit]);

  const weightError = () => t('stats.bodyweight.invalidWeight', { min: toDisplayWeight(20, unit), max: toDisplayWeight(500, unit), unit });
  async function save() {
    try {
      // getAll includes tombstones so re-adding a deleted date revives the same record.
      const next = upsertBodyweight(repo.getAll('bodyweights'), date.trim(), weight === null ? NaN : fromDisplayWeight(weight, unit));
      setError(null);
      await upsert('bodyweights', next.find((e) => e.date === date.trim())!);
      setWeightText('');
      setWeight(null);
    } catch (e) {
      if (!(e instanceof BodyweightValidationError)) throw e;
      setError(e.code === 'invalid-date' ? { field: 'date', message: t('stats.bodyweight.invalidDate') } : { field: 'weight', message: weightError() });
    }
  }
  async function remove(id: string, day: string) {
    if (!(await confirmAction(t('stats.bodyweight.deleteTitle'), t('stats.bodyweight.deleteMessage', { date: day }), t('common.delete')))) return;
    await upsert('bodyweights', deleteBodyweight(repo.getAll('bodyweights'), id).find((e) => e.id === id)!);
  }

  return (
    <Screen>
      <Heading>{t('stats.bodyweight.title')}</Heading>
      <TextField label={t('stats.bodyweight.date')} value={date} onChangeText={setDate} autoCapitalize="none" error={error?.field === 'date' ? error.message : undefined} />
      <NumberField label={t('stats.bodyweight.weight', { unit })} accessibilityLabel={t('stats.bodyweight.weight', { unit })} text={weightText}
        onChangeValue={(s, v) => { setWeightText(s); setWeight(v); }} error={error?.field === 'weight' ? error.message : undefined} />
      <Button title={t('stats.bodyweight.save')} onPress={save} />

      <RangeSelector value={range} onChange={setRange} />
      <LineChart title={t('stats.bodyweight.chart')} series={[{ id: 'bw', label: t('stats.bodyweight.chart'), points }]} formatY={(y) => `${Math.round(y * 10) / 10} ${unit}`} />

      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: fontSize.large, fontWeight: '600' }}>{t('stats.bodyweight.entries')}</Text>
      {!entries.length && <EmptyState message={t('stats.bodyweight.empty')} />}
      {entries.map((e) => (
        <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
          <Text style={{ color: colors.text, fontSize: fontSize.body }}>{t('stats.bodyweight.row', { date: e.date, weight: formatWeight(e.weightKg, unit) })}</Text>
          <Button variant="danger" title={t('common.delete')} accessibilityLabel={t('stats.bodyweight.delete', { date: e.date })} onPress={() => remove(e.id, e.date)} />
        </View>
      ))}
    </Screen>
  );
}
