import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@/generated/prisma/client';
import { settingsRouter } from '@/trpc/routers/settings';
import { searchRouter } from '@/trpc/routers/search';
import { tasksRouter } from '@/trpc/routers/tasks';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';
import { DEFAULT_SETTINGS } from '@/lib/settings/settings-shared';
import { makeSession } from '../helpers/auth-session';

type Row = Record<string, any>;

const ctx = (db: unknown) => ({
  userId: DEFAULT_USER_ID,
  db: db as PrismaClient,
  session: makeSession(),
});

function makeSettingsDb(stored?: unknown) {
  let row = stored === undefined ? null : { userId: DEFAULT_USER_ID, data: stored };
  const userSettings = {
    findUnique: vi.fn(async () => row),
    upsert: vi.fn(async ({ create, update }: Row) => {
      row = row ? { ...row, ...update } : create;
      return row;
    }),
  };
  return { db: { userSettings }, userSettings };
}

describe('settings', () => {
  const settings = (db: unknown) => createCallerFactory(settingsRouter)(ctx(db));

  it('get returns the defaults when nothing is stored', async () => {
    expect(await settings(makeSettingsDb().db).get()).toEqual(DEFAULT_SETTINGS);
  });

  it('get survives a bad stored value', async () => {
    const { db } = makeSettingsDb({ accent: 'chartreuse', home: { todayLimit: 12 } });
    const result = await settings(db).get();
    expect(result.accent).toBe('blue');
    expect(result.home.todayLimit).toBe(12);
  });

  it('update merges a partial patch into what is stored', async () => {
    const { db, userSettings } = makeSettingsDb({ accent: 'teal' });
    const result = await settings(db).update({ home: { showToday: false } });
    expect(result.accent).toBe('teal');
    expect(result.home).toEqual({ showToday: false, todayLimit: 8 });
    expect(userSettings.upsert).toHaveBeenCalledTimes(1);
    const saved = await settings(db).get();
    expect(saved).toEqual(result);
  });

  it('update rejects invalid values and stores nothing', async () => {
    const { db, userSettings } = makeSettingsDb();
    await expect(settings(db).update({ accent: 'red' as never })).rejects.toBeTruthy();
    await expect(settings(db).update({ tasks: { upcomingDays: 5 as never } })).rejects.toBeTruthy();
    expect(userSettings.upsert).not.toHaveBeenCalled();
  });
});

// A tiny matcher for the Prisma where clauses the search router builds
function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'AND') return (cond as Row[]).every((c) => matches(row, c));
    if (key === 'OR') return (cond as Row[]).some((c) => matches(row, c));
    if (cond === null) return row[key] == null;
    if (cond && typeof cond === 'object' && 'contains' in cond) {
      return String(row[key] ?? '')
        .toLowerCase()
        .includes(String(cond.contains).toLowerCase());
    }
    if (cond && typeof cond === 'object' && 'not' in cond) return row[key] !== cond.not;
    return row[key] === cond;
  });
}

function table(rows: Row[]) {
  return {
    findMany: vi.fn(async ({ where, take }: { where: Row; take?: number }) =>
      rows
        .filter((r) => matches(r, where))
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .slice(0, take)
    ),
  };
}

const at = (day: string) => new Date(`${day}T10:00:00.000Z`);
const mine = { userId: DEFAULT_USER_ID };

function makeSearchDb() {
  return {
    note: table([
      {
        id: 'n1',
        ...mine,
        title: 'Acme planning',
        contentText: 'budget and scope',
        archivedAt: null,
        updatedAt: at('2027-01-01'),
        icon: null,
        project: null,
      },
      {
        id: 'n2',
        ...mine,
        title: 'Meeting',
        contentText: 'talked about the Acme plan for next quarter',
        archivedAt: null,
        updatedAt: at('2027-01-02'),
        icon: null,
        project: { name: 'Acme' },
      },
      {
        id: 'n3',
        ...mine,
        title: 'Acme plan archived',
        contentText: '',
        archivedAt: at('2026-12-01'),
        updatedAt: at('2027-01-03'),
        icon: null,
        project: null,
      },
      {
        id: 'n4',
        userId: 'someone-else',
        title: 'Acme plan secret',
        contentText: '',
        archivedAt: null,
        updatedAt: at('2027-01-03'),
        icon: null,
        project: null,
      },
    ]),
    task: table([
      {
        id: 't1',
        ...mine,
        title: 'Send plan to Acme',
        description: null,
        status: 'done',
        dueDate: null,
        updatedAt: at('2027-01-05'),
        project: null,
      },
      {
        id: 't2',
        ...mine,
        title: 'Review plan',
        description: 'for Acme',
        status: 'todo',
        dueDate: new Date('2027-01-10T00:00:00.000Z'),
        updatedAt: at('2027-01-01'),
        project: null,
      },
    ]),
    project: table([
      {
        id: 'p1',
        ...mine,
        name: 'Acme website',
        archived: false,
        updatedAt: at('2027-01-01'),
        client: { name: 'Acme BV' },
      },
      {
        id: 'p2',
        ...mine,
        name: 'Acme old',
        archived: true,
        updatedAt: at('2027-01-01'),
        client: null,
      },
    ]),
    client: table([{ id: 'c1', ...mine, name: 'Acme BV', updatedAt: at('2027-01-01') }]),
    label: table([
      { id: 'l1', ...mine, name: 'Acme', kind: 'subject', updatedAt: at('2027-01-01') },
    ]),
    labelGroup: table([
      { id: 'g1', ...mine, key: 'subject', name: 'Topic', updatedAt: at('2027-01-01') },
    ]),
  };
}

