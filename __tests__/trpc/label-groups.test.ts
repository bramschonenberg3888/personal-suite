import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@/generated/prisma/client';
import { labelGroupsRouter } from '@/trpc/routers/label-groups';
import { labelsRouter } from '@/trpc/routers/labels';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';
import { makeSession } from '../helpers/auth-session';

type Row = Record<string, any>;

const ctx = (db: unknown) => ({
  userId: DEFAULT_USER_ID,
  db: db as PrismaClient,
  session: makeSession(),
});

// In-memory stand-ins for the label group and label tables
function makeDb(initialGroups: Row[] = [], labels: Row[] = []) {
  const groups = new Map<string, Row>(initialGroups.map((g) => [g.id, { sortOrder: 0, ...g }]));
  let seq = 0;
  const sorted = (userId: string) =>
    [...groups.values()]
      .filter((g) => g.userId === userId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const labelGroup = {
    findMany: vi.fn(async ({ where }: { where: Row }) => sorted(where.userId)),
    findFirst: vi.fn(async ({ where }: { where: Row }) => {
      const g = groups.get(where.id);
      return g && g.userId === where.userId ? g : null;
    }),
    count: vi.fn(
      async ({ where }: { where: Row }) =>
        [...groups.values()].filter(
          (g) => g.userId === where.userId && (!where.id || where.id.in.includes(g.id))
        ).length
    ),
    createMany: vi.fn(async ({ data }: { data: Row[] }) => {
      for (const row of data) {
        const exists = [...groups.values()].some(
          (g) => g.userId === row.userId && g.key === row.key
        );
        if (!exists) groups.set(`g${++seq}`, { id: `g${seq}`, ...row });
      }
      return { count: data.length };
    }),
    create: vi.fn(async ({ data }: { data: Row }) => {
      const row = { id: `g${++seq}`, ...data };
      groups.set(row.id, row);
      return row;
    }),
    update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
      const row = { ...groups.get(where.id)!, ...data };
      groups.set(where.id, row);
      return row;
    }),
    delete: vi.fn(async ({ where }: { where: Row }) => {
      groups.delete(where.id);
    }),
  };
  const label = {
    count: vi.fn(
      async ({ where }: { where: Row }) =>
        labels.filter((l) => l.userId === where.userId && l.kind === where.kind).length
    ),
    findFirst: vi.fn(async ({ where }: { where: Row }) =>
      labels.find((l) => l.id === where.id && l.userId === where.userId)
    ),
    create: vi.fn(async ({ data }: { data: Row }) => ({ id: 'new', ...data })),
    update: vi.fn(async ({ data }: { data: Row }) => ({ id: 'l1', ...data })),
    findMany: vi.fn(async () =>
      labels.map((l) => ({ ...l, _count: { notes: l.notes ?? 0, tasks: l.tasks ?? 0 } }))
    ),
  };
  const db = {
    labelGroup,
    label,
    $transaction: vi.fn(async (fn: (_t: unknown) => Promise<unknown>) => fn({ labelGroup })),
  };
  return { db, groups, labelGroup, label };
}

const groupsCaller = (db: unknown) => createCallerFactory(labelGroupsRouter)(ctx(db));
const labelsCaller = (db: unknown) => createCallerFactory(labelsRouter)(ctx(db));

const own = (id: string, key: string, name: string, sortOrder = 0) => ({
  id,
  userId: DEFAULT_USER_ID,
  key,
  name,
  sortOrder,
});

describe('labelGroups.list', () => {
  it('seeds Theme, Subject and Category the first time, in that order, once', async () => {
    const { db, labelGroup } = makeDb();
    const first = await groupsCaller(db).list();
    expect(first.map((g) => [g.key, g.name])).toEqual([
      ['theme', 'Theme'],
      ['subject', 'Subject'],
      ['category', 'Category'],
    ]);
    await groupsCaller(db).list();
    expect(labelGroup.createMany).toHaveBeenCalledTimes(1);
  });

  it("does not touch another user's groups", async () => {
    const { db } = makeDb([{ id: 'x', userId: 'someone-else', key: 'theme', name: 'Theme' }]);
    const groups = await groupsCaller(db).list();
    expect(groups.every((g) => g.userId === DEFAULT_USER_ID)).toBe(true);
  });
});

