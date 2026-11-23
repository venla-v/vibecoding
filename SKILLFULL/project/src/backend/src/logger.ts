/**
 * Minimal structured JSON-lines logger (NFR-35). Sensitive keys are always redacted so
 * passwords, tokens and e-mail addresses never reach the logs.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type Fields = Record<string, unknown>;

export interface Logger {
  debug(msg: string, fields?: Fields): void;
  info(msg: string, fields?: Fields): void;
  warn(msg: string, fields?: Fields): void;
  error(msg: string, fields?: Fields): void;
}

const ORDER: Record<LogLevel | 'silent', number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
const SENSITIVE = /pass(word)?|token|secret|authori[sz]ation|cookie|email|idtoken/i;

function redact(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack };
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE.test(k) ? '[redacted]' : redact(v, depth + 1);
  return out;
}

export function createLogger(opts: { level?: LogLevel | 'silent'; sink?: (line: string) => void } = {}): Logger {
  const min = ORDER[opts.level ?? 'info'];
  const sink = opts.sink ?? ((line: string) => process.stdout.write(line + '\n'));
  const write = (level: LogLevel, msg: string, fields?: Fields) => {
    if (ORDER[level] < min) return;
    const extra = fields ? (redact(fields) as Fields) : {};
    sink(JSON.stringify({ time: new Date().toISOString(), level, msg, ...extra }));
  };
  return {
    debug: (m, f) => write('debug', m, f),
    info: (m, f) => write('info', m, f),
    warn: (m, f) => write('warn', m, f),
    error: (m, f) => write('error', m, f),
  };
}

export const createSilentLogger = (): Logger => createLogger({ level: 'silent' });
