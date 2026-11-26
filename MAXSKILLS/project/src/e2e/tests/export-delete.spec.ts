import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { acceptDialogs, field, completeAllSets, createTemplate, finishWorkout, openApp, register, signIn, startTemplateWorkout, tab, uniqueEmail } from './helpers';

const PLAN = [{ pick: 'Deadlift · Back', name: 'Deadlift', sets: 1, reps: 5, weight: 140 }];

// AC-6 / FR-34 / FR-35: export CSV, privacy policy reachable, account deletion clears server and device.
test('export CSV, read privacy policy, delete account', async ({ page }) => {
  acceptDialogs(page);
  await openApp(page);
  await createTemplate(page, 'Pull', PLAN);
  await startTemplateWorkout(page, 'Pull');
  await completeAllSets(page, PLAN);
  await finishWorkout(page);

  await tab(page, 'Settings');
  const download = page.waitForEvent('download', (d) => d.suggestedFilename().startsWith('gymlog-workouts-'));
  await page.getByRole('button', { name: 'Export data (CSV)' }).click();
  const csv = await readFile((await (await download).path())!, 'utf8');
  expect(csv.split('\n').length).toBeGreaterThanOrEqual(2); // header + at least one row
  expect(csv).toContain('Deadlift');
  expect(csv).toContain('140');
  await expect(page.getByText('Export ready.')).toBeVisible();

  await page.getByRole('button', { name: 'Privacy policy' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy policy' }).last()).toBeVisible();
  await page.getByRole('link', { name: 'Settings, back' }).click();

  const email = uniqueEmail('delete');
  const password = 'correct-horse-2';
  await register(page, email, password);
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.getByText('Sync is up to date')).toBeVisible();

  await field(page, 'Password to delete account').fill(password);
  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible(); // signed out

  await tab(page, 'History');
  await expect(page.getByText('No workouts yet. Finish a workout and it shows up here.')).toBeVisible();
  await tab(page, 'Workout'); // the Templates tab's stack may still be on the (now empty) edit screen
  await expect(page.getByText('No templates yet. Create one in the Templates tab.').filter({ visible: true })).toBeVisible();

  await signIn(page, email, password);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Signed in as')).toHaveCount(0);
});
