import { randomUUID } from 'expo-crypto';
import { openGymDatabase, setIdSource, type GymDatabase } from '@gym/core';
import { openExpoSqliteDriver } from './expoSqliteDriver';

/**
 * Hermes may lack `crypto.randomUUID`; core's fallback then uses getRandomValues or
 * Math.random. Prefer expo-crypto's CSPRNG-backed randomUUID in that case.
 */
export function configureIdSource(): void {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof c?.randomUUID !== 'function') setIdSource(() => randomUUID());
}

/** Startup path (NFR-8): synchronous open + migrations, no async waterfall. */
export function openAppDatabase(): GymDatabase {
  configureIdSource();
  return openGymDatabase(openExpoSqliteDriver());
}
