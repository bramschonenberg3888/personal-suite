import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { Prisma } from '@/generated/prisma/client';
import { createTRPCRouter, protectedProcedure } from '../init';
import { extractRefs, LINK_TARGET_TYPES, textToBlocks } from '@/lib/notes/extract-refs';
import {
  LABEL_SELECT,
  REF_SELECT,
  idInput,
  optionalRef,
  resolveClientProject,
  verifyLabels,
  type Db,
} from './workspace-shared';

// Same cap as invoice uploads: base64 in a tRPC call, and Vercel rejects bodies over 4.5 MB
export const MAX_IMAGE_SIZE_MB = 3;
const MAX_IMAGE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;
const MAX_IMAGE_BASE64 = Math.ceil((MAX_IMAGE_BYTES * 4) / 3);
// No SVG: it can carry script
export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
const MAX_DEPTH = 50;

const title = z.string().trim().max(300);
const icon = z.string().max(16).nullish();

async function ownNote(db: Db, userId: string, id: string) {
  const note = await db.note.findFirst({ where: { id, userId, archivedAt: null } });
  if (!note) throw new TRPCError({ code: 'NOT_FOUND', message: 'Note not found' });
  return note;
}

// The note and every live note below it
async function subtreeIds(db: Db, userId: string, rootId: string): Promise<string[]> {
  const ids = [rootId];
  let frontier = [rootId];
  for (let depth = 0; frontier.length && depth < MAX_DEPTH; depth++) {
    const children = await db.note.findMany({
      where: { parentId: { in: frontier }, userId, archivedAt: null },
      select: { id: true },
    });
    frontier = children.map((c) => c.id).filter((id) => !ids.includes(id));
    ids.push(...frontier);
  }
  return ids;
}

const TREE_SELECT = {
  id: true,
  title: true,
  icon: true,
  parentId: true,
  clientId: true,
  projectId: true,
  sortOrder: true,
  updatedAt: true,
  labels: { select: { id: true } },
} satisfies Prisma.NoteSelect;

