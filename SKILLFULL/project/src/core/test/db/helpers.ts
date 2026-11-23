import { afterEach } from 'vitest';
import { fixedClock, setClock } from '../../src/clock';
import { openGymDatabase, type GymDatabase } from '../../src/db';
import { openNodeSqliteDriver, type NodeSqliteDriver } from '../../src/db/nodeSqliteDriver';

export const T0 = Date.UTC(2026, 0, 1, 10, 0, 0);

export interface TestDb {
  db: GymDatabase;
  driver: NodeSqliteDriver;
  clock: ReturnType<typeof fixedClock>;
}

const open: NodeSqliteDriver[] = [];

export function makeDb(path = ':memory:', start = T0): TestDb {
  const clock = fixedClock(start);
  setClock(clock);
  const driver = openNodeSqliteDriver(path);
  open.push(driver);
  return { db: openGymDatabase(driver), driver, clock };
}

afterEach(() => {
  setClock();
  while (open.length) {
    try {
      open.pop()!.close();
    } catch {
      /* already closed */
    }
  }
});

export const BENCH = 'builtin-bench-press';
export const SQUAT = 'builtin-back-squat';
export const ROW = 'builtin-barbell-row';
