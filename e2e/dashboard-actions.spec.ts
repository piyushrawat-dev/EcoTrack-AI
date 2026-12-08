/// <reference lib="dom" />
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/qna', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ answer: 'Mocked answer.' }) }),
  );
  await page.route('**/api/recommendations**', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'not configured' }) }),
  );
  await page.route(/https?:\/\/[^/]*\.supabase\.(co|com|in)\//, (route) => route.abort());
});

async function addWaste(page: import('@playwright/test').Page) {
  const form = page.locator('form.ef');
  await form.getByRole('radio', { name: 'Waste' }).check({ force: true });
  await form.getByLabel(/^Weight/).fill('8');
  await form.getByLabel(/^Waste type/).selectOption({ index: 1 });
  await form.getByLabel(/^Reporting period/).selectOption({ index: 1 });
  await form.getByRole('button', { name: 'Add entry' }).click();
  await expect(form.getByRole('status')).toContainText('Saved');
}

test('guest data area has exactly one remove button and the old buttons are gone', async ({ page }) => {
  await page.goto('/#/app');
  await expect(page.locator('form.ef')).toBeVisible();
  await addWaste(page);
  await expect(page.getByRole('button', { name: 'Remove my usage data' })).toHaveCount(1);
  for (const name of [/export/i, /backup/i, /import/i, /delete all/i]) {
    await expect(page.getByRole('button', { name })).toHaveCount(0);
  }
});

test('cancel keeps the entries and confirm clears them', async ({ page }) => {
  await page.goto('/#/app');
  await addWaste(page);
  await page.getByRole('button', { name: 'Remove my usage data' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Remove my usage data' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove my usage data' }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText('Remove 1 entry?');
  await confirm.getByRole('button', { name: 'Remove 1 entry' }).click();
  await expect(page.getByRole('button', { name: 'Remove my usage data' })).toHaveCount(0);
});

test('Ask EcoTrack sends the question to /api/qna and shows the mocked answer', async ({ page }) => {
  await page.goto('/#/app');
  await expect(page.locator('#ask-ecotrack')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ask EcoTrack' }).click();
  const chat = page.locator('.aet-panel');
  await expect(chat).toBeVisible();
  const request = page.waitForRequest('**/api/qna');
  await chat.locator('textarea').fill('What is CO2e?');
  await chat.locator('button[type="submit"]').click();
  const body = (await request).postDataJSON() as { messages: unknown[] };
  expect(Array.isArray(body.messages)).toBe(true);
  await expect(chat.locator('.aet-msg--assistant').last()).toContainText('Mocked answer.');
});
