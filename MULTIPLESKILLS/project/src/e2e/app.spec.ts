import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';

// Acceptance tests AC-2, AC-3, AC-6 and FR-13/NFR-13 against the production build + real server.

const uniqueEmail = (tag: string) => `${tag}-${Date.now()}@example.com`;
const PASSWORD = 'correct horse battery';
const SCREENS = ['/workout', '/templates', '/history', '/stats', '/settings'];

async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/workout');
  // Wait until the service worker controls the page so later offline reloads are served by it.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });
  return page;
}

const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });

async function createTemplate(page: Page, name: string, exercises: { name: string; reps: string; weight: string }[]) {
  await tab(page, 'Templates').click();
  await page.getByRole('link', { name: 'New template' }).or(page.getByRole('button', { name: 'New template' })).first().click();
  await page.getByLabel('Template name').fill(name);
  for (const ex of exercises) {
    await page.getByRole('button', { name: '+ Add exercise' }).click();
    const picker = page.getByRole('dialog', { name: 'Choose exercise' });
    await picker.getByRole('button', { name: ex.name, exact: true }).click();
    await picker.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: `Fewer sets for ${ex.name}` }).click(); // 3 -> 2 sets
    await page.getByLabel(`Target reps (optional): ${ex.name}`).fill(ex.reps);
    await page.getByLabel(`Target weight in kg (optional): ${ex.name}`).fill(ex.weight);
  }
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
}

const exerciseCard = (page: Page, name: string) => page.getByRole('region', { name });

async function finishWorkout(page: Page) {
  await page.getByRole('button', { name: 'Finish', exact: true }).first().click();
  await page.getByRole('alertdialog', { name: 'Finish workout?' }).getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: 'Workout saved' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
}

async function createAccount(page: Page, email: string) {
  await tab(page, 'Settings').click();
  await page.getByRole('form', { name: 'Create account' }).getByLabel('Email').fill(email);
  await page.getByRole('form', { name: 'Create account' }).getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
}

async function signIn(page: Page, email: string) {
  await tab(page, 'Settings').click();
  await page.getByRole('button', { name: 'I already have an account' }).click();
  const form = page.getByRole('form', { name: 'Sign in' });
  await form.getByLabel('Email').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await form.getByRole('button', { name: 'Sign in' }).click();
}

test.describe.serial('AC-2 offline workout + sync to a second device, AC-3 last time', () => {
  let page: Page;
  const email = uniqueEmail('ac2');

  test.beforeAll(async ({ browser }) => {
    page = await newPage(browser);
  });

  test('AC-2: offline workout is kept, then syncs to a second device', async ({ browser }) => {
    await createTemplate(page, 'Push Pull', [
      { name: 'Bench Press', reps: '8', weight: '60' },
      { name: 'Barbell Row', reps: '10', weight: '50' },
    ]);

    await page.context().setOffline(true);
    await tab(page, 'Workout').click();
    await page.getByRole('button', { name: 'Start workout from Push Pull' }).click();
    const bench = exerciseCard(page, 'Bench Press');
    await bench.getByRole('textbox', { name: 'Set 1 weight, kg', exact: true }).fill('62.5');
    for (const name of ['Bench Press', 'Barbell Row']) {
      for (const n of [1, 2]) await exerciseCard(page, name).getByRole('button', { name: `Set ${n} done` }).click();
    }
    await expect(bench.getByRole('button', { name: 'Set 2 done' })).toHaveAttribute('aria-pressed', 'true');
    await finishWorkout(page);

    // Reload while offline: the service worker serves the app shell, data comes from IndexedDB.
    const res = await page.reload();
    expect(res?.fromServiceWorker()).toBe(true);
    expect(await page.evaluate(() => fetch('/api/health').then(() => 'online', () => 'offline'))).toBe('offline');
    await tab(page, 'History').click();
    await expect(page.getByRole('link', { name: /Push Pull/ })).toContainText('2 exercises · 4 sets');
    await tab(page, 'Stats').click();
    await page.getByRole('button', { name: 'All time' }).click();
    await expect(page.getByText('1 workout in this period')).toBeVisible();

    await page.context().setOffline(false);
    await createAccount(page, email);
    await page.getByRole('button', { name: 'Sync now' }).click();
    await expect(page.getByText(/Last sync:/)).toBeVisible();

    // Second device: fresh browser context, sign in, data arrives.
    const other = await newPage(browser);
    await signIn(other, email);
    await expect(other.getByText(`Signed in as ${email}`)).toBeVisible();
    await expect(other.getByText(/Last sync:/)).toBeVisible();
    await tab(other, 'History').click();
    await expect(other.getByRole('link', { name: /Push Pull/ })).toContainText('2 exercises · 4 sets');
    await tab(other, 'Templates').click();
    await expect(other.getByRole('heading', { name: 'Push Pull', level: 2 })).toBeVisible();
    await other.context().close();
  });

  test('AC-3: second workout shows last time and prefills from it', async () => {
    await tab(page, 'Workout').click();
    await page.getByRole('button', { name: 'Start workout from Push Pull' }).click();
    const bench = exerciseCard(page, 'Bench Press');
    await expect(bench.getByText(/^Last time:/)).toContainText('62.5');
    // Prefilled from the last workout (62.5 kg), not from the template target (60 kg).
    await expect(bench.getByRole('textbox', { name: 'Set 1 weight, kg', exact: true })).toHaveValue('62.5');
    await expect(bench.getByRole('textbox', { name: 'Set 1 reps', exact: true })).toHaveValue('8');
    await expect(bench.getByRole('textbox', { name: 'Set 2 weight, kg', exact: true })).toHaveValue('60');
    await expect(exerciseCard(page, 'Barbell Row').getByRole('textbox', { name: 'Set 1 weight, kg', exact: true })).toHaveValue('50');
  });

  test.afterAll(async () => {
    await page.context().close();
  });
});

