import { test, expect, type Page } from '@playwright/test';
import { archiveNotesMatching, createNote, createTask, deleteTasksMatching } from './workspace-api';

const palette = (page: Page) => page.getByRole('dialog', { name: 'Search and commands' });

async function openPalette(page: Page, path = '/tasks') {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await page.keyboard.press('Control+KeyK');
  await expect(palette(page)).toBeVisible();
}

test.describe('Command palette and search', () => {
  test('finds notes and tasks by every word, shows a snippet and opens the result', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    const marker = `e2e${Date.now()}`;
    let noteId = '';

    try {
      noteId = await createNote(page.request, {
        title: `${marker} Quarterly plan`,
        body: `We talked about the budget and the ${marker}needle schedule`,
      });
      await createNote(page.request, { title: `${marker} Other`, body: 'Only alpha here' });
      await createTask(page.request, { title: `${marker} review the plan` });

      await openPalette(page);
      const input = palette(page).getByRole('combobox');
      await input.fill(`${marker} plan`);
      await expect(palette(page).getByRole('option', { name: /Quarterly plan/ })).toBeVisible();
      await expect(palette(page).getByRole('option', { name: /review the plan/ })).toBeVisible();
      // Every word has to match: the second note has no "plan"
      await expect(palette(page).getByRole('option', { name: /Other/ })).toHaveCount(0);

      // The body match is highlighted
      await input.fill(`${marker}needle`);
      const noteOption = palette(page).getByRole('option', { name: /Quarterly plan/ });
      await expect(noteOption.locator('mark')).toHaveText(`${marker}needle`);
      await page.screenshot({ path: 'test-results/palette.png' });

      await noteOption.click();
      await page.waitForURL(`**/notes/${noteId}`);
      await expect(page.getByLabel('Title')).toHaveValue(`${marker} Quarterly plan`);

      // A task result opens its detail dialog on /tasks
      await openPalette(page, '/');
      await palette(page).getByRole('combobox').fill(`${marker} review`);
      await palette(page)
        .getByRole('option', { name: /review the plan/ })
        .click();
      await page.waitForURL(/\/tasks\?task=/);
      await expect(page.getByRole('dialog').getByLabel('Title')).toHaveValue(
        `${marker} review the plan`
      );
    } finally {
      await page.keyboard.press('Escape');
      await deleteTasksMatching(page.request, marker);
      await archiveNotesMatching(page.request, marker);
    }

    expect(consoleErrors).toHaveLength(0);
  });

  test('creates a task from what was typed, with the date read from it', async ({ page }) => {
    const marker = `e2e-${Date.now()}`;
    try {
      await openPalette(page);
      await palette(page).getByRole('combobox').fill(`${marker} renew domain tomorrow`);
      const create = palette(page).getByRole('option', { name: /^Create task/ });
      await expect(create).toBeVisible();
      await create.click();

      const dialog = page.getByRole('dialog', { name: 'Quick capture' });
      await expect(dialog.getByRole('textbox')).toHaveValue(`${marker} renew domain tomorrow`);
      await expect(dialog).toContainText('Tomorrow');
      await dialog.getByRole('button', { name: 'Add task' }).click();
      await expect(dialog.getByRole('status')).toContainText(`Added “${marker} renew domain”`);
    } finally {
      await page.keyboard.press('Escape');
      await deleteTasksMatching(page.request, marker);
    }
  });

  test('with nothing typed it lists actions, destinations and recent items', async ({ page }) => {
    await openPalette(page);
    const dialog = palette(page);
    await expect(dialog.getByRole('option', { name: /Quick capture/ })).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'New note' })).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Settings' })).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Finance' })).toBeVisible();
    await dialog.getByRole('option', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
  });

  test('the note editor keeps Ctrl+K for links', async ({ page }) => {
    const marker = `e2e-${Date.now()}`;
    try {
      const id = await createNote(page.request, { title: `${marker} editor`, body: 'text' });
      await page.goto(`/notes/${id}`);
      const editor = page.getByTestId('note-editor').locator('[contenteditable="true"]');
      await editor.click();
      await page.keyboard.press('Control+KeyK');
      await expect(palette(page)).toHaveCount(0);

      // The sidebar button still opens it from here
      await page.getByRole('button', { name: /^Search/ }).click();
      await expect(palette(page)).toBeVisible();
    } finally {
      await page.keyboard.press('Escape');
      await archiveNotesMatching(page.request, marker);
    }
  });

  test('the notes sidebar searches with the same ranking and shows a snippet', async ({ page }) => {
    const marker = `e2e${Date.now()}`;
    try {
      await createNote(page.request, {
        title: `${marker} Sidebar note`,
        body: `hidden ${marker}word in the body`,
      });
      await page.goto('/notes');
      await page.getByLabel('Search notes').fill(`${marker}word`);
      const link = page
        .getByRole('navigation', { name: 'Notes' })
        .getByRole('link', { name: /Sidebar note/ });
      await expect(link).toBeVisible();
      await expect(link.locator('mark')).toHaveText(`${marker}word`);
    } finally {
      await archiveNotesMatching(page.request, marker);
    }
  });
});
