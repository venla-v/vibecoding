import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  bodyweightSeries,
  isValidDateString,
  localDateString,
  type BodyweightEntry,
  type TimeRange,
} from '@workout/core';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorText,
  IconButton,
  ListItem,
  NumberField,
  ScreenContainer,
  SegmentedControl,
  TextField,
  useToast,
} from '@/components';
import { LineChart, type LineSeries } from '@/components/charts';
import { useWeightFormat } from '@/hooks';
import { errorMessage, formatDate, formatNumber, useT } from '@/i18n';
import { selectBodyweight, useAppActions, useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { localUtcOffsetMinutes, rangeOptions } from '../stats/format';

function today(): string {
  return localDateString(Date.now(), localUtcOffsetMinutes());
}

/** Calendar date `YYYY-MM-DD` → readable date (no time zone shift). */
function formatDay(date: string): string {
  return formatDate(`${date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' });
}

function dayMs(date: string): number {
  return new Date(`${date}T00:00:00Z`).getTime();
}

const formatAxisDay = (ms: number) => formatDate(new Date(ms), { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' });

/** Bodyweight log with graph (FR-26) and time range (FR-30). Route: /bodyweight */
export function BodyweightScreen() {
  const t = useT();
  const { spacing } = useTheme();
  const wf = useWeightFormat();
  const actions = useAppActions();
  const toast = useToast();
  const entries = useAppStore(selectBodyweight);

  const latest = entries[entries.length - 1];
  const [date, setDate] = useState(today);
  const [weightText, setWeightText] = useState(() => (latest ? wf.toInputText(latest.weightKg) : ''));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | undefined>();
  const [weightError, setWeightError] = useState<string | undefined>();
  const [saveError, setSaveError] = useState<string | undefined>();
  const [range, setRange] = useState<TimeRange>('6months');

  const series = useMemo<LineSeries[]>(() => {
    const pts = bodyweightSeries(entries, { range, now: Date.now(), utcOffsetMinutes: localUtcOffsetMinutes() });
    return [
      {
        id: 'bw',
        label: t('bodyweight.series'),
        marker: 'circle',
        points: pts.map((p) => ({ x: dayMs(p.date), y: wf.toDisplay(p.weightKg) })),
      },
    ];
  }, [entries, range, wf, t]);

  const fmtAxis = useCallback((v: number) => formatNumber(v, { maximumFractionDigits: 1 }), []);
  const fmtValue = useCallback((v: number) => `${formatNumber(v, { maximumFractionDigits: 1 })} ${wf.unit}`, [wf.unit]);

  const resetForm = () => {
    setEditingId(null);
    setDate(today());
    setDateError(undefined);
    setWeightError(undefined);
  };

  const onSave = () => {
    setSaveError(undefined);
    const d = date.trim();
    const kg = wf.parse(weightText);
    const dErr = isValidDateString(d) ? undefined : t('bodyweight.invalidDate');
    const wErr = kg !== null && kg > 0 ? undefined : t('bodyweight.invalidWeight');
    setDateError(dErr);
    setWeightError(wErr);
    if (dErr || wErr || kg === null) return;
    try {
      if (editingId) actions.updateBodyweight(editingId, { date: d, weightKg: kg });
      else actions.logBodyweight({ date: d, weightKg: kg });
      toast.show({ message: t('bodyweight.saved') });
      resetForm();
    } catch (e) {
      setSaveError(errorMessage(e));
    }
  };

  const onEdit = (e: BodyweightEntry) => {
    setEditingId(e.id);
    setDate(e.date);
    setWeightText(wf.toInputText(e.weightKg));
    setDateError(undefined);
    setWeightError(undefined);
  };

  const onDelete = (e: BodyweightEntry) => {
    try {
      const previous = actions.deleteBodyweight(e.id);
      if (editingId === e.id) resetForm();
      toast.showUndo(t('bodyweight.deleted', { date: formatDay(e.date) }), () => actions.restoreRecord('bodyweight', previous));
    } catch (err) {
      setSaveError(errorMessage(err));
    }
  };

  const newestFirst = useMemo(() => entries.slice().reverse(), [entries]);

  return (
    <ScreenContainer testID="screen-bodyweight">
      <Card>
        <AppText variant="heading">{editingId ? t('bodyweight.editTitle') : t('bodyweight.formTitle')}</AppText>
        <TextField
          label={t('bodyweight.date')}
          value={date}
          onChangeText={setDate}
          error={dateError}
          autoCapitalize="none"
          inputMode="numeric"
          testID="bodyweight-date"
        />
        <NumberField
          label={t('bodyweight.weight')}
          value={weightText}
          onChangeText={setWeightText}
          decimal
          unit={wf.unit}
          error={weightError}
          onStep={(dir) => {
            const cur = wf.parse(weightText) ?? latest?.weightKg ?? 0;
            const next = Math.max(0, cur + dir * (wf.unit === 'kg' ? 0.5 : wf.toKg(1)));
            setWeightText(wf.toInputText(next));
          }}
          testID="bodyweight-weight"
        />
        {saveError ? <ErrorText>{saveError}</ErrorText> : null}
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Button
            label={editingId ? t('bodyweight.update') : t('bodyweight.save')}
            icon="checkmark"
            onPress={onSave}
            style={{ flexGrow: 1 }}
            testID="bodyweight-save"
          />
          {editingId ? <Button label={t('bodyweight.cancelEdit')} variant="secondary" onPress={resetForm} testID="bodyweight-cancel" /> : null}
        </View>
      </Card>

      <SegmentedControl label={t('stats.rangeLabel')} options={rangeOptions()} value={range} onChange={setRange} testID="bodyweight-range" />
      <LineChart
        title={t('bodyweight.chartTitle')}
        series={series}
        formatX={formatAxisDay}
        formatY={fmtAxis}
        formatValue={fmtValue}
        unit={wf.unit}
        testID="bodyweight-chart"
      />

      <View>
        <AppText variant="heading">{t('bodyweight.listTitle')}</AppText>
        {newestFirst.length === 0 ? (
          <EmptyState icon="body-outline" title={t('bodyweight.emptyTitle')} message={t('bodyweight.emptyMessage')} testID="bodyweight-empty" />
        ) : (
          newestFirst.map((e) => {
            const day = formatDay(e.date);
            return (
              <ListItem
                key={e.id}
                title={wf.format(e.weightKg)}
                subtitle={day}
                testID={`bodyweight-entry-${e.date}`}
                right={
                  <View style={{ flexDirection: 'row' }}>
                    <IconButton icon="create-outline" accessibilityLabel={t('bodyweight.editEntry', { date: day })} onPress={() => onEdit(e)} testID={`bodyweight-edit-${e.date}`} />
                    <IconButton
                      icon="trash-outline"
                      tone="danger"
                      accessibilityLabel={t('bodyweight.deleteEntry', { date: day })}
                      onPress={() => onDelete(e)}
                      testID={`bodyweight-delete-${e.date}`}
                    />
                  </View>
                }
              />
            );
          })
        )}
      </View>
    </ScreenContainer>
  );
}
