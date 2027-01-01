import type { APIRequestContext } from '@playwright/test';

// Direct tRPC calls (superjson wire format) for cleaning up what a test created
async function call(request: APIRequestContext, path: string, input: unknown) {
  const response = await request.post(`/api/trpc/${path}`, { data: { json: input } });
  return response.ok();
}

async function query<T>(request: APIRequestContext, path: string, input: unknown): Promise<T> {
  const encoded = encodeURIComponent(JSON.stringify({ json: input }));
  const response = await request.get(`/api/trpc/${path}?input=${encoded}`);
  const body = await response.json();
  return body.result.data.json as T;
}

export async function deleteTasksMatching(request: APIRequestContext, marker: string) {
  const tasks = await query<{ id: string; title: string }[]>(request, 'tasks.list', {
    view: 'all',
    includeDone: true,
  });
  for (const task of tasks.filter((t) => t.title.includes(marker))) {
    await call(request, 'tasks.delete', { id: task.id });
  }
}

export async function archiveNotesMatching(request: APIRequestContext, marker: string) {
  const notes = await query<{ id: string; title: string }[]>(request, 'notes.tree', undefined);
  for (const note of notes.filter((n) => n.title.includes(marker))) {
    await call(request, 'notes.archive', { id: note.id });
  }
}

export async function createTask(
  request: APIRequestContext,
  input: { title: string; dueDate?: string | null }
) {
  return call(request, 'tasks.create', input);
}

export async function createNote(
  request: APIRequestContext,
  input: { title: string; body?: string }
) {
  const response = await request.post('/api/trpc/notes.create', { data: { json: input } });
  const body = await response.json();
  return body.result.data.json.id as string;
}

// Puts every preference back to its default, so a test never leaves the navigation changed
export async function resetSettings(request: APIRequestContext) {
  return call(request, 'settings.update', {
    startPage: '/hours',
    nav: { hidden: [], order: [] },
    accent: 'blue',
    home: { showToday: true, todayLimit: 8 },
    tasks: { upcomingDays: 14, defaultView: 'last' },
    capture: { defaultMode: 'task', defaultDue: 'none' },
  });
}

export async function deleteLabelsMatching(request: APIRequestContext, marker: string) {
  const labels = await query<{ id: string; name: string }[]>(request, 'labels.list', undefined);
  for (const label of labels.filter((l) => l.name.includes(marker))) {
    await call(request, 'labels.delete', { id: label.id });
  }
}

export async function deleteGroupsMatching(request: APIRequestContext, marker: string) {
  const groups = await query<{ id: string; name: string }[]>(
    request,
    'labelGroups.list',
    undefined
  );
  for (const group of groups.filter((g) => g.name.includes(marker))) {
    await call(request, 'labelGroups.delete', { id: group.id });
  }
}
