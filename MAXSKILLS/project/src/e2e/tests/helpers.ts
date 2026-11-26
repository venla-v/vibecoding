import { expect, type Page } from '@playwright/test';

export interface PlannedExercise { pick: string; name: string; sets: number; reps: number; weight: number }

export const PUSH_DAY: PlannedExercise[] = [
  { pick: 'Bench Press · Chest', name: 'Bench Press', sets: 2, reps: 8, weight: 60 },
  { pick: 'Overhead Press · Shoulders', name: 'Overhead Press', sets: 2, reps: 10, weight: 40 },
];

/** Confirms (window.confirm) are accepted, like a user tapping OK. */
export function acceptDialogs(page: Page) {
  page.on('dialog', (d) => void d.accept());
}

export async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'Workout' })).toBeVisible();
}

export const tab = (page: Page, name: 'Workout' | 'Templates' | 'History' | 'Stats' | 'Settings') =>
  page.getByRole('tab', { name }).click();

export async function createTemplate(page: Page, name: string, exercises: PlannedExercise[]) {
  await tab(page, 'Templates');
  await page.getByRole('button', { name: 'New template' }).click();
  await field(page, 'Template name').fill(name);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: 'Edit template' }).last()).toBeVisible();
  for (const ex of exercises) {
    await page.getByRole('button', { name: 'Add exercise' }).click();
    await page.getByRole('button', { name: ex.pick }).click();
    await field(page, `Sets for ${ex.name}`).fill(String(ex.sets));
    await field(page, `Reps for ${ex.name}`).fill(String(ex.reps));
    await field(page, `Weight (kg) for ${ex.name}`).fill(String(ex.weight));
    await expect(field(page, `Weight (kg) for ${ex.name}`)).toHaveValue(String(ex.weight));
  }
}

export async function startTemplateWorkout(page: Page, name: string) {
  await tab(page, 'Workout');
  await page.getByRole('button', { name: `Start workout ${name}` }).click();
  await expect(page.getByRole('button', { name: 'Finish workout' })).toBeVisible();
}

export const setButton = (page: Page, n: number, exercise: string) =>
  page.getByRole('button', { name: `Mark set ${n} completed, ${exercise}` });

export async function completeAllSets(page: Page, exercises: PlannedExercise[]) {
  for (const ex of exercises)
    for (let n = 1; n <= ex.sets; n++) {
      await setButton(page, n, ex.name).click();
      await expect(setButton(page, n, ex.name)).toHaveText(/Done/);
    }
}

export async function finishWorkout(page: Page) {
  await page.getByRole('button', { name: 'Finish workout' }).click();
  // Template-based workouts go straight back to the Workout home (only ad-hoc ones offer "Save as template").
  await expect(page.getByRole('button', { name: 'Start empty workout' })).toBeVisible();
}

export async function register(page: Page, email: string, password: string) {
  await openAccount(page);
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(password);
  await page.getByRole('checkbox', { name: /I accept the privacy policy/ }).click();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Signed in as')).toBeVisible();
}

export async function signIn(page: Page, email: string, password: string) {
  await openAccount(page);
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export const uniqueEmail = (tag: string) => `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

/** Role locator, so inputs in hidden (aria-hidden) screens kept mounted by the navigator are ignored. */
export const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });

/** Settings → Account; the Settings stack stays on Account after the first visit. */
export async function openAccount(page: Page) {
  await tab(page, 'Settings');
  const heading = page.getByRole('heading', { name: 'Account', exact: true }).first();
  const button = page.getByRole('button', { name: 'Account', exact: true });
  await expect(heading.or(button).first()).toBeVisible();
  if (await button.isVisible()) await button.click();
  await expect(heading).toBeVisible();
}
