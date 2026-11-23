import { openGymDatabase, type GymDatabase } from '@gym/core';
import { openNodeSqliteDriver } from '@gym/core/node-sqlite';

/** In-memory GymDatabase over node:sqlite for component tests (no expo-sqlite native module). */
export function createTestDatabase(): GymDatabase {
  return openGymDatabase(openNodeSqliteDriver(':memory:'));
}
