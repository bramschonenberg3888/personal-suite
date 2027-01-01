import { test, expect } from '@playwright/test';
import { deleteTasksMatching } from './workspace-api';

test.describe('Tasks', () => {
  test('quick add, edit and complete a repeating task', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    const title = `e2e-${Date.now()} water the plants`;

    try {
      await page.goto('/tasks');
      await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
      await page.getByRole('tab', { name: 'Today' }).click();
      await page.waitForLoadState('networkidle');

      // Quick add on Today defaults the due date to today
      await page.getByLabel('New task').fill(title);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      const row = page.getByTestId('task-row').filter({ hasText: title });
      await expect(row).toContainText('Today');

      // Make it high priority and daily
      await row.getByRole('button', { name: title }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Priority').click();
      await page.getByRole('option', { name: 'High' }).click();
      await dialog.getByLabel('Repeat').click();
      await page.getByRole('option', { name: 'Daily' }).click();
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(dialog).toBeHidden();
      await expect(row).toContainText(/high/i);
      await expect(row).toContainText('Every day');

      // Completing it leaves Today and spawns tomorrow's task
      await row.getByRole('checkbox').click();
      await expect(row).toHaveCount(0);
      await page.getByRole('tab', { name: 'Upcoming' }).click();
      const next = page.getByTestId('task-row').filter({ hasText: title });
      await expect(next).toHaveCount(1);
      await expect(next).toContainText('Tomorrow');
      await page.screenshot({ path: 'test-results/tasks.png', fullPage: true });
    } finally {
      await page.keyboard.press('Escape');
      await deleteTasksMatching(page.request, title);
    }

    expect(consoleErrors).toHaveLength(0);
  });
});
