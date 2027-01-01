import { test, expect } from '@playwright/test';

// A phone-sized viewport: the sidebar is replaced by the bottom tab bar
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.describe('Hours on a phone', () => {
  test('add, edit and delete an entry', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    const description = `e2e entry ${Date.now()}`;
    const row = page.getByTestId('entry-row').filter({ hasText: description });

    await page.goto('/hours');
    await expect(page.getByRole('heading', { name: 'Hours', level: 1 })).toBeVisible();

    const bottomNav = page.locator('nav[aria-label="Main"]:visible');
    await expect(bottomNav).toHaveCount(1);
    await expect(bottomNav.getByRole('link')).toHaveText([
      'Home',
      'Hours',
      'Tasks',
      'Notes',
      'Finance',
      'Drawings',
    ]);
    await expect(page.locator('aside')).toBeHidden();

    // No horizontal scrolling on the page
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);

    try {
      await page.getByLabel('Duration').fill('1:30');
      await page.getByLabel('Description').fill(description);
      await page.getByRole('button', { name: 'Add entry' }).click();

      await expect(row).toBeVisible();
      await expect(row).toContainText('1:30');
      await page.screenshot({ path: 'test-results/hours-390.png', fullPage: true });

      await row.getByRole('button', { name: /^Edit entry/ }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Duration').fill('2:00');
      await dialog.getByRole('button', { name: 'Save changes' }).click();
      await expect(dialog).toBeHidden();
      await expect(row).toContainText('2:00');

      await row.getByRole('button', { name: /^Delete entry/ }).click();
      // The list updates optimistically, so wait for the server before the test ends
      const deleted = page.waitForResponse((r) => r.url().includes('hours.entries.delete'));
      await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
      expect((await deleted).ok()).toBe(true);
      await expect(row).toHaveCount(0);
    } finally {
      // Never leave a test entry behind if an assertion failed midway
      await page.keyboard.press('Escape');
      if ((await row.count()) > 0) {
        await row.getByRole('button', { name: /^Delete entry/ }).click({ timeout: 5000 });
        await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
        await expect(row).toHaveCount(0);
      }
    }

    expect(consoleErrors).toHaveLength(0);
  });

  test('the manifest is served without signing in', async ({ browser }) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const response = await context.request.get('/manifest.webmanifest', { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const manifest = await response.json();
    expect(manifest).toMatchObject({ display: 'standalone', start_url: '/start' });
    await context.close();
  });
});
