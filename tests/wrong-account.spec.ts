import { test, expect } from '@playwright/test';
import { E2E_OTHER_EMAIL, OTHER_STATE } from './e2e-auth';

// A valid session for a Google account that is not AUTH_ALLOWED_EMAIL.
test.use({ storageState: OTHER_STATE });

test.describe('Signed in with another account', () => {
  test('the session itself is valid', async ({ request }) => {
    const response = await request.get('/api/auth/get-session');

    expect(response.status()).toBe(200);
    expect((await response.json()).user.email).toBe(E2E_OTHER_EMAIL);
  });

  for (const path of ['/', '/finance']) {
    test(`${path} ends on /login with a refusal`, async ({ page }) => {
      await page.goto(path);

      await expect(page).toHaveURL(/\/login(\?|$)/);
      await expect(page.locator('main').getByRole('alert')).toContainText(
        `${E2E_OTHER_EMAIL} does not have access`
      );
      await expect(page.getByRole('button', { name: 'Use a different account' })).toBeVisible();
    });
  }

  test('tRPC calls are rejected with 401', async ({ request }) => {
    const response = await request.get('/api/trpc/costs.connection.get');

    expect(response.status()).toBe(401);
  });
});
