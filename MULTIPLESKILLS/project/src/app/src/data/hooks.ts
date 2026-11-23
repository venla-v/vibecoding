import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import type { MuscleGroup } from '../domain';
import { db } from './db';
import * as repo from './repo';

/** Minimal useLiveQuery: re-runs the query whenever the Dexie tables it read change. undefined while loading. */
export function useLiveQuery<T>(query: () => Promise<T>, deps: unknown[]): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: (e) => console.error(e) });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

export const useExercises = (filter: { search?: string; muscleGroup?: MuscleGroup } = {}) =>
  useLiveQuery(() => repo.listExercises(filter), [filter.search, filter.muscleGroup]);
export const useTemplates = () => useLiveQuery(repo.listTemplates, []);
export const useTemplate = (id: string | undefined) => useLiveQuery(async () => (id ? repo.getTemplate(id) : undefined), [id]);
/** undefined while loading, null when there is no active session. */
export const useActiveSession = () => useLiveQuery(async () => (await repo.getActiveSession()) ?? null, []);
export const useFinishedSessions = () => useLiveQuery(repo.listFinishedSessions, []);
export const useSession = (id: string | undefined) => useLiveQuery(async () => (id ? repo.getSession(id) : undefined), [id]);
export const useBodyweight = () => useLiveQuery(repo.listBodyweight, []);
export const useSettings = () => useLiveQuery(repo.getSettings, []);

/** id -> name for exercises and templates, including deleted ones so old workouts keep their labels. */
export function useNames() {
  return useLiveQuery(async () => {
    const [ex, tpl] = await Promise.all([db.exercises.toArray(), db.templates.toArray()]);
    return {
      exercise: new Map(ex.map((x) => [x.id, x.name])),
      template: new Map(tpl.map((x) => [x.id, x.name])),
    };
  }, []);
}
