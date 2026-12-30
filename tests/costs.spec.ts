import { config } from 'dotenv';
import { Client } from 'pg';
import { test, expect, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.describe('Costs on a phone', () => {
  test('add, edit and delete a cost', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      // The browser logs failed requests itself: the refused duplicate is expected, and the Settings tab
      // also asks Simplicate, whose answer (an expired key, for example) is not what this tests
      const { url } = msg.location();
      if (url.includes('costs.entries.create') && msg.text().includes('409')) return;
      if (url.includes('/api/trpc/') && url.includes('simplicate.') && !url.includes('costs.'))
        return;
      consoleErrors.push(msg.text());
    });

    // Its own supplier, so no real supplier or cost is touched
    const supplier = `E2E supplier ${Date.now()}`;
    const row = page.getByTestId('cost-row').filter({ hasText: supplier });
    const dialog = page.getByRole('dialog');

    try {
      await page.goto('/finance');
      await page.getByRole('tab', { name: 'Costs' }).click();
      await expect(page.getByTestId('cost-row').first()).toBeVisible();
      await noHorizontalScroll(page);

      await page.getByRole('button', { name: 'Add cost' }).click();
      await dialog.getByLabel('Supplier').fill(supplier);
      await expect(dialog.getByText('New supplier, added when you save')).toBeVisible();
      await choose(page, 'VAT treatment', '5b · Dutch VAT');
      await choose(page, 'Category', 'Hardware');
      await dialog.getByLabel('Amount excl. VAT').fill('100');
      await dialog.getByLabel('VAT (€)', { exact: true }).fill('21');
      await expect(dialog.getByText('Total incl. VAT: € 121,00')).toBeVisible();
      await dialog.getByLabel('Description').fill('Test keyboard');
      await noHorizontalScroll(page);
      await page.screenshot({ path: 'test-results/cost-form-390.png' });
      await dialog.getByRole('button', { name: 'Save cost' }).click();

      await expect(dialog).toBeHidden();
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('€ 100,00');
      await expect(row).toContainText('5b · Dutch VAT, Hardware');
      await noHorizontalScroll(page);
      await row.scrollIntoViewIfNeeded();
      await page.screenshot({ path: 'test-results/costs-390.png', fullPage: true });

      // The supplier now fills in its defaults, and the same cost again needs a confirmation
      await page.getByRole('button', { name: 'Add cost' }).click();
      await dialog.getByLabel('Supplier').fill(supplier.toUpperCase());
      await expect(dialog.getByLabel('VAT treatment')).toHaveText('5b · Dutch VAT');
      await expect(dialog.getByLabel('Category')).toHaveText('Hardware');
      await dialog.getByLabel('Amount excl. VAT').fill('100');
      const refused = page.waitForResponse((r) => r.url().includes('costs.entries.create'));
      await dialog.getByRole('button', { name: 'Save cost' }).click();
      expect((await refused).status()).toBe(409);
      await expect(dialog.getByRole('button', { name: 'Save anyway' })).toBeVisible();
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(row).toHaveCount(1);

      await row.getByRole('button', { name: /^Edit cost/ }).click();
      await choose(page, 'VAT treatment', 'No VAT');
      await expect(dialog.getByLabel('VAT (€)', { exact: true })).toBeDisabled();
      await dialog.getByLabel('Amount excl. VAT').fill('50.5');
      await dialog.getByRole('button', { name: 'Save changes' }).click();
      await expect(dialog).toBeHidden();
      await expect(row).toContainText('€ 50,50');
      await expect(row).toContainText('No VAT, Hardware');

      await page.getByRole('tab', { name: 'Settings' }).click();
      const supplierRow = page.getByTestId('supplier-row').filter({ hasText: supplier });
      await expect(supplierRow).toContainText('1 cost, 5b · Dutch VAT, Hardware');
      await noHorizontalScroll(page);
      await page.screenshot({ path: 'test-results/suppliers-390.png', fullPage: true });

      await page.getByRole('tab', { name: 'Costs' }).click();
      await row.getByRole('button', { name: /^Delete cost/ }).click();
      await dialog.getByRole('button', { name: 'Delete' }).click();
      await expect(dialog).toBeHidden();
      await expect(row).toHaveCount(0);
    } finally {
      await removeTestSupplier(supplier);
    }

    expect(consoleErrors).toHaveLength(0);
  });
});

async function choose(page: Page, label: string, option: string) {
  await page.getByRole('dialog').getByLabel(label).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function noHorizontalScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
  ).toBeLessThanOrEqual(0);
}

// The app never deletes a supplier, so the test removes its own directly
async function removeTestSupplier(name: string) {
  const connectionString =
    process.env.DATABASE_URL ?? config({ processEnv: {}, quiet: true }).parsed?.DATABASE_URL;
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const own = 'SELECT "id" FROM "Supplier" WHERE "name" = $1';
    await client.query(`DELETE FROM "CostEntry" WHERE "supplierId" IN (${own})`, [name]);
    await client.query('DELETE FROM "Supplier" WHERE "name" = $1', [name]);
  } finally {
    await client.end();
  }
}
