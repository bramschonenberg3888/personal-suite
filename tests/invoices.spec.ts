import { test, expect, type Page } from '@playwright/test';

// A phone-sized viewport, like the real use
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

// Only the draft path is covered here: sending an invoice uses up a real invoice number, so issue, pay
// and void are covered by the router tests and never run against the real database.
test.describe('Invoices on a phone', () => {
  test('pick an entry, save a draft, check the totals, delete the draft', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    const description = `e2e invoice ${Date.now()}`;
    const hoursRow = page.getByTestId('entry-row').filter({ hasText: description });
    let draftUrl: string | null = null;

    const noHorizontalScroll = async () =>
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
      ).toBeLessThanOrEqual(0);

    try {
      // A kilometre entry with its own rate has a known amount whatever the client rates are: 7 km x 2 = 14
      await page.goto('/hours');
      const clientName = (await page.getByRole('combobox', { name: 'Client' }).innerText()).trim();
      await page.getByRole('button', { name: 'Times and kilometres' }).click();
      await page.getByLabel('Kilometres').fill('7');
      await page.getByLabel('Rate per km').fill('2');
      await page.getByLabel('Description').fill(description);
      await page.getByRole('button', { name: 'Add entry' }).click();
      await expect(hoursRow).toBeVisible();

      await page.goto('/finance/invoices/new');
      await expect(page.getByRole('heading', { name: 'New invoice', level: 1 })).toBeVisible();
      await page.getByRole('combobox', { name: 'Client' }).click();
      await page.getByRole('option', { name: clientName, exact: true }).click();

      const pickerRow = page.getByTestId('invoice-entry-row').filter({ hasText: description });
      await expect(pickerRow).toBeVisible();
      await noHorizontalScroll();

      // Only our own entry goes on the invoice, never real hours of the same client
      await page.getByRole('button', { name: 'Select none' }).click();
      await expect(page.getByRole('button', { name: 'Save as draft' })).toBeDisabled();
      await pickerRow.getByRole('checkbox').check();

      await expect(page.getByText('€ 14,00').first()).toBeVisible();
      await expect(page.getByText('VAT (21%)')).toBeVisible();
      await expect(page.getByText('€ 2,94')).toBeVisible();
      await expect(page.getByText('€ 16,94')).toBeVisible();
      await expect(page.getByText('€ 5,18')).toBeVisible();
      await page.screenshot({ path: 'test-results/invoice-new-390.png', fullPage: true });

      await page.getByRole('button', { name: 'Save as draft' }).click();
      await page.waitForURL(/\/finance\/invoices\/(?!new)[^/]+$/);
      draftUrl = page.url();

      await expect(page.getByRole('heading', { name: /Draft invoice/, level: 1 })).toBeVisible();
      await expect(page.getByText('€ 16,94')).toBeVisible();
      await expect(
        page.getByTestId('invoice-entry-row').filter({ hasText: description })
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Send invoice' })).toBeVisible();
      await noHorizontalScroll();
      await page.screenshot({ path: 'test-results/invoice-detail-390.png', fullPage: true });

      // The hours list shows the invoice and locks the entry
      await page.goto('/hours');
      await expect(hoursRow).toContainText('On a draft invoice');
      await expect(hoursRow.getByRole('button', { name: /^Edit entry/ })).toBeDisabled();
      await expect(hoursRow.getByRole('button', { name: /^Delete entry/ })).toBeDisabled();

      // Deleting the draft frees the entry again
      await page.goto(draftUrl);
      await page.getByRole('button', { name: 'Delete draft' }).first().click();
      await page.getByRole('dialog').getByRole('button', { name: 'Delete draft' }).click();
      await page.waitForURL(/\/finance$/);
      draftUrl = null;

      await page.goto('/hours');
      await expect(hoursRow).not.toContainText('On a draft invoice');
      await expect(hoursRow.getByRole('button', { name: /^Delete entry/ })).toBeEnabled();
    } finally {
      // Never leave a draft or a test entry behind if an assertion failed midway
      if (draftUrl) {
        await page.goto(draftUrl);
        const remove = page.getByRole('button', { name: 'Delete draft' }).first();
        if (await remove.isVisible().catch(() => false)) {
          await remove.click();
          await page.getByRole('dialog').getByRole('button', { name: 'Delete draft' }).click();
          await page.waitForURL(/\/finance$/);
        }
      }
      await deleteHoursEntry(page, description);
    }

    expect(consoleErrors).toHaveLength(0);
  });
});

async function deleteHoursEntry(page: Page, description: string) {
  await page.goto('/hours');
  await expect(page.getByRole('heading', { name: 'Hours', level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const row = page.getByTestId('entry-row').filter({ hasText: description });
  if ((await row.count()) === 0) return;
  await row.getByRole('button', { name: /^Delete entry/ }).click({ timeout: 5000 });
  const deleted = page.waitForResponse((r) => r.url().includes('hours.entries.delete'));
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await deleted;
  await expect(row).toHaveCount(0);
}
