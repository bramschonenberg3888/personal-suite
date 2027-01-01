import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { LINK_TARGET_TYPES, type LinkTargetType } from '@/lib/notes/extract-refs';
import { idInput } from './workspace-shared';

export interface MentionOption {
  targetType: LinkTargetType;
  targetId: string;
  label: string;
  hint: string | null;
}

const PER_TYPE = 5;

export const workspaceRouter = createTRPCRouter({
  // Clients for the pickers (no money fields, unlike hours.clients.list)
  clients: protectedProcedure.query(({ ctx }) =>
    ctx.db.client.findMany({
      where: { userId: ctx.userId },
      select: { id: true, name: true, active: true },
      orderBy: { name: 'asc' },
    })
  ),

  client: protectedProcedure.input(z.object({ id: idInput })).query(async ({ ctx, input }) => {
    const client = await ctx.db.client.findFirst({
      where: { id: input.id, userId: ctx.userId },
      select: { id: true, name: true, active: true },
    });
    if (!client) throw new TRPCError({ code: 'NOT_FOUND', message: 'Client not found' });
    return client;
  }),

  // One search over everything a note can mention, for the @ menu
  mentionSearch: protectedProcedure
    .input(z.object({ query: z.string().trim().max(100) }))
    .query(async ({ ctx, input }): Promise<MentionOption[]> => {
      const userId = ctx.userId;
      const name = input.query
        ? { contains: input.query, mode: 'insensitive' as const }
        : undefined;
      const [notes, tasks, projects, clients, labels, groups] = await Promise.all([
        ctx.db.note.findMany({
          where: { userId, archivedAt: null, ...(name && { title: name }) },
          select: { id: true, title: true },
          orderBy: { updatedAt: 'desc' },
          take: PER_TYPE,
        }),
        ctx.db.task.findMany({
          where: { userId, status: { not: 'done' }, ...(name && { title: name }) },
          select: { id: true, title: true },
          orderBy: { updatedAt: 'desc' },
          take: PER_TYPE,
        }),
        ctx.db.project.findMany({
          where: { userId, archived: false, ...(name && { name }) },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
          take: PER_TYPE,
        }),
        ctx.db.client.findMany({
          where: { userId, active: true, ...(name && { name }) },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
          take: PER_TYPE,
        }),
        ctx.db.label.findMany({
          where: { userId, ...(name && { name }) },
          select: { id: true, name: true, kind: true },
          orderBy: { name: 'asc' },
          take: PER_TYPE,
        }),
        ctx.db.labelGroup.findMany({ where: { userId }, select: { key: true, name: true } }),
      ]);
      const groupName = new Map(groups.map((g) => [g.key, g.name]));
      return [
        ...notes.map((n) => ({
          targetType: 'note' as const,
          targetId: n.id,
          label: n.title || 'Untitled',
          hint: 'Note',
        })),
        ...tasks.map((t) => ({
          targetType: 'task' as const,
          targetId: t.id,
          label: t.title,
          hint: 'Task',
        })),
        ...projects.map((p) => ({
          targetType: 'project' as const,
          targetId: p.id,
          label: p.name,
          hint: 'Project',
        })),
        ...clients.map((c) => ({
          targetType: 'client' as const,
          targetId: c.id,
          label: c.name,
          hint: 'Client',
        })),
        ...labels.map((l) => ({
          targetType: 'label' as const,
          targetId: l.id,
          label: l.name,
          hint: groupName.get(l.kind) ?? l.kind,
        })),
      ];
    }),

  // Current names of mentioned items; anything missing from the result is gone (shown as deleted)
  resolveRefs: protectedProcedure
    .input(
      z.object({
        refs: z
          .array(z.object({ targetType: z.enum(LINK_TARGET_TYPES), targetId: idInput }))
          .max(500),
      })
    )
    .query(async ({ ctx, input }) => {
      const ids = (type: LinkTargetType) =>
        input.refs.filter((r) => r.targetType === type).map((r) => r.targetId);
      const userId = ctx.userId;
      const [notes, tasks, projects, clients, labels] = await Promise.all([
        ctx.db.note.findMany({
          where: { id: { in: ids('note') }, userId, archivedAt: null },
          select: { id: true, title: true },
        }),
        ctx.db.task.findMany({
          where: { id: { in: ids('task') }, userId },
          select: { id: true, title: true },
        }),
        ctx.db.project.findMany({
          where: { id: { in: ids('project') }, userId },
          select: { id: true, name: true },
        }),
        ctx.db.client.findMany({
          where: { id: { in: ids('client') }, userId },
          select: { id: true, name: true },
        }),
        ctx.db.label.findMany({
          where: { id: { in: ids('label') }, userId },
          select: { id: true, name: true },
        }),
      ]);
      const result: Record<string, string> = {};
      for (const n of notes) result[`note:${n.id}`] = n.title || 'Untitled';
      for (const t of tasks) result[`task:${t.id}`] = t.title;
      for (const p of projects) result[`project:${p.id}`] = p.name;
      for (const c of clients) result[`client:${c.id}`] = c.name;
      for (const l of labels) result[`label:${l.id}`] = l.name;
      return result;
    }),
});
