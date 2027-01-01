import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { LABEL_COLORS } from '@/lib/tasks/task-shared';
import { assertLabelGroup, idInput, rethrowUnique, type Db } from './workspace-shared';

const name = z.string().trim().min(1).max(80);
const color = z.enum(LABEL_COLORS).nullish();
const kind = z.string().trim().min(1).max(60);

async function ownLabel(db: Db, userId: string, id: string) {
  const label = await db.label.findFirst({ where: { id, userId } });
  if (!label) throw new TRPCError({ code: 'NOT_FOUND', message: 'Label not found' });
  return label;
}

const DUPLICATE = 'A label with that name and kind already exists';

export const labelsRouter = createTRPCRouter({
  // noteCount only counts live notes (not archived ones)
  list: protectedProcedure.query(async ({ ctx }) => {
    const labels = await ctx.db.label.findMany({
      where: { userId: ctx.userId },
      include: {
        _count: { select: { notes: { where: { archivedAt: null } }, tasks: true } },
      },
      orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    });
    return labels.map(({ _count, ...label }) => ({
      ...label,
      noteCount: _count.notes,
      taskCount: _count.tasks,
    }));
  }),

  byId: protectedProcedure
    .input(z.object({ id: idInput }))
    .query(({ ctx, input }) => ownLabel(ctx.db, ctx.userId, input.id)),

  create: protectedProcedure
    .input(z.object({ name, kind, color }))
    .mutation(async ({ ctx, input }) => {
      await assertLabelGroup(ctx.db, ctx.userId, input.kind);
      try {
        return await ctx.db.label.create({
          data: {
            userId: ctx.userId,
            name: input.name,
            kind: input.kind,
            color: input.color ?? null,
          },
        });
      } catch (error) {
        rethrowUnique(error, DUPLICATE);
      }
    }),

  update: protectedProcedure
    .input(z.object({ id: idInput, name: name.optional(), kind: kind.optional(), color }))
    .mutation(async ({ ctx, input }) => {
      await ownLabel(ctx.db, ctx.userId, input.id);
      if (input.kind !== undefined) await assertLabelGroup(ctx.db, ctx.userId, input.kind);
      try {
        return await ctx.db.label.update({
          where: { id: input.id },
          data: {
            ...(input.name !== undefined && { name: input.name }),
            ...(input.kind !== undefined && { kind: input.kind }),
            ...(input.color !== undefined && { color: input.color }),
          },
        });
      } catch (error) {
        rethrowUnique(error, DUPLICATE);
      }
    }),

  // Only the label goes: its notes and tasks stay (the implicit join rows cascade), and mentions
  // of it are removed.
  delete: protectedProcedure.input(z.object({ id: idInput })).mutation(async ({ ctx, input }) => {
    await ownLabel(ctx.db, ctx.userId, input.id);
    await ctx.db.$transaction(async (tx) => {
      await tx.noteLink.deleteMany({ where: { targetType: 'label', targetId: input.id } });
      await tx.label.delete({ where: { id: input.id } });
    });
    return { id: input.id };
  }),
});
