import { test, expect, type Page } from '@playwright/test';
import { archiveNotesMatching, deleteTasksMatching } from './workspace-api';

const editorOf = (page: Page) =>
  page.getByTestId('note-editor').locator('[contenteditable="true"]');

async function waitForSaved(page: Page) {
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'saved', {
    timeout: 10_000,
  });
}

async function newNote(page: Page, title: string) {
  await page.goto('/notes');
  await page.getByRole('button', { name: 'New note' }).click();
  await page.waitForURL(/\/notes\/[^/]+$/);
  await page.getByLabel('Title').fill(title);
  await expect(editorOf(page)).toBeVisible();
}

test.describe('Notes', () => {
  test('headings, a /task block synced with Tasks, and a mention backlink', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    const marker = `e2e-${Date.now()}`;
    const noteTitle = `${marker} plan`;
    const taskTitle = `${marker} call the client`;
    const otherTitle = `${marker} other`;

    try {
      await newNote(page, noteTitle);
      const editor = editorOf(page);

      // Markdown shortcut: ### makes a level-3 heading
      await editor.click();
      await page.keyboard.type('### Agenda');
      await expect(editor.getByRole('heading', { level: 3, name: 'Agenda' })).toBeVisible();
      await page.keyboard.press('Enter');

      // /task inserts a real task
      await page.keyboard.type('/task');
      await page.getByRole('option', { name: /^Task/ }).first().click();
      const titleInput = page.getByLabel('New task title');
      await expect(titleInput).toBeFocused();
      await titleInput.fill(taskTitle);
      await titleInput.press('Enter');
      const taskBlock = page.getByTestId('task-block').filter({ hasText: taskTitle });
      await expect(taskBlock).toBeVisible();
      await waitForSaved(page);
      const noteUrl = page.url();

      // Tick it under Tasks…
      await page.goto('/tasks');
      await page.getByRole('tab', { name: 'All' }).click();
      await page.getByLabel('Show done').click();
      const row = page.getByTestId('task-row').filter({ hasText: taskTitle });
      await expect(row).toContainText(noteTitle);
      await row.getByRole('checkbox').click();
      await expect(row.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');

      // …and the note shows it ticked
      await page.goto(noteUrl);
      await expect(taskBlock.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');

      // A mention in another note shows up under "Mentioned in"
      await newNote(page, otherTitle);
      await editorOf(page).click();
      await page.keyboard.type('See @');
      await page.keyboard.type(marker);
      await page.getByRole('option', { name: new RegExp(noteTitle) }).click();
      await expect(editorOf(page).getByRole('link', { name: `@${noteTitle}` })).toBeVisible();
      await waitForSaved(page);

      await page.goto(noteUrl);
      await expect(
        page.getByTestId('mentioned-in').getByRole('link', { name: otherTitle })
      ).toBeVisible();
      await page.screenshot({ path: 'test-results/note.png', fullPage: true });
    } finally {
      await archiveNotesMatching(page.request, marker);
      await deleteTasksMatching(page.request, marker);
    }

    expect(consoleErrors).toHaveLength(0);
  });

  test('[] on an empty line creates a task', async ({ page }) => {
    const marker = `e2e-${Date.now()}`;
    try {
      await newNote(page, `${marker} checklist`);
      await editorOf(page).click();
      await page.keyboard.type('[] ');
      const titleInput = page.getByLabel('New task title');
      await expect(titleInput).toBeFocused();
      await titleInput.fill(`${marker} from brackets`);
      await titleInput.press('Enter');
      await expect(
        page.getByTestId('task-block').filter({ hasText: 'from brackets' })
      ).toBeVisible();
      await waitForSaved(page);
    } finally {
      await archiveNotesMatching(page.request, marker);
      await deleteTasksMatching(page.request, marker);
    }
  });
});
