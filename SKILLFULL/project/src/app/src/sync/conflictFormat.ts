/**
 * Turns a stored sync conflict (NFR-14) into readable text: which record, which version was kept
 * (this device / another device) and which field values the replaced version had.
 */
import { formatWeight, isTableName, type GymDatabase, type LocalSyncConflict, type TableName, type WeightUnit } from '@gym/core';
import { t, type TranslationKey } from '../i18n';
import { formatDate, formatTime } from '../utils/format';

export interface ConflictFieldChange {
  field: string;
  kept: string;
  replaced: string;
}

export interface ConflictDescription {
  id: string;
  /** e.g. "Workout “Push day”" */
  title: string;
  /** e.g. "Kept: version from this device (18 Nov 2026, 10:00)" */
  kept: string;
  replaced: string;
  changes: ConflictFieldChange[];
}

type Row = Record<string, unknown>;

const IGNORED = new Set(['id', 'createdAt', 'updatedAt', 'sessionId', 'sessionExerciseId', 'templateId', 'isBuiltIn']);
const WEIGHT_FIELDS = new Set(['weightKg', 'targetWeightKg']);
const TIME_FIELDS = new Set(['startedAt', 'endedAt']);
const BOOL_FIELDS = new Set(['completed']);

function fieldLabel(field: string): string {
  const key = `conflicts.field.${field}` as TranslationKey;
  const label = t(key);
  return label === key ? field : label;
}

function dateTime(ms: number): string {
  return `${formatDate(ms)}, ${formatTime(ms)}`;
}

function exerciseName(db: GymDatabase, id: unknown): string | null {
  if (typeof id !== 'string') return null;
  try {
    return db.exercises.getById(id)?.name ?? null;
  } catch {
    return null;
  }
}

export function formatConflictValue(db: GymDatabase, field: string, value: unknown, unit: WeightUnit): string {
  if (field === 'deletedAt') return value ? t('conflicts.value.deleted') : t('conflicts.value.notDeleted');
  if (value === null || value === undefined || value === '') return t('conflicts.value.empty');
  if (WEIGHT_FIELDS.has(field) && typeof value === 'number') return formatWeight(value, unit);
  if (TIME_FIELDS.has(field) && typeof value === 'number') return dateTime(value);
  if (BOOL_FIELDS.has(field)) return value === true || value === 1 || value === '1' ? t('conflicts.value.yes') : t('conflicts.value.no');
  if (field === 'exerciseId') return exerciseName(db, value) ?? String(value);
  return String(value);
}

function readCurrentRow(db: GymDatabase, table: TableName, id: string): Row | null {
  try {
    return db.driver.get<Row>(`SELECT * FROM "${table}" WHERE "id" = ?`, [id]) ?? null;
  } catch {
    return null;
  }
}

function recordTitle(db: GymDatabase, table: string, row: Row | null): string {
  const typeKey = `conflicts.table.${table}` as TranslationKey;
  const typeLabel = t(typeKey) === typeKey ? table : t(typeKey);
  const name =
    typeof row?.name === 'string' && row.name
      ? row.name
      : typeof row?.date === 'string'
        ? row.date
        : exerciseName(db, row?.exerciseId);
  return name ? t('conflicts.recordNamed', { type: typeLabel, name }) : typeLabel;
}

function same(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) => (v === true ? 1 : v === false ? 0 : v === undefined ? null : v);
  return norm(a) === norm(b);
}

export function describeConflict(db: GymDatabase, c: LocalSyncConflict, unit: WeightUnit): ConflictDescription {
  const current = isTableName(c.tableName) ? readCurrentRow(db, c.tableName, c.recordId) : null;
  const losing = c.losingRow;
  const thisDevice = t('conflicts.source.thisDevice');
  const otherDevice = t('conflicts.source.otherDevice');
  const keptSource = c.winner === 'local' ? thisDevice : otherDevice;
  const replacedSource = c.winner === 'local' ? otherDevice : thisDevice;
  const losingAt = typeof losing.updatedAt === 'number' ? dateTime(losing.updatedAt) : t('conflicts.value.empty');

  const fields = new Set([...Object.keys(current ?? {}), ...Object.keys(losing)]);
  const changes: ConflictFieldChange[] = [];
  for (const f of fields) {
    if (IGNORED.has(f)) continue;
    const kept = current?.[f];
    const replaced = losing[f];
    if (same(kept, replaced)) continue;
    changes.push({
      field: fieldLabel(f),
      kept: formatConflictValue(db, f, kept, unit),
      replaced: formatConflictValue(db, f, replaced, unit),
    });
  }
  return {
    id: c.id,
    title: recordTitle(db, c.tableName, current ?? losing),
    kept: t('conflicts.kept', { source: keptSource, time: dateTime(c.winningUpdatedAt) }),
    replaced: t('conflicts.replaced', { source: replacedSource, time: losingAt }),
    changes,
  };
}
