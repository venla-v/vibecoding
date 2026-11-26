import { expect, test } from '@playwright/test';
import { acceptDialogs, field, createTemplate, openApp, setButton, startTemplateWorkout, tab } from './helpers';

// FR-13: an active workout survives a reload (app restart) with its logged sets.
test('active workout is resumable after a reload', async ({ page }) => {
  acceptDialogs(page);
  await openApp(page);
  await createTemplate(page, 'Legs', [{ pick: 'Squat · Legs', name: 'Squat', sets: 2, reps: 5, weight: 100 }]);
  await startTemplateWorkout(page, 'Legs');

  await field(page, 'Set 1 reps, Squat').fill('6');
  await setButton(page, 1, 'Squat').click();
  await expect(setButton(page, 1, 'Squat')).toHaveText(/Done/);

  await page.reload();
  await tab(page, 'Workout');
  await expect(page.getByText('Workout in progress')).toBeVisible();
  await page.getByRole('button', { name: 'Resume workout' }).click();

  await expect(field(page, 'Set 1 reps, Squat')).toHaveValue('6');
  await expect(setButton(page, 1, 'Squat')).toHaveText(/Done/);
  await expect(setButton(page, 2, 'Squat')).toHaveText(/Log/);
  await expect(field(page, 'Set 2 weight (kg), Squat')).toHaveValue('100');
});