describe('labelGroups.create', () => {
  it('makes a slug key, puts the group last and keeps keys unique', async () => {
    const { db } = makeDb([own('a', 'theme', 'Theme', 0), own('b', 'client-type', 'Other', 5)]);
    const group = await groupsCaller(db).create({ name: 'Client type' });
    expect(group).toMatchObject({ key: 'client-type-2', name: 'Client type', sortOrder: 6 });
  });

  it('rejects a duplicate name (any case)', async () => {
    const { db } = makeDb([own('a', 'theme', 'Theme')]);
    await expect(groupsCaller(db).create({ name: ' theme ' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });
});

describe('labelGroups.update', () => {
  it('renames without changing the key', async () => {
    const { db, groups } = makeDb([own('a', 'theme', 'Theme')]);
    await groupsCaller(db).update({ id: 'a', name: 'Topic' });
    expect(groups.get('a')).toMatchObject({ key: 'theme', name: 'Topic' });
  });

  it('rejects another name already taken and unknown groups', async () => {
    const { db } = makeDb([own('a', 'theme', 'Theme'), own('b', 'subject', 'Subject')]);
    await expect(groupsCaller(db).update({ id: 'a', name: 'subject' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(groupsCaller(db).update({ id: 'zzz', name: 'x' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('labelGroups.reorder', () => {
  it('stores the new order', async () => {
    const { db, groups } = makeDb([
      own('a', 'theme', 'Theme', 0),
      own('b', 'subject', 'Subject', 1),
      own('c', 'category', 'Category', 2),
    ]);
    await groupsCaller(db).reorder({ ids: ['c', 'a', 'b'] });
    expect(['c', 'a', 'b'].map((id) => groups.get(id)!.sortOrder)).toEqual([0, 1, 2]);
  });

  it("rejects ids that are not the user's own", async () => {
    const { db, labelGroup } = makeDb([own('a', 'theme', 'Theme')]);
    await expect(groupsCaller(db).reorder({ ids: ['a', 'foreign'] })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(labelGroup.update).not.toHaveBeenCalled();
  });
});

describe('labelGroups.delete', () => {
  it('is blocked while labels use the group', async () => {
    const { db, labelGroup } = makeDb(
      [own('a', 'theme', 'Theme'), own('b', 'subject', 'Subject')],
      [{ id: 'l1', userId: DEFAULT_USER_ID, kind: 'theme', name: 'x' }]
    );
    await expect(groupsCaller(db).delete({ id: 'a' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(labelGroup.delete).not.toHaveBeenCalled();
  });

  it('deletes an empty group but keeps the last one', async () => {
    const { db, groups } = makeDb([own('a', 'theme', 'Theme'), own('b', 'subject', 'Subject')]);
    await groupsCaller(db).delete({ id: 'a' });
    expect(groups.has('a')).toBe(false);
    await expect(groupsCaller(db).delete({ id: 'b' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(groups.has('b')).toBe(true);
  });
});

describe('labels with groups', () => {
  it('create accepts one of the user groups and rejects an unknown kind', async () => {
    const { db, label } = makeDb([own('a', 'client-type', 'Client type')]);
    await labelsCaller(db).create({ name: 'VIP', kind: 'client-type', color: 'purple' });
    expect(label.create).toHaveBeenCalledWith({
      data: { userId: DEFAULT_USER_ID, name: 'VIP', kind: 'client-type', color: 'purple' },
    });
    await expect(labelsCaller(db).create({ name: 'x', kind: 'nope' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('update can move a label to another group, but not to an unknown one', async () => {
    const { db, label } = makeDb(
      [own('a', 'theme', 'Theme'), own('b', 'subject', 'Subject')],
      [{ id: 'l1', userId: DEFAULT_USER_ID, kind: 'theme', name: 'x' }]
    );
    await labelsCaller(db).update({ id: 'l1', kind: 'subject' });
    expect(label.update).toHaveBeenCalledWith({ where: { id: 'l1' }, data: { kind: 'subject' } });
    await expect(labelsCaller(db).update({ id: 'l1', kind: 'nope' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('accepts the extended colours and rejects unknown ones', async () => {
    const { db } = makeDb([own('a', 'theme', 'Theme')]);
    await expect(
      labelsCaller(db).create({ name: 'x', kind: 'theme', color: 'lime' })
    ).resolves.toBeTruthy();
    await expect(
      labelsCaller(db).create({ name: 'x', kind: 'theme', color: 'magenta' as never })
    ).rejects.toBeTruthy();
  });

  it('list adds usage counts', async () => {
    const { db } = makeDb(
      [own('a', 'theme', 'Theme')],
      [{ id: 'l1', userId: DEFAULT_USER_ID, kind: 'theme', name: 'x', notes: 3, tasks: 2 }]
    );
    const [item] = await labelsCaller(db).list();
    expect(item).toMatchObject({ noteCount: 3, taskCount: 2 });
    expect(item).not.toHaveProperty('_count');
  });
});
