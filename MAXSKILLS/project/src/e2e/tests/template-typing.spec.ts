import { expect, test } from '@playwright/test';
import { field, openApp, tab } from './helpers';

// FR-7 regression: plan fields must keep focus/text while typing (card keys must not depend on tpl.updatedAt).
test('template plan fields accept multi-character typing', async ({ page }) => {
  await openApp(page);
  await tab(page, 'Templates');
  await page.getByRole('button', { name: 'New template' }).click();
  await field(page, 'Template name').fill('Typed');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByRole('button', { name: 'Squat · Legs' }).click();
  await field(page, 'Weight (kg) for Squat').click();
  await page.keyboard.type('102.5', { delay: 30 });
  await expect(field(page, 'Weight (kg) for Squat')).toHaveValue('102.5', { timeout: 3000 });
});