export const notesRouter = createTRPCRouter({
  // Flat list of live notes; the UI builds the tree. Filters are for the hub pages.
  tree: protectedProcedure
    .input(
      z
        .object({
          clientId: idInput.optional(),
          projectId: idInput.optional(),
          labelId: idInput.optional(),
        })
        .optional()
    )
    .query(({ ctx, input }) =>
      ctx.db.note.findMany({
        where: {
          userId: ctx.userId,
          archivedAt: null,
          ...(input?.clientId && { clientId: input.clientId }),
          ...(input?.projectId && { projectId: input.projectId }),
          ...(input?.labelId && { labels: { some: { id: input.labelId } } }),
        },
        select: TREE_SELECT,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      })
    ),

  byId: protectedProcedure.input(z.object({ id: idInput })).query(async ({ ctx, input }) => {
    const note = await ctx.db.note.findFirst({
      where: { id: input.id, userId: ctx.userId, archivedAt: null },
      include: {
        labels: LABEL_SELECT,
        client: REF_SELECT,
        project: { select: { id: true, name: true, clientId: true } },
        parent: { select: { id: true, title: true, icon: true } },
        children: {
          where: { archivedAt: null },
          select: { id: true, title: true, icon: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });
    if (!note) throw new TRPCError({ code: 'NOT_FOUND', message: 'Note not found' });
    return note;
  }),

  // A sub-page copies its parent's client, project and labels
  create: protectedProcedure
    .input(
      z.object({
        title: title.optional(),
        icon,
        parentId: optionalRef,
        clientId: optionalRef,
        projectId: optionalRef,
        labelIds: z.array(idInput).max(50).optional(),
        // Plain text for the body (quick capture); each line becomes a paragraph
        body: z.string().max(50_000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      let refs: { clientId: string | null; projectId: string | null };
      let labels: string[];
      if (input.parentId) {
        const parent = await ctx.db.note.findFirst({
          where: { id: input.parentId, userId: ctx.userId, archivedAt: null },
          include: { labels: { select: { id: true } } },
        });
        if (!parent) throw new TRPCError({ code: 'NOT_FOUND', message: 'Parent note not found' });
        refs = { clientId: parent.clientId, projectId: parent.projectId };
        labels = parent.labels.map((l) => l.id);
      } else {
        refs = await resolveClientProject(ctx.db, ctx.userId, input);
        labels = await verifyLabels(ctx.db, ctx.userId, input.labelIds ?? []);
      }
      const blocks = textToBlocks(input.body ?? '');
      const siblings = await ctx.db.note.count({
        where: { userId: ctx.userId, parentId: input.parentId ?? null },
      });
      return ctx.db.note.create({
        data: {
          userId: ctx.userId,
          title: input.title ?? '',
          icon: input.icon ?? null,
          ...(blocks.length > 0 && {
            content: blocks as Prisma.InputJsonValue,
            contentText: extractRefs(blocks).text,
          }),
          parentId: input.parentId ?? null,
          sortOrder: siblings,
          ...refs,
          labels: { connect: labels.map((id) => ({ id })) },
        },
        select: TREE_SELECT,
      });
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: idInput,
        title: title.optional(),
        icon,
        clientId: optionalRef,
        projectId: optionalRef,
        labelIds: z.array(idInput).max(50).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const note = await ownNote(ctx.db, ctx.userId, input.id);
      const refs = await resolveClientProject(ctx.db, ctx.userId, input, note);
      const labels =
        input.labelIds === undefined
          ? undefined
          : await verifyLabels(ctx.db, ctx.userId, input.labelIds);
      return ctx.db.note.update({
        where: { id: note.id },
        data: {
          ...(input.title !== undefined && { title: input.title }),
          ...(input.icon !== undefined && { icon: input.icon }),
          ...refs,
          ...(labels && { labels: { set: labels.map((id) => ({ id })) } }),
        },
        select: TREE_SELECT,
      });
    }),

  // Stores the blocks and, in the same transaction, rebuilds the note's links and claims the tasks
  // whose blocks it holds. The last note saved with a task block owns that task; tasks whose block
  // left this note are released (never deleted). Unknown or foreign task ids are ignored.
  saveContent: protectedProcedure
    .input(
      z.object({
        id: idInput,
        content: z.array(z.record(z.string(), z.unknown())).max(10_000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const note = await ownNote(ctx.db, ctx.userId, input.id);
      const { text, mentions, taskIds } = extractRefs(input.content);
      return ctx.db.$transaction(async (tx) => {
        const saved = await tx.note.update({
          where: { id: note.id },
          data: { content: input.content as Prisma.InputJsonValue, contentText: text },
          select: { id: true, updatedAt: true },
        });
        await tx.noteLink.deleteMany({ where: { sourceNoteId: note.id } });
        if (mentions.length) {
          await tx.noteLink.createMany({
            data: mentions.map((m) => ({ sourceNoteId: note.id, ...m })),
            skipDuplicates: true,
          });
        }
        await tx.task.updateMany({
          where: { userId: ctx.userId, noteId: note.id, id: { notIn: taskIds } },
          data: { noteId: null },
        });
        if (taskIds.length) {
          await tx.task.updateMany({
            where: { userId: ctx.userId, id: { in: taskIds } },
            data: { noteId: note.id },
          });
        }
        return saved;
      });
    }),

  move: protectedProcedure
    .input(z.object({ id: idInput, parentId: idInput.nullable() }))
    .mutation(async ({ ctx, input }) => {
      await ownNote(ctx.db, ctx.userId, input.id);
      // Walk up from the new parent: reaching the note itself would make a cycle
      let cursor = input.parentId;
      for (let depth = 0; cursor; depth++) {
        if (cursor === input.id || depth > MAX_DEPTH) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'A note cannot move inside itself' });
        }
        const parent: { parentId: string | null } = await ownNote(ctx.db, ctx.userId, cursor);
        cursor = parent.parentId;
      }
      return ctx.db.note.update({
        where: { id: input.id },
        data: { parentId: input.parentId },
        select: TREE_SELECT,
      });
    }),

  // Archives the note with its sub-pages, drops links that point at them and releases their tasks
  archive: protectedProcedure.input(z.object({ id: idInput })).mutation(async ({ ctx, input }) => {
    await ownNote(ctx.db, ctx.userId, input.id);
    const ids = await subtreeIds(ctx.db, ctx.userId, input.id);
    await ctx.db.$transaction(async (tx) => {
      await tx.note.updateMany({
        where: { id: { in: ids }, userId: ctx.userId },
        data: { archivedAt: new Date() },
      });
      await tx.noteLink.deleteMany({ where: { targetType: 'note', targetId: { in: ids } } });
      await tx.task.updateMany({
        where: { noteId: { in: ids }, userId: ctx.userId },
        data: { noteId: null },
      });
    });
    return { ids };
  }),

  // Live notes that mention the target
  backlinks: protectedProcedure
    .input(z.object({ targetType: z.enum(LINK_TARGET_TYPES), targetId: idInput }))
    .query(async ({ ctx, input }) => {
      const links = await ctx.db.noteLink.findMany({
        where: {
          targetType: input.targetType,
          targetId: input.targetId,
          sourceNote: { userId: ctx.userId, archivedAt: null },
        },
        select: { sourceNote: { select: { id: true, title: true, icon: true, updatedAt: true } } },
      });
      return links
        .map((l) => l.sourceNote)
        .filter((n) => n.id !== input.targetId)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    }),

  uploadImage: protectedProcedure
    .input(
      z.object({
        noteId: idInput,
        base64: z.string().max(MAX_IMAGE_BASE64, `Image too large (max ${MAX_IMAGE_SIZE_MB} MB)`),
        mimeType: z.enum(IMAGE_MIME_TYPES, { error: 'Use a PNG, JPG, WebP or GIF image' }),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await ownNote(ctx.db, ctx.userId, input.noteId);
      const data = Buffer.from(input.base64, 'base64');
      if (data.length === 0 || data.length > MAX_IMAGE_BYTES) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: `Image too large (max ${MAX_IMAGE_SIZE_MB} MB)`,
        });
      }
      const image = await ctx.db.noteImage.create({
        data: { userId: ctx.userId, noteId: input.noteId, mimeType: input.mimeType, data },
        select: { id: true },
      });
      return { id: image.id, url: `/api/notes/images/${image.id}` };
    }),
});
