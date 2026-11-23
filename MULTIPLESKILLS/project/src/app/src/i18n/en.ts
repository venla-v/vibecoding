import { templatesEn } from './templates.en';
import { statsEn } from './stats.en';
import { workoutEn } from './workout.en';
import { historyEn } from './history.en';
import { settingsEn } from './settings.en';

export const en = {
  'app.title': 'Workout',
  'nav.label': 'Main',
  'nav.workout': 'Workout',
  'nav.templates': 'Templates',
  'nav.history': 'History',
  'nav.stats': 'Stats',
  'nav.settings': 'Settings',
  'screen.comingSoon': 'Coming soon.',
  // Plural forms, looked up with plural(n, 'count.x') (Intl.PluralRules categories).
  'count.exercises.one': '{count} exercise',
  'count.exercises.other': '{count} exercises',
  'count.sets.one': '{count} set',
  'count.sets.other': '{count} sets',
  'count.reps.one': '{count} rep',
  'count.reps.other': '{count} reps',
  'count.workouts.one': '{count} workout',
  'count.workouts.other': '{count} workouts',
  ...templatesEn,
  ...statsEn,
  ...workoutEn,
  ...historyEn,
  ...settingsEn,
};

export type MessageKey = keyof typeof en;
