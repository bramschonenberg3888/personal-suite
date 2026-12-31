import { test, expect, type Page } from '@playwright/test';

// Runs at the Galaxy S22 viewport (360px wide), the main phone this app is used on
async function expectNoHorizontalScroll(page: Page) {
  const main = page.locator('#main-content');
  await expect(main).toBeVisible();
  const overflow = await main.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBe(0);
}

test.describe('Phone layout', () => {
  for (const path of ['/', '/hours', '/drawings', '/finance/invoices/new']) {
    test(`${path} does not scroll sideways`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expectNoHorizontalScroll(page);
    });
  }

  test('finance tabs fit without sideways scroll', async ({ page }) => {
    await page.goto('/finance');
    for (const sub of ['Dashboard', 'Targets', 'Invoices', 'Simplicate']) {
      await page.getByRole('tab', { name: 'Revenue', exact: true }).click();
      await page.getByRole('tab', { name: sub, exact: true }).click();
      await page.waitForLoadState('networkidle');
      await expectNoHorizontalScroll(page);
    }
    for (const tab of ['Costs', 'BTW', 'Settings']) {
      await page.getByRole('tab', { name: tab, exact: true }).click();
      await page.waitForLoadState('networkidle');
      await expectNoHorizontalScroll(page);
    }
  });
});
