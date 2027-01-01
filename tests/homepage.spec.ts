import { test, expect } from '@playwright/test';

test.describe('Homepage', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('has the app title and heading', async ({ page }) => {
    await expect(page).toHaveTitle('Personal Suite');
    await expect(page.locator('h1')).toHaveText('Welcome to Personal Suite');
  });

  test('shows a card for Finance and Drawings only', async ({ page }) => {
    const main = page.locator('main');
    // The Today card has its own links; the feature cards are the links that wrap a card
    await expect(main.locator('a').filter({ has: page.locator('[data-slot="card"]') })).toHaveCount(
      2
    );
    await expect(main.getByRole('link', { name: /Finance/ })).toHaveAttribute('href', '/finance');
    await expect(main.getByRole('link', { name: /Drawings/ })).toHaveAttribute('href', '/drawings');
  });

  test('sidebar links to Home, Hours, Tasks, Notes, Finance and Drawings', async ({ page }) => {
    const nav = page.getByRole('navigation');
    await expect(nav.getByRole('link')).toHaveText([
      'Home',
      'Hours',
      'Tasks',
      'Notes',
      'Finance',
      'Drawings',
    ]);
  });

  test('navigates to Finance and Drawings', async ({ page }) => {
    await page.getByRole('navigation').getByRole('link', { name: 'Finance' }).click();
    await expect(page).toHaveURL(/\/finance$/);

    await page.getByRole('navigation').getByRole('link', { name: 'Drawings' }).click();
    await expect(page).toHaveURL(/\/drawings$/);
  });

  test('has no portfolio or shopper entries', async ({ page }) => {
    await expect(page.getByText(/portfolio|shopper/i)).toHaveCount(0);
  });

  test('page has the correct language attribute', async ({ page }) => {
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('no console errors on page load', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const unexpected = consoleErrors.filter(
      (error) => !error.includes('Failed to load resource') && !error.includes('net::ERR')
    );
    expect(unexpected).toHaveLength(0);
  });
});
