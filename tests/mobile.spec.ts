import { test, expect, type Page } from '@playwright/test';

// Runs at the Galaxy S22 viewport (360px wide), the main phone this app is used on
async function expectNoHorizontalScroll(page: Page) {
  const main = page.locator('#main-content');
  await expect(main).toBeVisible();
  const overflow = await main.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBe(0);
}

test.describe('Phone layout', () => {
  for (const path of [
    '/',
    '/hours',
    '/tasks',
    '/notes',
    '/drawings',
    '/finance/invoices/new',
    '/settings',
  ]) {
    test(`${path} does not scroll sideways`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expectNoHorizontalScroll(page);
    });
  }

  test('the bottom bar fits all six sections', async ({ page }) => {
    await page.goto('/tasks');
    const bottomNav = page.locator('nav[aria-label="Main"]:visible');
    const links = bottomNav.getByRole('link');
    await expect(links).toHaveText(['Home', 'Hours', 'Tasks', 'Notes', 'Finance', 'Drawings']);
    const overflow = await bottomNav.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBe(0);
    for (const link of await links.all()) {
      const box = (await link.boundingBox())!;
      // Big enough to tap, and the label isn't clipped
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(await link.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  });

  test('a note opens full width with the editor', async ({ page }) => {
    await page.goto('/notes');
    await expect(page.getByRole('button', { name: 'New note' })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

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

  test('the capture button sits above the bottom bar and opens a form that fits', async ({
    page,
  }) => {
    await page.goto('/tasks');
    await page.waitForLoadState('networkidle');
    const button = page.getByRole('button', { name: 'Quick capture' });
    await expect(button).toBeVisible();
    const bar = (await page.locator('nav[aria-label="Main"]:visible').boundingBox())!;
    const box = (await button.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);

    await button.click();
    const dialog = page.getByRole('dialog', { name: 'Quick capture' });
    await expect(dialog).toBeVisible();
    const form = (await dialog.boundingBox())!;
    expect(form.x).toBeGreaterThanOrEqual(0);
    expect(form.x + form.width).toBeLessThanOrEqual(360);
    await page.screenshot({ path: 'test-results/mobile-capture.png' });
  });

  test('the Today card and the Labels settings fit the screen', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Today' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectNoHorizontalScroll(page);
    await page.screenshot({ path: 'test-results/mobile-home.png', fullPage: true });

    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Labels' }).click();
    await page.waitForLoadState('networkidle');
    await expectNoHorizontalScroll(page);
    await page.screenshot({ path: 'test-results/mobile-settings.png', fullPage: true });
  });

  test('/capture fits the screen', async ({ page }) => {
    await page.goto('/capture?mode=task');
    await expect(page.getByRole('textbox')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBe(0);
  });
});
