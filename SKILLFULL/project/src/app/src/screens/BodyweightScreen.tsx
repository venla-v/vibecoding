import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  bodyweightSeries,
  formatWeight,
  getTimeRange,
  isoDateToEpoch,
  parseWeightInput,
  toDisplayWeight,
  type BodyweightEntry,
  type TimeRangeKey,
} from '@gym/core';
import { AppText, Button, Screen } from '../components';
import { LabeledTextField } from '../components/LabeledTextField';
import { LineChart, TimeRangeSelector } from '../components/charts';
import { useDbMutation, useDbQuery } from '../db/DatabaseProvider';
import { toIsoDate, useNow, useWeightUnit } from '../hooks/useHistoryData';
import { getLocale, t } from '../i18n';
import type { RootStackScreenProps } from '../navigation/types';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { confirmDestructive } from '../utils/confirm';
import { formatDate } from '../utils/format';

function entryDateLabel(date: string): string {
  const ms = isoDateToEpoch(date);
  return ms == null ? date : formatDate(ms);
}

/** FR-26: log bodyweight, list/edit/delete entries, graph over the selected range (FR-30). */
export function BodyweightScreen(_props: RootStackScreenProps<'Bodyweight'>) {
  const { colors } = useTheme();
  const unit = useWeightUnit();
  const mutate = useDbMutation();
  const entries = useDbQuery((db) => db.bodyweight.list());
  const [rangeKey, setRangeKey] = useState<TimeRangeKey>('6months');
  const nowMs = useNow([rangeKey]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState(() => toIsoDate(nowMs));
  const [weight, setWeight] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);
  const [weightError, setWeightError] = useState<string | null>(null);

  const earliest = entries.length > 0 ? isoDateToEpoch(entries[0]!.date) : null;
  const range = useMemo(() => getTimeRange(rangeKey, nowMs, earliest), [rangeKey, nowMs, earliest]);
  const points = useMemo(() => bodyweightSeries(entries, range), [entries, range]);
  const newestFirst = useMemo(() => [...entries].reverse(), [entries]);

  const resetForm = () => {
    setEditingId(null);
    setDate(toIsoDate(nowMs));
    setWeight('');
    setDateError(null);
    setWeightError(null);
  };

  const submit = () => {
    const dateOk = isoDateToEpoch(date.trim()) != null;
    const kg = parseWeightInput(weight, unit);
    const weightOk = kg != null && kg > 0 && kg <= 1000;
    setDateError(dateOk ? null : t('bodyweight.errorDate'));
    setWeightError(weightOk ? null : t('bodyweight.errorWeight'));
    if (!dateOk || !weightOk) return;
    mutate((db) => (editingId ? db.bodyweight.update(editingId, { date: date.trim(), weightKg: kg }) : db.bodyweight.add(date.trim(), kg)));
    resetForm();
  };

  const startEdit = (e: BodyweightEntry) => {
    setEditingId(e.id);
    setDate(e.date);
    setWeight(String(toDisplayWeight(e.weightKg, unit)));
    setDateError(null);
    setWeightError(null);
  };

  const remove = (e: BodyweightEntry) => {
    const label = entryDateLabel(e.date);
    confirmDestructive(t('bodyweight.deleteTitle'), t('bodyweight.deleteMessage', { date: label }), () => {
      mutate((db) => db.bodyweight.delete(e.id));
      if (editingId === e.id) resetForm();
    });
  };

  const display = (v: number) => {
    const r = Math.round(v * 10) / 10;
    return `${Number.isInteger(r) ? r : r.toFixed(1)} ${unit}`;
  };
  const values = points.map((p) => p.weightKg);
  const latest = points[points.length - 1];
  const a11y = latest
    ? t('bodyweight.a11y', {
        latest: formatWeight(latest.weightKg, unit),
        min: formatWeight(Math.min(...values), unit),
        max: formatWeight(Math.max(...values), unit),
        count: points.length,
      })
    : t('bodyweight.chartEmpty');

  return (
    <Screen testID="screen-bodyweight">
      <View style={[styles.form, { borderColor: colors.border }]}>
        {editingId ? <AppText testID="bodyweight-editing">{t('bodyweight.editing', { date: entryDateLabel(date) })}</AppText> : null}
        <LabeledTextField
          testID="bodyweight-date"
          label={t('bodyweight.date')}
          value={date}
          onChangeText={setDate}
          error={dateError}
          autoCapitalize="none"
          autoCorrect={false}
          inputMode="numeric"
        />
        <LabeledTextField
          testID="bodyweight-weight"
          label={t('bodyweight.weight', { unit })}
          value={weight}
          onChangeText={setWeight}
          error={weightError}
          keyboardType="decimal-pad"
          onSubmitEditing={submit}
        />
        <View style={styles.row}>
          <Button testID="bodyweight-submit" title={editingId ? t('bodyweight.saveEdit') : t('bodyweight.add')} onPress={submit} />
          {editingId ? <Button testID="bodyweight-cancel-edit" variant="secondary" title={t('bodyweight.cancelEdit')} onPress={resetForm} /> : null}
        </View>
      </View>

      <AppText variant="title">{t('bodyweight.chartTitle')}</AppText>
      <TimeRangeSelector value={rangeKey} onChange={setRangeKey} testID="bodyweight-range" />
      <LineChart
        testID="chart-bodyweight"
        series={[
          {
            id: 'bw',
            label: t('bodyweight.series'),
            color: colors.primary,
            style: 'solid',
            points: points.map((p) => ({ t: p.t, value: toDisplayWeight(p.weightKg, unit) })),
          },
        ]}
        accessibilityLabel={a11y}
        emptyText={t('bodyweight.chartEmpty')}
        formatValue={display}
        formatTime={(ms) => new Date(ms).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric', year: '2-digit' })}
      />

      <AppText variant="title">{t('bodyweight.entries')}</AppText>
      {newestFirst.length === 0 ? (
        <AppText variant="muted" testID="bodyweight-empty">
          {t('bodyweight.empty')}
        </AppText>
      ) : (
        newestFirst.map((e) => {
          const label = entryDateLabel(e.date);
          return (
            <View key={e.id} style={[styles.entry, { borderColor: colors.border }]} testID={`bodyweight-entry-${e.id}`}>
              <AppText style={styles.entryText}>{t('bodyweight.entry', { date: label, weight: formatWeight(e.weightKg, unit) })}</AppText>
              <View style={styles.row}>
                <Button
                  testID={`bodyweight-edit-${e.id}`}
                  variant="secondary"
                  title={t('bodyweight.edit')}
                  accessibilityLabel={t('bodyweight.editLabel', { date: label })}
                  onPress={() => startEdit(e)}
                />
                <Button
                  testID={`bodyweight-delete-${e.id}`}
                  variant="destructive"
                  title={t('bodyweight.delete')}
                  accessibilityLabel={t('bodyweight.deleteLabel', { date: label })}
                  onPress={() => remove(e)}
                />
              </View>
            </View>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm, paddingBottom: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  entry: { paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: spacing.xs },
  entryText: { flexShrink: 1 },
});
