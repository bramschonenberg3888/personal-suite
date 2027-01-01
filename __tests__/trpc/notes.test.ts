import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@/generated/prisma/client';
import { notesRouter, MAX_IMAGE_SIZE_MB } from '@/trpc/routers/notes';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';
import { makeSession } from '../helpers/auth-session';

type Row = Record<string, any>;

function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (cond && typeof cond === 'object' && 'in' in cond) return cond.in.includes(row[key]);
    if (cond && typeof cond === 'object' && 'notIn' in cond) return !cond.notIn.includes(row[key]);
    return row[key] === cond;
  });
}

// In-memory notes and tasks, enough to check how saveContent moves task ownership
function makeDb() {
  const notes = new Map<string, Row>([
    ['A', { id: 'A', userId: DEFAULT_USER_ID, archivedAt: null, parentId: null }],
    ['B', { id: 'B', userId: DEFAULT_USER_ID, archivedAt: null, parentId: 'A' }],
    ['X', { id: 'X', userId: 'other', archivedAt: null, parentId: null }],
  ]);
  const tasks = new Map<string, Row>([
    ['t1', { id: 't1', userId: DEFAULT_USER_ID, noteId: null }],
    ['t2', { id: 't2', userId: DEFAULT_USER_ID, noteId: null }],
    ['foreign', { id: 'foreign', userId: 'other', noteId: null }],
  ]);
  const links: Row[] = [];
  const tx = {
    note: {
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        Object.assign(notes.get(where.id)!, data);
        return { id: where.id, updatedAt: new Date() };
      }),
    },
    noteLink: {
      deleteMany: vi.fn(async ({ where }: { where: Row }) => {
        for (let i = links.length - 1; i >= 0; i--)
          if (matches(links[i], where)) links.splice(i, 1);
      }),
      createMany: vi.fn(async ({ data }: { data: Row[] }) => void links.push(...data)),
    },
    task: {
      updateMany: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        for (const task of tasks.values()) if (matches(task, where)) Object.assign(task, data);
      }),
    },
  };
  const db = {
    note: {
      findFirst: vi.fn(async ({ where }: { where: Row }) => {
        const note = notes.get(where.id);
        return note && note.userId === where.userId && note.archivedAt === null ? note : null;
      }),
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => ({
        ...notes.get(where.id),
        ...data,
      })),
    },
    noteImage: { create: vi.fn().mockResolvedValue({ id: 'img1' }) },
    $transaction: vi.fn(async (fn: (_t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return { db, tx, notes, tasks, links };
}

function caller(db: unknown) {
  return createCallerFactory(notesRouter)({
    userId: DEFAULT_USER_ID,
    db: db as PrismaClient,
    session: makeSession(),
  });
}

const taskBlock = (taskId: string) => ({
  id: `b-${taskId}`,
  type: 'task',
  props: { taskId },
  children: [],
});
const mentionBlock = (targetType: string, targetId: string) => ({
  type: 'paragraph',
  content: [{ type: 'mention', props: { targetType, targetId, label: 'x' } }],
  children: [],
});

describe('notes.saveContent', () => {
  it('stores the content, its plain text and rebuilds the links', async () => {
    const { db, notes, links } = makeDb();
    links.push({ sourceNoteId: 'A', targetType: 'client', targetId: 'old' });
    await caller(db).saveContent({
      id: 'A',
      content: [
        { type: 'heading', content: [{ type: 'text', text: 'Plan', styles: {} }], children: [] },
        mentionBlock('client', 'c1'),
      ],
    });
    expect(notes.get('A')!.contentText).toBe('Plan\n@x');
    expect(links).toEqual([{ sourceNoteId: 'A', targetType: 'client', targetId: 'c1' }]);
  });

  it('moves task ownership to the note saved last and never lets the other note release it', async () => {
    const { db, tasks } = makeDb();
    await caller(db).saveContent({ id: 'A', content: [taskBlock('t1'), taskBlock('t2')] });
    expect(tasks.get('t1')!.noteId).toBe('A');
    expect(tasks.get('t2')!.noteId).toBe('A');

    // The block was copied to B: B now owns it
    await caller(db).saveContent({ id: 'B', content: [taskBlock('t1')] });
    expect(tasks.get('t1')!.noteId).toBe('B');

    // A drops both blocks: t2 is released, t1 stays with B
    await caller(db).saveContent({ id: 'A', content: [] });
    expect(tasks.get('t1')!.noteId).toBe('B');
    expect(tasks.get('t2')!.noteId).toBeNull();
    // Released, not deleted
    expect(tasks.has('t2')).toBe(true);
  });

  it('ignores task ids that do not exist or belong to another user', async () => {
    const { db, tasks } = makeDb();
    await caller(db).saveContent({ id: 'A', content: [taskBlock('ghost'), taskBlock('foreign')] });
    expect(tasks.get('foreign')!.noteId).toBeNull();
    expect(tasks.has('ghost')).toBe(false);
  });

  it("rejects another user's note", async () => {
    const { db, tx } = makeDb();
    await expect(caller(db).saveContent({ id: 'X', content: [] })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(tx.note.update).not.toHaveBeenCalled();
  });
});

describe('notes.move', () => {
  it('refuses to move a note inside its own sub-page', async () => {
    const { db } = makeDb();
    await expect(caller(db).move({ id: 'A', parentId: 'B' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await caller(db).move({ id: 'B', parentId: null });
    expect(db.note.update).toHaveBeenCalled();
  });
});

describe('notes.uploadImage', () => {
  const limit = Math.ceil((MAX_IMAGE_SIZE_MB * 1024 * 1024 * 4) / 3);

  it('stores an image and returns its URL', async () => {
    const { db } = makeDb();
    const result = await caller(db).uploadImage({
      noteId: 'A',
      base64: Buffer.from('png-bytes').toString('base64'),
      mimeType: 'image/png',
    });
    expect(result).toEqual({ id: 'img1', url: '/api/notes/images/img1' });
    const data = db.noteImage.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ userId: DEFAULT_USER_ID, noteId: 'A', mimeType: 'image/png' });
    expect(Buffer.from(data.data).toString()).toBe('png-bytes');
  });

  it(`rejects images over ${MAX_IMAGE_SIZE_MB} MB`, async () => {
    const { db } = makeDb();
    await expect(
      caller(db).uploadImage({ noteId: 'A', base64: 'A'.repeat(limit + 4), mimeType: 'image/png' })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(db.noteImage.create).not.toHaveBeenCalled();
  });

  it('rejects SVG', async () => {
    const { db } = makeDb();
    await expect(
      caller(db).uploadImage({
        noteId: 'A',
        base64: 'AAAA',
        mimeType: 'image/svg+xml' as 'image/png',
      })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it("rejects another user's note", async () => {
    const { db } = makeDb();
    await expect(
      caller(db).uploadImage({ noteId: 'X', base64: 'AAAA', mimeType: 'image/png' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
