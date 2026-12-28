import { test, expect } from '@playwright/test';

test.describe('Signed out', () => {
  for (const path of ['/', '/finance']) {
    test(`${path} redirects to /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    });
  }

  test('tRPC calls are rejected with 401', async ({ request }) => {
    const response = await request.get('/api/trpc/costs.connection.get');

    expect(response.status()).toBe(401);
  });

  test('/login renders without console errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/login');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: 'Personal Suite' })).toBeVisible();
    await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
    expect(consoleErrors).toHaveLength(0);
  });
});
