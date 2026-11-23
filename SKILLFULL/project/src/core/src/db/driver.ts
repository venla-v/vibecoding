/**
 * Minimal synchronous SQL driver abstraction.
 *
 * Implemented by:
 * - the Expo app with expo-sqlite's sync API (openDatabaseSync → execSync / runSync /
 *   getFirstSync / getAllSync / withTransactionSync),
 * - Node tests / tools with the built-in `node:sqlite` module (see nodeSqliteDriver.ts,
 *   exposed as the `@gym/core/node-sqlite` subpath so it never enters the RN bundle).
 *
 * Synchronous on purpose: every mutation is persisted before the call returns, so
 * nothing lives only in memory (FR-13, NFR-13).
 */
export type SqlValue = string | number | null | Uint8Array;

export interface RunResult {
  changes: number;
}

export interface SqlDriver {
  /** Execute one or more statements without parameters (DDL, PRAGMA). */
  exec(sql: string): void;
  /** Execute a single parameterised statement. */
  run(sql: string, params?: readonly SqlValue[]): RunResult;
  /** First row of a query, or undefined. */
  get<T>(sql: string, params?: readonly SqlValue[]): T | undefined;
  /** All rows of a query. */
  all<T>(sql: string, params?: readonly SqlValue[]): T[];
  /**
   * Run `fn` inside a transaction: commit if it returns, roll back and rethrow if it throws.
   * Callers in core never nest calls (see Store.tx), so drivers need not support nesting.
   */
  transaction<T>(fn: () => T): T;
}
