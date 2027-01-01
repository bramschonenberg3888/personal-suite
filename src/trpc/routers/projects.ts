import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { REF_SELECT, idInput, optionalRef, rethrowUnique, type Db } from './workspace-shared';

const name = z.string().trim().min(1).max(120);

async function ownProject(db: Db, userId: string, id: string) {
  const project = await db.project.findFirst({ where: { id, userId } });
  if (!project) throw new TRPCError({ code: 'NOT_FOUND', message: 'Project not found' });
  return project;
}

async function verifyClient(db: Db, userId: string, clientId: string | null | undefined) {
  if (!clientId) return;
  const client = await db.client.findFirst({
    where: { id: clientId, userId },
    select: { id: true },
  });
  if (!client) throw new TRPCError({ code: 'NOT_FOUND', message: 'Client not found' });
}

export const projectsRouter = createTRPCRouter({
  list: protectedProcedure
    .input(z.object({ includeArchived: z.boolean().optional() }).optional())
    .query(({ ctx, input }) =>
      ctx.db.project.findMany({
        where: { userId: ctx.userId, ...(input?.includeArchived ? {} : { archived: false }) },
        orderBy: { name: 'asc' },
        include: { client: REF_SELECT },
      })
    ),

  byId: protectedProcedure.input(z.object({ id: idInput })).query(async ({ ctx, input }) => {
    const project = await ctx.db.project.findFirst({
      where: { id: input.id, userId: ctx.userId },
      include: { client: REF_SELECT },
    });
    if (!project) throw new TRPCError({ code: 'NOT_FOUND', message: 'Project not found' });
    return project;
  }),

  create: protectedProcedure
    .input(z.object({ name, clientId: optionalRef }))
    .mutation(async ({ ctx, input }) => {
      await verifyClient(ctx.db, ctx.userId, input.clientId);
      try {
        return await ctx.db.project.create({
          data: { userId: ctx.userId, name: input.name, clientId: input.clientId ?? null },
          include: { client: REF_SELECT },
        });
      } catch (error) {
        rethrowUnique(error, 'A project with that name already exists');
      }
    }),

  // Changing the client moves every note and task in the project to the new client, so roll-ups
  // by clientId stay right.
  update: protectedProcedure
    .input(z.object({ id: idInput, name: name.optional(), clientId: optionalRef }))
    .mutation(async ({ ctx, input }) => {
      const project = await ownProject(ctx.db, ctx.userId, input.id);
      await verifyClient(ctx.db, ctx.userId, input.clientId);
      const clientChanged =
        input.clientId !== undefined && (input.clientId ?? null) !== project.clientId;
      try {
        return await ctx.db.$transaction(async (tx) => {
          const updated = await tx.project.update({
            where: { id: project.id },
            data: {
              ...(input.name !== undefined && { name: input.name }),
              ...(clientChanged && { clientId: input.clientId ?? null }),
            },
            include: { client: REF_SELECT },
          });
          if (clientChanged) {
            const where = { projectId: project.id, userId: ctx.userId };
            const data = { clientId: input.clientId ?? null };
            await tx.note.updateMany({ where, data });
            await tx.task.updateMany({ where, data });
          }
          return updated;
        });
      } catch (error) {
        rethrowUnique(error, 'A project with that name already exists');
      }
    }),

  // Projects are never deleted, only archived
  archive: protectedProcedure
    .input(z.object({ id: idInput, archived: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await ownProject(ctx.db, ctx.userId, input.id);
      return ctx.db.project.update({
        where: { id: input.id },
        data: { archived: input.archived },
      });
    }),
});
