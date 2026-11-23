import type { LogLevel } from '../config.js';

export type LogFields = Record<string, unknown>;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
}

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

/** Keys whose values are never written to logs (NFR-26/NFR-35: no secrets or PII in logs). */
const REDACT = /pass(word)?|token|secret|authorization|cookie|email|idtoken|key/i;

export function redact(value: unknown, depth = 0): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (value === null || typeof value !== 'object' || depth > 4) return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = REDACT.test(k) ? '[redacted]' : redact(v, depth + 1);
  }
  return out;
}

export interface LogRecord extends LogFields {
  level: Exclude<LogLevel, 'silent'>;
  msg: string;
  time: string;
}

/**
 * Minimal structured JSON logger (one JSON object per line). Sensitive keys are redacted.
 * `sink` is injectable so tests can capture output.
 */
export function createLogger(
  level: LogLevel,
  sink: (record: LogRecord) => void = (r) => {
    const line = JSON.stringify(r);
    if (r.level === 'error' || r.level === 'warn') process.stderr.write(line + '\n');
    else process.stdout.write(line + '\n');
  },
): Logger {
  const min = ORDER[level];
  const log = (lvl: Exclude<LogLevel, 'silent'>) => (msg: string, fields: LogFields = {}) => {
    if (ORDER[lvl] < min) return;
    sink({ ...(redact(fields) as LogFields), level: lvl, msg, time: new Date().toISOString() });
  };
  return { debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') };
}
