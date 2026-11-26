import { expect, test } from '@playwright/test';
import { acceptDialogs, openAccount, completeAllSets, createTemplate, finishWorkout, openApp, PUSH_DAY, register, signIn, startTemplateWorkout, tab, uniqueEmail } from './helpers';

// AC-2 / NFR-12 / FR-31: a workout logged offline on device A syncs to device B once A is back online.
test('offline workout on device A appears on device B after sync', async ({ browser }) => {
  const email = uniqueEmail('sync');
  const password = 'correct-horse-1';

  const ctxA = await browser.newContext();
  const a = await ctxA.newPage();
  acceptDialogs(a);
  await openApp(a);
  await register(a, email, password);

  await ctxA.setOffline(true);
  await createTemplate(a, 'Push day', PUSH_DAY);
  await startTemplateWorkout(a, 'Push day');
  await completeAllSets(a, PUSH_DAY);
  await finishWorkout(a);
  await tab(a, 'History');
  await expect(a.getByRole('button', { name: /^Open workout Push day/ })).toBeVisible();

  await ctxA.setOffline(false);
  await openAccount(a);
  await a.getByRole('button', { name: 'Sync now' }).click();
  await expect(a.getByText('Sync is up to date')).toBeVisible();
  await expect(a.getByText('Last sync: never')).toHaveCount(0);

  const ctxB = await browser.newContext(); // fresh storage = second device
  const b = await ctxB.newPage();
  acceptDialogs(b);
  await openApp(b);
  await signIn(b, email, password);
  await expect(b.getByText('Signed in as')).toBeVisible();
  await b.getByRole('button', { name: 'Sync now' }).click();
  await expect(b.getByText('Sync is up to date')).toBeVisible();

  await tab(b, 'History');
  await expect(b.getByRole('button', { name: /^Open workout Push day/ })).toBeVisible();
  await expect(b.getByText('2 exercise(s) · 4 sets')).toBeVisible();
  await tab(b, 'Stats');
  await expect(b.getByText('Workouts in this period: 1')).toBeVisible();

  await ctxA.close();
  await ctxB.close();
});
