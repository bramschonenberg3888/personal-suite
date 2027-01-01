import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { MAX_LABEL_GROUPS, groupKeyFromName } from '@/lib/tasks/task-shared';
import { ensureLabelGroups, idInput, isUniqueViolation, type Db } from './workspace-shared';

const name = z.string().trim().min(1).max(40);

async function ownGroup(db: Db, userId: string, id: string) {
  const group = await db.labelGroup.findFirst({ where: { id, userId } });
  if (!group) throw new TRPCError({ code: 'NOT_FOUND', message: 'Label group not found' });
  return group;
}

const DUPLICATE = 'A group with that name already exists';

function sameName(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export const labelGroupsRouter = createTRPCRouter({
  list: protectedProcedure.query(({ ctx }) => ensureLabelGroups(ctx.db, ctx.userId)),

  create: protectedProcedure.input(z.object({ name })).mutation(async ({ ctx, input }) => {
    const groups = await ensureLabelGroups(ctx.db, ctx.userId);
    if (groups.length >= MAX_LABEL_GROUPS) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: `At most ${MAX_LABEL_GROUPS} groups`,
      });
    }
    if (groups.some((g) => sameName(g.name, input.name))) {
      throw new TRPCError({ code: 'CONFLICT', message: DUPLICATE });
    }
    const base = groupKeyFromName(input.name);
    const taken = new Set(groups.map((g) => g.key));
    let key = base;
    for (let n = 2; taken.has(key); n++) key = `${base}-${n}`;
    try {
      return await ctx.db.labelGroup.create({
        data: {
          userId: ctx.userId,
          key,
          name: input.name,
          sortOrder: Math.max(-1, ...groups.map((g) => g.sortOrder)) + 1,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new TRPCError({ code: 'CONFLICT', message: DUPLICATE });
      throw error;
    }
  }),

  update: protectedProcedure
    .input(z.object({ id: idInput, name }))
    .mutation(async ({ ctx, input }) => {
      const group = await ownGroup(ctx.db, ctx.userId, input.id);
      const groups = await ensureLabelGroups(ctx.db, ctx.userId);
      if (groups.some((g) => g.id !== group.id && sameName(g.name, input.name))) {
        throw new TRPCError({ code: 'CONFLICT', message: DUPLICATE });
      }
      return ctx.db.labelGroup.update({ where: { id: group.id }, data: { name: input.name } });
    }),

  // The ids in their new order; only the user's own groups are accepted
  reorder: protectedProcedure
    .input(z.object({ ids: z.array(idInput).min(1).max(MAX_LABEL_GROUPS) }))
    .mutation(async ({ ctx, input }) => {
      const ids = [...new Set(input.ids)];
      const count = await ctx.db.labelGroup.count({
        where: { id: { in: ids }, userId: ctx.userId },
      });
      if (count !== ids.length) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Label group not found' });
      }
      await ctx.db.$transaction(async (tx) => {
        for (const [index, id] of ids.entries()) {
          await tx.labelGroup.update({ where: { id }, data: { sortOrder: index } });
        }
      });
      return { ids };
    }),

  // A group that still has labels cannot go (move or delete them first). The last group stays, so the
  // defaults are never re-created behind the user's back.
  delete: protectedProcedure.input(z.object({ id: idInput })).mutation(async ({ ctx, input }) => {
    const group = await ownGroup(ctx.db, ctx.userId, input.id);
    const used = await ctx.db.label.count({ where: { userId: ctx.userId, kind: group.key } });
    if (used > 0) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: `This group still has ${used} ${used === 1 ? 'label' : 'labels'}. Move or delete them first.`,
      });
    }
    const groups = await ctx.db.labelGroup.count({ where: { userId: ctx.userId } });
    if (groups <= 1) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Keep at least one group' });
    }
    await ctx.db.labelGroup.delete({ where: { id: group.id } });
    return { id: group.id };
  }),
});