/** First set of the active (unfinished) session, read straight from IndexedDB. Runs in the page. */
function storedActiveSet() {
  return new Promise((resolve) => {
    const open = indexedDB.open('workout-app');
    open.onsuccess = () => {
      const all = open.result.transaction('sessions').objectStore('sessions').getAll();
      all.onsuccess = () => {
        const active = all.result.find((s) => !s.endedAt && !s.deleted);
        const set = active?.exercises[0]?.sets[0];
        open.result.close();
        resolve(set && { reps: set.reps, weightKg: set.weightKg, completed: set.completed });
      };
    };
  });
}

test('FR-13/NFR-13: an active workout survives a page reload', async ({ browser }) => {
  const page = await newPage(browser);
  await page.getByRole('button', { name: /Start empty workout/ }).click();
  await page.getByRole('button', { name: '+ Add exercise' }).click();
  await page.getByRole('dialog', { name: 'Choose exercise' }).getByRole('button', { name: 'Deadlift', exact: true }).click();
  const card = exerciseCard(page, 'Deadlift');
  await card.getByRole('textbox', { name: 'Set 1 weight, kg', exact: true }).fill('100');
  await card.getByRole('textbox', { name: 'Set 1 reps', exact: true }).fill('5');
  await card.getByRole('button', { name: 'Set 1 done' }).click();
  // The save is async (IndexedDB); wait until it is committed, then "restart" the app.
  await expect.poll(() => page.evaluate(storedActiveSet)).toEqual({ reps: 5, weightKg: 100, completed: true });
  await page.reload();
  const again = exerciseCard(page, 'Deadlift');
  await expect(again.getByRole('textbox', { name: 'Set 1 weight, kg', exact: true })).toHaveValue('100');
  await expect(again.getByRole('textbox', { name: 'Set 1 reps', exact: true })).toHaveValue('5');
  await expect(again.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
  await page.context().close();
});

test('AC-6: CSV export downloads with a header row; delete account removes it', async ({ browser }) => {
  const page = await newPage(browser);
  const email = uniqueEmail('ac6');
  await createAccount(page, email);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('workouts.csv');
  const csv = readFileSync((await file.path())!, 'utf8');
  expect(csv.split('\n')[0]).toMatch(/date.*exercise.*reps.*weight/i);

  const del = page.getByRole('form', { name: 'Delete account' });
  await del.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await del.getByRole('button', { name: 'Delete account' }).click();
  await page.getByRole('alertdialog', { name: 'Delete account permanently?' }).getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByText('Your account and all its data have been deleted.')).toBeVisible();

  await signIn(page, email);
  await expect(page.getByText('Wrong email or password.')).toBeVisible();
  await page.context().close();
});

const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8') // Playwright loads specs as CommonJS;

async function seriousViolations(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: axeSource });
  return page.evaluate(async () => {
    // @ts-expect-error axe is injected above
    const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
    return r.violations
      .filter((v: { impact: string }) => v.impact === 'serious' || v.impact === 'critical')
      .map((v: { id: string; nodes: { target: string[] }[] }) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  });
}

test('NFR-2/NFR-6: no serious or critical axe violations on the main screens, light and dark', async ({ browser }) => {
  const page = await newPage(browser);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const path of [...SCREENS, '/templates/new']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await seriousViolations(page), `${scheme} ${path}`).toEqual([]);
    }
  }
  // Active workout with a completed set (shows the rest timer when enabled).
  await page.goto('/workout');
  await page.getByRole('button', { name: /Start empty workout/ }).click();
  await page.getByRole('button', { name: '+ Add exercise' }).click();
  await page.getByRole('dialog', { name: 'Choose exercise' }).getByRole('button', { name: 'Squat', exact: true }).click();
  await exerciseCard(page, 'Squat').getByRole('button', { name: 'Set 1 done' }).click();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect(await seriousViolations(page), `${scheme} active workout`).toEqual([]);
  }
  await page.context().close();
});

test('NFR-30: no horizontal scrolling at 320 px and in landscape', async ({ browser }) => {
  for (const viewport of [{ width: 320, height: 640 }, { width: 844, height: 390 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    for (const path of SCREENS) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // Elements sticking out past the right edge (empty when there is no horizontal scroll).
      const wide = await page.evaluate(() => {
        const w = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth <= w) return [];
        return [...document.querySelectorAll('body *')]
          .filter((el) => el.getBoundingClientRect().right > w + 1)
          .map((el) => `${el.tagName.toLowerCase()}.${el.className} ${Math.round(el.getBoundingClientRect().width)}px`)
          .slice(0, 5);
      });
      expect(wide, `${viewport.width}x${viewport.height} ${path}`).toEqual([]);
    }
    await context.close();
  }
});
