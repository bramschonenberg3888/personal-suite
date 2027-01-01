import { describe, it, expect, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { tasksRouter } from '@/trpc/routers/tasks';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';
import { makeSession } from '../helpers/auth-session';

type Row = Record<string, any>;

const uniqueError = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

// A tiny in-memory stand-in for the task table, enough for setStatus and its recurrence logic
function makeTaskDb(initial: Row[], opts: { raceOnCreate?: boolean } = {}) {
  const tasks = new Map<string, Row>(initial.map((t) => [t.id, { labels: [], ...t }]));
  let seq = 0;
  let raced = false;
  const withRelations = (task: Row) => ({
    ...task,
    client: null,
    project: null,
    note: null,
    recurrenceNext: [...tasks.values()].find((t) => t.recurrenceSourceId === task.id) ?? null,
  });
  const task = {
    findFirst: vi.fn(async ({ where }: { where: Row }) => {
      if (where.recurrenceSourceId) {
        return (
          [...tasks.values()].find((t) => t.recurrenceSourceId === where.recurrenceSourceId) ?? null
        );
      }
      const found = tasks.get(where.id);
      return found && found.userId === where.userId ? found : null;
    }),
    findUniqueOrThrow: vi.fn(async ({ where }: { where: Row }) =>
      withRelations(tasks.get(where.id)!)
    ),
    update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
      const updated = { ...tasks.get(where.id)!, ...data };
      tasks.set(where.id, updated);
      return withRelations(updated);
    }),
    create: vi.fn(async ({ data }: { data: Row }) => {
      if (opts.raceOnCreate && !raced) {
        // Simulates another request spawning the successor between our check and our insert
        raced = true;
        tasks.set('racer', {
          id: 'racer',
          userId: DEFAULT_USER_ID,
          recurrenceSourceId: data.recurrenceSourceId,
        });
        throw uniqueError();
      }
      if ([...tasks.values()].some((t) => t.recurrenceSourceId === data.recurrenceSourceId)) {
        throw uniqueError();
      }
      const { labels, ...rest } = data;
      const row = {
        id: `spawn${++seq}`,
        status: 'todo',
        completedAt: null,
        labels: labels.connect,
        ...rest,
      };
      tasks.set(row.id, row);
      return withRelations(row);
    }),
  };
  const db = {
    task,
    $transaction: vi.fn(async (fn: (_tx: unknown) => Promise<unknown>) => fn({ task })),
  };
  return { db, tasks };
}

function caller(db: unknown) {
  return createCallerFactory(tasksRouter)({
    userId: DEFAULT_USER_ID,
    db: db as PrismaClient,
    session: makeSession(),
  });
}

const weekly = {
  id: 't1',
  userId: DEFAULT_USER_ID,
  title: 'Send timesheet',
  description: null,
  status: 'todo',
  priority: 'high',
  dueDate: new Date('2027-01-01T00:00:00Z'),
  recurrence: { freq: 'weekly', interval: 1 },
  recurrenceSourceId: null,
  clientId: 'c1',
  projectId: 'p1',
  labels: [{ id: 'l1', name: 'Admin', kind: 'theme', color: null }],
};

