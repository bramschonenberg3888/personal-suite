import { test, expect, type Page } from '@playwright/test';
import {
  createTask,
  deleteGroupsMatching,
  deleteLabelsMatching,
  deleteTasksMatching,
  resetSettings,
} from './workspace-api';

// These change preferences shared by the whole app, so they run one after the other
test.describe.configure({ mode: 'serial' });

const mainNav = (page: Page) => page.locator('aside nav[aria-label="Main"]');

async function openSettings(page: Page, tab: string) {
  await page.goto('/settings');
  await page.getByRole('tab', { name: tab }).click();
}

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date());
}

test.describe('Settings', () => {
  test.afterEach(async ({ page }) => {
    await resetSettings(page.request);
  });

  test('add, rename, reorder and delete a label group, and move a label between groups', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    const marker = `e2e${Date.now()}`;
    const groupName = `${marker} Area`;
    const renamed = `${marker} Region`;
    const labelName = `${marker} north`;

    try {
      await openSettings(page, 'Labels');
      const groupInputs = page.getByRole('textbox', { name: /^Name of group/ });
      await expect(groupInputs.first()).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'Name of group Theme' })).toBeVisible();

      // Add a group: it goes last
      await page.getByPlaceholder('New group').fill(groupName);
      await page.getByRole('button', { name: 'Add group' }).click();
      const groupInput = page.getByRole('textbox', { name: `Name of group ${groupName}` });
      await expect(groupInput).toBeVisible();
      const countBefore = await groupInputs.count();
      await expect(groupInputs.nth(countBefore - 1)).toHaveValue(groupName);

      // Rename it
      await groupInput.fill(renamed);
      await groupInput.blur();
      await expect(page.getByRole('textbox', { name: `Name of group ${renamed}` })).toHaveValue(
        renamed
      );

      // Move it up one place
      await page.getByRole('button', { name: `Move ${renamed} up` }).click();
      await expect(groupInputs.nth(countBefore - 2)).toHaveValue(renamed);

      // Add a label into it
      await page.getByPlaceholder('New label').fill(labelName);
      await page.getByRole('combobox', { name: 'Group of the new label' }).click();
      await page.getByRole('option', { name: renamed }).click();
      await page.getByRole('button', { name: 'Add label' }).click();
      const labelGroupSelect = page.getByRole('combobox', { name: `Group of ${labelName}` });
      await expect(labelGroupSelect).toHaveText(renamed);
      await expect(page.getByText('0 notes · 0 tasks').first()).toBeVisible();
      await page.screenshot({ path: 'test-results/settings-labels.png', fullPage: true });

      // A group with labels cannot be deleted
      await page.getByRole('button', { name: `Delete group ${renamed}` }).click();
      await page.getByRole('button', { name: `Delete group ${renamed}` }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'still has' })).toContainText(
        '1 label'
      );

      // Move the label to Theme, then the empty group can go
      await labelGroupSelect.click();
      await page.getByRole('option', { name: 'Theme', exact: true }).click();
      await expect(labelGroupSelect).toHaveText('Theme');
      await page.getByRole('button', { name: `Delete group ${renamed}` }).click();
      await page.getByRole('button', { name: `Delete group ${renamed}` }).click();
      await expect(page.getByRole('textbox', { name: `Name of group ${renamed}` })).toHaveCount(0);

      await page.getByRole('button', { name: `Delete label ${labelName}` }).click();
      await page.getByRole('button', { name: `Delete label ${labelName}` }).click();
      await expect(labelGroupSelect).toHaveCount(0);
    } finally {
      await deleteLabelsMatching(page.request, marker);
      await deleteGroupsMatching(page.request, marker);
    }

    // The blocked group delete answers 400 on purpose; anything else is a real error
    expect(consoleErrors.filter((e) => !e.includes('status of 400'))).toHaveLength(0);
  });

  test('hiding and reordering navigation items shows in the sidebar', async ({ page }) => {
    await openSettings(page, 'General');
    await expect(mainNav(page).getByRole('link', { name: 'Drawings' })).toBeVisible();

    await page.getByRole('switch', { name: 'Show Drawings' }).click();
    await expect(mainNav(page).getByRole('link', { name: 'Drawings' })).toHaveCount(0);
    await expect(page.getByRole('switch', { name: 'Show Home' })).toBeDisabled();

    await page.getByRole('button', { name: 'Move Tasks up' }).click();
    await expect(mainNav(page).getByRole('link')).toHaveText([
      'Home',
      'Tasks',
      'Hours',
      'Notes',
      'Finance',
    ]);

    // It survives a reload (saved, and rendered from the server)
    await page.reload();
    await expect(mainNav(page).getByRole('link')).toHaveText([
      'Home',
      'Tasks',
      'Hours',
      'Notes',
      'Finance',
    ]);
  });

  test('the accent colour is applied and remembered', async ({ page }) => {
    await openSettings(page, 'General');
    const saved = page.waitForResponse((r) => r.url().includes('settings.update'));
    await page.getByRole('radio', { name: 'Violet' }).click();
    await saved;
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'violet');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'violet');
    await page.screenshot({ path: 'test-results/settings-accent.png' });
  });

  test('the Today card shows what is due, lets you tick it off, and can be turned off', async ({
    page,
  }) => {
    const marker = `e2e-${Date.now()}`;
    try {
      await createTask(page.request, { title: `${marker} due today`, dueDate: today() });
      await page.goto('/');
      const card = page.getByRole('region', { name: 'Today' });
      const row = card.getByTestId('task-row').filter({ hasText: marker });
      await expect(row).toContainText('Today');
      await page.screenshot({ path: 'test-results/home-today.png', fullPage: true });
      await row.getByRole('checkbox').click();
      await expect(row).toHaveCount(0);

      await openSettings(page, 'Tasks and Home');
      const saved = page.waitForResponse((r) => r.url().includes('settings.update'));
      await page.getByRole('switch', { name: 'Show Today card' }).click();
      await saved;
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Today' })).toHaveCount(0);
    } finally {
      await deleteTasksMatching(page.request, marker);
    }
  });

  test('/start goes to the start page, hours by default', async ({ page }) => {
    await page.goto('/start');
    await expect(page).toHaveURL(/\/hours$/);

    await openSettings(page, 'General');
    await page.getByRole('combobox', { name: 'Start page' }).click();
    const saved = page.waitForResponse((r) => r.url().includes('settings.update'));
    await page.getByRole('option', { name: 'Tasks' }).click();
    await saved;
    await expect(page.getByRole('combobox', { name: 'Start page' })).toHaveText('Tasks');
    await page.goto('/start');
    await expect(page).toHaveURL(/\/tasks$/);
  });
});
