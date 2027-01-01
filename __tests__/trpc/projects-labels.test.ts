import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@/generated/prisma/client';
import { projectsRouter } from '@/trpc/routers/projects';
import { labelsRouter } from '@/trpc/routers/labels';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';
import { makeSession } from '../helpers/auth-session';

const ctx = (db: unknown) => ({
  userId: DEFAULT_USER_ID,
  db: db as PrismaClient,
  session: makeSession(),
});

function makeDb(project: Record<string, unknown> | null) {
  const tx = {
    project: { update: vi.fn(async ({ data }) => ({ id: 'p1', ...data })) },
    note: { updateMany: vi.fn(), deleteMany: vi.fn() },
    task: { updateMany: vi.fn(), deleteMany: vi.fn() },
    noteLink: { deleteMany: vi.fn() },
    label: { delete: vi.fn() },
  };
  const db = {
    project: { findFirst: vi.fn().mockResolvedValue(project) },
    client: {
      findFirst: vi.fn(async ({ where }) => (where.id === 'foreign' ? null : { id: where.id })),
    },
    label: { findFirst: vi.fn().mockResolvedValue({ id: 'l1', userId: DEFAULT_USER_ID }) },
    $transaction: vi.fn(async (fn: (_t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return { db, tx };
}

describe('projects.update', () => {
  const projects = (db: unknown) => createCallerFactory(projectsRouter)(ctx(db));

  it("moves the project's notes and tasks to its new client", async () => {
    const { db, tx } = makeDb({ id: 'p1', userId: DEFAULT_USER_ID, clientId: 'c1' });
    await projects(db).update({ id: 'p1', clientId: 'c2' });
    const expected = {
      where: { projectId: 'p1', userId: DEFAULT_USER_ID },
      data: { clientId: 'c2' },
    };
    expect(tx.note.updateMany).toHaveBeenCalledWith(expected);
    expect(tx.task.updateMany).toHaveBeenCalledWith(expected);
  });

  it('leaves notes and tasks alone when only the name changes', async () => {
    const { db, tx } = makeDb({ id: 'p1', userId: DEFAULT_USER_ID, clientId: 'c1' });
    await projects(db).update({ id: 'p1', name: 'Renamed', clientId: 'c1' });
    expect(tx.note.updateMany).not.toHaveBeenCalled();
    expect(tx.task.updateMany).not.toHaveBeenCalled();
  });

  it("rejects another user's project or client", async () => {
    const missing = makeDb(null);
    await expect(projects(missing.db).update({ id: 'p1', name: 'x' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    const own = makeDb({ id: 'p1', userId: DEFAULT_USER_ID, clientId: null });
    await expect(projects(own.db).update({ id: 'p1', clientId: 'foreign' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('labels.delete', () => {
  it('removes only the label and the links to it, keeping notes and tasks', async () => {
    const { db, tx } = makeDb(null);
    await createCallerFactory(labelsRouter)(ctx(db)).delete({ id: 'l1' });
    expect(tx.noteLink.deleteMany).toHaveBeenCalledWith({
      where: { targetType: 'label', targetId: 'l1' },
    });
    expect(tx.label.delete).toHaveBeenCalledWith({ where: { id: 'l1' } });
    expect(tx.note.deleteMany).not.toHaveBeenCalled();
    expect(tx.task.deleteMany).not.toHaveBeenCalled();
    expect(tx.note.updateMany).not.toHaveBeenCalled();
  });

  it("rejects another user's label", async () => {
    const { db, tx } = makeDb(null);
    db.label.findFirst.mockResolvedValue(null);
    await expect(
      createCallerFactory(labelsRouter)(ctx(db)).delete({ id: 'l1' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(tx.label.delete).not.toHaveBeenCalled();
  });
});