describe('search.all', () => {
  const search = (db: unknown) => createCallerFactory(searchRouter)(ctx(db));

  it('returns nothing for an empty query', async () => {
    expect(await search(makeSearchDb()).all({ query: '   ' })).toEqual([]);
  });

  it('ANDs the words: every word must appear in the title or the body', async () => {
    const results = await search(makeSearchDb()).all({ query: 'acme plan', types: ['note'] });
    expect(results.map((r) => r.id)).toEqual(['n1', 'n2']);
    expect(await search(makeSearchDb()).all({ query: 'acme zzz', types: ['note'] })).toEqual([]);
  });

  it('ranks a title match before a body match and gives a snippet for the body', async () => {
    const results = await search(makeSearchDb()).all({ query: 'acme plan', types: ['note'] });
    expect(results[0]).toMatchObject({ id: 'n1', snippet: null });
    expect(results[1].snippet).toMatchObject({ match: 'Acme' });
  });

  it("only searches live notes and the user's own rows", async () => {
    const results = await search(makeSearchDb()).all({ query: 'acme plan', types: ['note'] });
    expect(results.map((r) => r.id)).not.toContain('n3');
    expect(results.map((r) => r.id)).not.toContain('n4');
  });

  it('lists done tasks after open ones even when they rank higher', async () => {
    const results = await search(makeSearchDb()).all({ query: 'plan', types: ['task'] });
    expect(results.map((r) => r.id)).toEqual(['t2', 't1']);
    expect(results[1].hint).toContain('Done');
  });

  it('skips archived projects and names the label group', async () => {
    const results = await search(makeSearchDb()).all({ query: 'acme' });
    expect(results.filter((r) => r.type === 'project').map((r) => r.id)).toEqual(['p1']);
    expect(results.find((r) => r.type === 'label')).toMatchObject({ hint: 'Topic' });
    expect(results.find((r) => r.type === 'client')).toMatchObject({ id: 'c1' });
  });

  it('only queries the requested types', async () => {
    const db = makeSearchDb();
    await search(db).all({ query: 'acme', types: ['project'] });
    expect(db.project.findMany).toHaveBeenCalled();
    expect(db.note.findMany).not.toHaveBeenCalled();
    expect(db.task.findMany).not.toHaveBeenCalled();
  });
});

describe('tasks.list filters', () => {
  const list = async (input: Row) => {
    const findMany = vi.fn(async () => []);
    await createCallerFactory(tasksRouter)(ctx({ task: { findMany } })).list(input);
    return (findMany.mock.calls[0] as unknown as [Row])[0].where as Row;
  };

  it('inbox means open, no due date, no client and no project', async () => {
    expect(await list({ view: 'inbox' })).toMatchObject({
      userId: DEFAULT_USER_ID,
      status: { not: 'done' },
      dueDate: null,
      clientId: null,
      projectId: null,
    });
  });

  it('upcoming uses the window from the setting, 14 days by default', async () => {
    const days = (where: Row) =>
      Math.round((where.dueDate.lte.getTime() - where.dueDate.gt.getTime()) / 86_400_000);
    expect(days(await list({ view: 'upcoming' }))).toBe(14);
    expect(days(await list({ view: 'upcoming', upcomingDays: 30 }))).toBe(30);
  });

  it('rejects a window outside 1-90 days', async () => {
    await expect(list({ view: 'upcoming', upcomingDays: 200 })).rejects.toBeTruthy();
    await expect(list({ view: 'upcoming', upcomingDays: 0 })).rejects.toBeTruthy();
  });
});
