import { nowIso, type Settings, type Unit } from '@workout/core';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { t } from '../i18n';
import { logError } from '../logger';
import { useTheme } from '../theme';
import { Repository, type CollectionName, type CollectionTypes } from './repository';
import { asyncStorage, type KeyValueStorage } from './storage';

export interface AppData {
  repo: Repository;
  /** Increments after every write so consumers re-render. */
  version: number;
  settings: Settings;
  unit: Unit;
  upsert<C extends CollectionName>(c: C, record: CollectionTypes[C]): Promise<void>;
  upsertMany<C extends CollectionName>(c: C, records: CollectionTypes[C][]): Promise<void>;
  setUnit(unit: Unit): Promise<void>;
}

const Ctx = createContext<AppData | null>(null);

export function AppDataProvider({ storage = asyncStorage, children }: { storage?: KeyValueStorage; children: ReactNode }) {
  const [repo, setRepo] = useState<Repository | null>(null);
  const [version, setVersion] = useState(0);
  const { colors } = useTheme();

  useEffect(() => {
    Repository.load(storage).then(setRepo, (err) => logError(err, 'AppDataProvider.load'));
  }, [storage]);

  const upsertMany = useCallback(
    async <C extends CollectionName>(c: C, records: CollectionTypes[C][]) => {
      await repo!.upsertMany(c, records);
      setVersion((v) => v + 1);
    },
    [repo],
  );

  const value = useMemo<AppData | null>(() => {
    if (!repo) return null;
    const settings = repo.getSettings();
    return {
      repo, version, settings, unit: settings.unit, upsertMany,
      upsert: (c, record) => upsertMany(c, [record]),
      setUnit: (unit) => upsertMany('settings', [{ ...settings, unit, updatedAt: nowIso() }]),
    };
  }, [repo, version, upsertMany]);

  if (!value) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
        <Text style={{ color: colors.text }}>{t('app.loading')}</Text>
      </View>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppData(): AppData {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppData must be used inside AppDataProvider');
  return v;
}
