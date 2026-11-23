/**
 * English string catalog (NFR-7). One file per app area so screens can be built in parallel:
 * add your strings to the file of your area only. Another language = a new folder with the same
 * shape typed as `Catalog` (see ../types.ts) and an entry in ../index.ts `catalogs`.
 */
import account from './account';
import bodyweight from './bodyweight';
import common from './common';
import errors from './errors';
import exercises from './exercises';
import history from './history';
import settings from './settings';
import stats from './stats';
import tabs from './tabs';
import templates from './templates';
import workout from './workout';

export const en = {
  common,
  tabs,
  workout,
  templates,
  history,
  stats,
  settings,
  account,
  bodyweight,
  exercises,
  errors,
} as const;
