import type { ReactElement } from 'react';
import type { MessageKey } from './i18n';
import WorkoutScreen from './screens/workout/WorkoutScreen';
import TemplatesScreen from './screens/templates/TemplatesScreen';
import HistoryScreen from './screens/history/HistoryScreen';
import StatsScreen from './screens/stats/StatsScreen';
import SettingsScreen from './screens/settings/SettingsScreen';

export interface AppRoute {
  path: string;
  element: ReactElement;
  /** Set for routes shown as a bottom tab. */
  tab?: { label: MessageKey; icon: string };
}

// Central route table. Each tab owns a splat path; screens define their own nested <Routes> for sub-pages.
export const routes: AppRoute[] = [
  { path: '/workout/*', element: <WorkoutScreen />, tab: { label: 'nav.workout', icon: '🏋' } },
  { path: '/templates/*', element: <TemplatesScreen />, tab: { label: 'nav.templates', icon: '📋' } },
  { path: '/history/*', element: <HistoryScreen />, tab: { label: 'nav.history', icon: '🕘' } },
  { path: '/stats/*', element: <StatsScreen />, tab: { label: 'nav.stats', icon: '📈' } },
  { path: '/settings/*', element: <SettingsScreen />, tab: { label: 'nav.settings', icon: '⚙' } },
];

/** Link target for a route: its path without the splat. */
export const basePath = (r: AppRoute) => r.path.replace(/\/\*$/, '');
