#!/usr/bin/env node
// Logging hook for the case study.
// Reads one hook event (JSON) from stdin and appends one line to .claude/logs/events.jsonl.
// It never blocks or changes what the agents do: it always exits 0, and its own
// errors go to .claude/logs/hook-errors.log.

const fs = require('fs');
const path = require('path');

const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const logDir = path.join(projectDir, '.claude', 'logs');
const eventsFile = path.join(logDir, 'events.jsonl');
const errorsFile = path.join(logDir, 'hook-errors.log');

const MAX_STRING = 2000; // long strings are shortened so the log stays readable

function shorten(value, depth = 0) {
  if (typeof value === 'string') {
    return value.length > MAX_STRING
      ? value.slice(0, MAX_STRING) + `… [truncated, ${value.length} chars]`
      : value;
  }
  if (Array.isArray(value)) return value.map((v) => shorten(v, depth + 1));
  if (value && typeof value === 'object') {
    if (depth > 6) return '[nested object omitted]';
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = shorten(v, depth + 1);
    return out;
  }
  return value;
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => (raw += chunk));
process.stdin.on('end', () => {
  try {
    fs.mkdirSync(logDir, { recursive: true });
    const input = raw.trim() ? JSON.parse(raw) : {};

    const {
      hook_event_name, session_id, agent_id, agent_type,
      tool_name, tool_use_id, tool_input, tool_response,
      transcript_path, cwd, ...rest
    } = input;

    const entry = {
      ts: new Date().toISOString(),
      event: hook_event_name || 'unknown',
      session_id: session_id ?? null,
      agent_id: agent_id ?? null,
      agent_type: agent_type || 'main', // no agent_type = main agent
      tool_name: tool_name ?? null,
      tool_use_id: tool_use_id ?? null,
      tool_input: tool_input === undefined ? null : shorten(tool_input),
      tool_response: tool_response === undefined ? null : shorten(tool_response),
      guard: null,
      extra: shorten(rest), // prompt text, errors, stop reasons, etc.
    };

    fs.appendFileSync(eventsFile, JSON.stringify(entry) + '\n');
  } catch (err) {
    try {
      fs.mkdirSync(logDir, { recursive: true });
      fs.appendFileSync(errorsFile, `${new Date().toISOString()} ${err && err.stack ? err.stack : err}\n`);
    } catch (_) {}
  }
  process.exit(0);
});