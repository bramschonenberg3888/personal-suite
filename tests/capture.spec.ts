import { test, expect, type Page } from '@playwright/test';
import { archiveNotesMatching, deleteTasksMatching } from './workspace-api';

const captureDialog = (page: Page) => page.getByRole('dialog', { name: 'Quick capture' });

async function openCapture(page: Page) {
  await page.goto('/tasks');
  await page.waitForLoadState('networkidle');
  await page.keyboard.press('Alt+KeyN');
  await expect(captureDialog(page)).toBeVisible();
}

test.describe('Quick capture', () => {
  test('Alt+N reads date, priority and repeat from the text', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    const marker = `e2e-${Date.now()}`;

    try {
      await openCapture(page);
      const dialog = captureDialog(page);
      await dialog.getByRole('textbox').fill(`${marker} call Jan tomorrow !high every week`);
      await expect(dialog).toContainText('Tomorrow');
      await expect(dialog).toContainText('High');
      await expect(dialog).toContainText('Every week');
      await expect(dialog).not.toContainText('Goes to the Inbox');
      await page.screenshot({ path: 'test-results/capture-dialog.png' });

      await dialog.getByRole('textbox').press('Enter');
      await expect(dialog.getByRole('status')).toContainText(`Added “${marker} call Jan”`);

      await page.keyboard.press('Escape');
      await page.getByRole('tab', { name: 'Upcoming' }).click();
      const row = page.getByTestId('task-row').filter({ hasText: marker });
      await expect(row).toContainText('Tomorrow');
      await expect(row).toContainText(/high/i);
      await expect(row).toContainText('Every week');
    } finally {
      await page.keyboard.press('Escape');
      await deleteTasksMatching(page.request, marker);
    }

    expect(consoleErrors).toHaveLength(0);
  });

  test('a task without a date lands in the Inbox; a backslash keeps a word literal', async ({
    page,
  }) => {
    const marker = `e2e-${Date.now()}`;
    try {
      await openCapture(page);
      const dialog = captureDialog(page);
      await dialog.getByRole('textbox').fill(`${marker} meet \\monday`);
      await expect(dialog).toContainText('Goes to the Inbox');
      await dialog.getByRole('textbox').press('Enter');
      await expect(dialog.getByRole('status')).toContainText(
        `Added “${marker} meet monday” to the Inbox`
      );

      await page.keyboard.press('Escape');
      await page.getByRole('tab', { name: /^Inbox/ }).click();
      await expect(
        page.getByTestId('task-row').filter({ hasText: `${marker} meet monday` })
      ).toBeVisible();
    } finally {
      await page.keyboard.press('Escape');
      await deleteTasksMatching(page.request, marker);
    }
  });

  test('Tab switches to a note: the first line is the title, the rest the body', async ({
    page,
  }) => {
    const marker = `e2e-${Date.now()}`;
    try {
      await openCapture(page);
      const dialog = captureDialog(page);
      const field = dialog.getByRole('textbox');
      await field.press('Tab');
      await expect(dialog.getByRole('radio', { name: 'Note' })).toBeChecked();
      await field.fill(`${marker} idea\nfirst body line\nsecond body line`);
      await field.press('Control+Enter');
      await expect(dialog.getByRole('status')).toContainText(`Saved note “${marker} idea”`);

      await dialog.getByRole('link', { name: 'Open' }).click();
      await page.waitForURL(/\/notes\/[^/]+$/);
      await expect(page.getByLabel('Title')).toHaveValue(`${marker} idea`);
      await expect(page.getByTestId('note-editor')).toContainText('first body line');
      await expect(page.getByTestId('note-editor')).toContainText('second body line');
    } finally {
      await page.keyboard.press('Escape');
      await archiveNotesMatching(page.request, marker);
    }
  });

  test('/capture is a full-screen form for shortcuts and the share target', async ({ page }) => {
    const marker = `e2e-${Date.now()}`;
    try {
      await page.goto(
        `/capture?mode=task&title=${encodeURIComponent(`${marker} shared page`)}&url=${encodeURIComponent('https://example.com/a')}`
      );
      const field = page.getByRole('textbox');
      await expect(field).toHaveValue(`${marker} shared page https://example.com/a`);
      await expect(page.getByRole('navigation')).toHaveCount(0);
      await page.getByRole('button', { name: 'Add task' }).click();
      await expect(page).not.toHaveURL(/\/capture/);
    } finally {
      await deleteTasksMatching(page.request, marker);
    }
  });

  test('the manifest offers capture shortcuts and a share target', async ({ request }) => {
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    expect(manifest.shortcuts.map((s: { url: string }) => s.url)).toEqual([
      '/capture?mode=task',
      '/capture?mode=note',
    ]);
    expect(manifest.share_target).toMatchObject({ action: '/capture', method: 'GET' });
  });
});
