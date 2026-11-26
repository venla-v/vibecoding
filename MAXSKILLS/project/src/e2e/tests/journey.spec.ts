import { expect, test } from '@playwright/test';
import { acceptDialogs, field, createTemplate, finishWorkout, openApp, PUSH_DAY, setButton, startTemplateWorkout, tab } from './helpers';

// AC-2 (core journey), AC-3 (previous results + pre-fill), NFR-1 (≤ 3 taps per set), NFR-3 (works without an account).
test('template → workout → history → stats, then previous results on the next workout', async ({ page }) => {
  acceptDialogs(page);
  await openApp(page);
  await createTemplate(page, 'Push day', PUSH_DAY);

  await startTemplateWorkout(page, 'Push day');
  await expect(page.getByText('No previous results.')).toHaveCount(2);
  for (const ex of PUSH_DAY) {
    for (let n = 1; n <= ex.sets; n++) {
      // FR-12: sets are pre-filled from the template plan.
      await expect(field(page, `Set ${n} reps, ${ex.name}`)).toHaveValue(String(ex.reps));
      await expect(field(page, `Set ${n} weight (kg), ${ex.name}`)).toHaveValue(String(ex.weight));
    }
  }

  // Deviate from the plan on one set so AC-3 checks logged values, not just the template.
  await field(page, 'Set 2 weight (kg), Bench Press').fill('62.5');

  // NFR-1: logging a pre-filled set is one tap.
  let taps = 0;
  await setButton(page, 1, 'Bench Press').click(); taps++;
  await expect(setButton(page, 1, 'Bench Press')).toHaveText(/Done/);
  expect(taps).toBeLessThanOrEqual(3);

  for (const [n, name] of [[2, 'Bench Press'], [1, 'Overhead Press'], [2, 'Overhead Press']] as const) {
    await setButton(page, n, name).click();
    await expect(setButton(page, n, name)).toHaveText(/Done/);
  }
  await finishWorkout(page);

  await tab(page, 'History');
  await expect(page.getByRole('button', { name: /^Open workout Push day/ })).toHaveCount(1);
  await expect(page.getByText('2 exercise(s) · 4 sets')).toBeVisible();

  await tab(page, 'Stats');
  await expect(page.getByText('Workouts in this period: 1')).toBeVisible();

  // AC-3: the next workout from the same template shows last time's results and pre-fills them.
  await startTemplateWorkout(page, 'Push day');
  await expect(page.getByText('Last time: 8 × 60 kg, 8 × 62.5 kg').filter({ visible: true })).toBeVisible();
  await expect(page.getByText('Last time: 2 × 10 @ 40 kg').filter({ visible: true })).toBeVisible();
  await expect(field(page, 'Set 1 weight (kg), Bench Press')).toHaveValue('60');
  await expect(field(page, 'Set 2 weight (kg), Bench Press')).toHaveValue('62.5');
  await expect(field(page, 'Set 2 reps, Overhead Press')).toHaveValue('10');
});
