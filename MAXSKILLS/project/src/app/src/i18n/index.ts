import app from './en.json';
import common from './en/common.json';
import workout from './en/workout.json';
import templates from './en/templates.json';
import history from './en/history.json';
import stats from './en/stats.json';
import settings from './en/settings.json';
import privacy from './en/privacy.json';

// Each area owns one file so parallel screen work edits different files.
const messages: Record<string, unknown> = { ...app, common, workout, templates, history, stats, settings, privacy };

export function t(key: string, params?: Record<string, string | number>): string {
  const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], messages);
  if (typeof value !== 'string') {
    if (process.env.NODE_ENV !== 'production') console.warn(`[i18n] missing key: ${key}`);
    return key;
  }
  return params ? value.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m)) : value;
}
