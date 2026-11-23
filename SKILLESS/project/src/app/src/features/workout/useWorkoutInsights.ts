import { useMemo, useRef } from 'react';
import {
  buildLastPerformanceIndex,
  detectSessionPrs,
  isFinishedSession,
  type LastPerformance,
  type SessionPrs,
  type WorkoutSession,
} from '@workout/core';
import { selectAllSessions, useAppStore } from '@/store';

/**
 * Finished sessions as an array that keeps its identity while only the active session changes.
 * Logging a set replaces the sessions map, but the finished history stays the same objects, so
 * the derived indexes below are rebuilt only when history really changes (NFR-9).
 */
function useStableFinishedSessions(): WorkoutSession[] {
  const all = useAppStore(selectAllSessions);
  const ref = useRef<WorkoutSession[]>([]);
  const finished = all.filter(isFinishedSession);
  const prev = ref.current;
  if (prev.length !== finished.length || finished.some((s, i) => s !== prev[i])) ref.current = finished;
  return ref.current;
}

export interface WorkoutInsights {
  /** exerciseId → sets from the last finished session with that exercise (FR-18). */
  lastPerformance: Map<string, LastPerformance>;
  /** PRs of completed sets in the session (FR-20). */
  prs: SessionPrs;
}

/** "Last time" results and PR detection for a session, via core history/records functions. */
export function useWorkoutInsights(session: WorkoutSession | undefined): WorkoutInsights {
  const history = useStableFinishedSessions();
  const id = session?.id;
  const startedAt = session?.startedAt;

  const lastPerformance = useMemo(
    () => (id ? buildLastPerformanceIndex(history, { excludeSessionId: id, before: startedAt }) : new Map<string, LastPerformance>()),
    [history, id, startedAt],
  );

  // Only sessions containing one of this workout's exercises matter for its PRs.
  const exerciseKey = session ? Array.from(new Set(session.exercises.map((e) => e.exerciseId))).sort().join('|') : '';
  const relevant = useMemo(() => {
    const ids = new Set(exerciseKey.split('|'));
    return history.filter((s) => s.exercises.some((e) => ids.has(e.exerciseId)));
  }, [history, exerciseKey]);

  const prs = useMemo<SessionPrs>(
    () => (session ? detectSessionPrs(relevant, session) : { sets: [], sessionVolume: [], bySetId: new Map() }),
    [relevant, session],
  );

  return { lastPerformance, prs };
}