describe('tasks.setStatus', () => {
  it('rejects a task that belongs to someone else', async () => {
    const { db } = makeTaskDb([{ ...weekly, userId: 'other' }]);
    await expect(caller(db).setStatus({ id: 't1', status: 'done' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('spawns the next occurrence with the same fields when a repeating task is done', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
    try {
      const { db } = makeTaskDb([weekly]);
      const result = await caller(db).setStatus({ id: 't1', status: 'done' });
      expect(result.task.status).toBe('done');
      expect(result.task.completedAt).toBeInstanceOf(Date);
      expect(result.spawned).toMatchObject({
        title: 'Send timesheet',
        priority: 'high',
        dueDate: '2027-01-08',
        recurrenceSourceId: 't1',
        clientId: 'c1',
        projectId: 'p1',
        status: 'todo',
      });
      expect(db.task.create.mock.calls[0][0].data.labels).toEqual({ connect: [{ id: 'l1' }] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('done → todo → done spawns exactly one next task', async () => {
    const { db, tasks } = makeTaskDb([weekly]);
    const first = await caller(db).setStatus({ id: 't1', status: 'done' });
    expect(first.spawned).not.toBeNull();
    const back = await caller(db).setStatus({ id: 't1', status: 'todo' });
    expect(back.task.completedAt).toBeNull();
    expect(back.spawned).toBeNull();
    const again = await caller(db).setStatus({ id: 't1', status: 'done' });
    expect(again.spawned).toBeNull();
    expect([...tasks.values()].filter((t) => t.recurrenceSourceId === 't1')).toHaveLength(1);
    expect(db.task.create).toHaveBeenCalledTimes(1);
  });

  it('treats a unique violation as already spawned and retries without spawning', async () => {
    const { db, tasks } = makeTaskDb([weekly], { raceOnCreate: true });
    const result = await caller(db).setStatus({ id: 't1', status: 'done' });
    expect(result.spawned).toBeNull();
    expect(result.task.status).toBe('done');
    expect(db.$transaction).toHaveBeenCalledTimes(2);
    expect([...tasks.values()].filter((t) => t.recurrenceSourceId === 't1')).toHaveLength(1);
  });

  it('does not spawn for a task without a rule', async () => {
    const { db } = makeTaskDb([{ ...weekly, recurrence: null }]);
    const result = await caller(db).setStatus({ id: 't1', status: 'done' });
    expect(result.spawned).toBeNull();
    expect(db.task.create).not.toHaveBeenCalled();
  });
});

function makeCreateDb(project: Row | null = null) {
  return {
    project: { findFirst: vi.fn().mockResolvedValue(project) },
    client: { findFirst: vi.fn().mockResolvedValue({ id: 'c1' }) },
    label: { count: vi.fn(async ({ where }: { where: Row }) => where.id.in.length) },
    note: { findFirst: vi.fn().mockResolvedValue(null) },
    task: {
      create: vi.fn(async (_args: { data: Row }) => ({ id: 'new' })),
      findUniqueOrThrow: vi.fn(async () => ({
        id: 'new',
        labels: [],
        client: null,
        project: null,
        note: null,
      })),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  };
}

describe('tasks.create', () => {
  it('requires a due date for a repeating task', async () => {
    const db = makeCreateDb();
    await expect(
      caller(db).create({ title: 'x', recurrence: { freq: 'daily', interval: 1 } })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it("takes the project's client and rejects a different one", async () => {
    const db = makeCreateDb({ clientId: 'c1' });
    await caller(db).create({ title: 'x', projectId: 'p1' });
    expect(db.task.create.mock.calls[0][0].data).toMatchObject({ clientId: 'c1', projectId: 'p1' });
    await expect(
      caller(db).create({ title: 'x', projectId: 'p1', clientId: 'c2' })
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('keeps the given client for a personal project', async () => {
    const db = makeCreateDb({ clientId: null });
    await caller(db).create({ title: 'x', projectId: 'p1', clientId: 'c1' });
    expect(db.task.create.mock.calls[0][0].data).toMatchObject({ clientId: 'c1', projectId: 'p1' });
  });

  it('rejects a note that is not the user’s', async () => {
    const db = makeCreateDb();
    await expect(caller(db).create({ title: 'x', noteId: 'n-other' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('inherits client, project and labels from its note', async () => {
    const db = makeCreateDb({ clientId: 'c1' });
    db.note.findFirst.mockResolvedValue({
      id: 'n1',
      clientId: 'c1',
      projectId: 'p1',
      labels: [{ id: 'l1' }],
    });
    await caller(db).create({ title: 'x', noteId: 'n1', dueDate: '2027-01-05' });
    const data = db.task.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ noteId: 'n1', clientId: 'c1', projectId: 'p1' });
    expect(data.labels).toEqual({ connect: [{ id: 'l1' }] });
    expect(data.dueDate.toISOString()).toBe('2027-01-05T00:00:00.000Z');
  });
});

describe('tasks.delete', () => {
  it('removes mentions of the task in the same transaction', async () => {
    const tx = { noteLink: { deleteMany: vi.fn() }, task: { delete: vi.fn() } };
    const db = {
      task: { findFirst: vi.fn().mockResolvedValue({ id: 't1', userId: DEFAULT_USER_ID }) },
      $transaction: vi.fn(async (fn: (_t: typeof tx) => Promise<unknown>) => fn(tx)),
    };
    await caller(db).delete({ id: 't1' });
    expect(tx.noteLink.deleteMany).toHaveBeenCalledWith({
      where: { targetType: 'task', targetId: 't1' },
    });
    expect(tx.task.delete).toHaveBeenCalledWith({ where: { id: 't1' } });
  });
});
