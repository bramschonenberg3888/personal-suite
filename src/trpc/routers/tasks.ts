import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { Prisma } from '@/generated/prisma/client';
import { createTRPCRouter, protectedProcedure } from '../init';
import { dateString } from '../inputs';
import {
  anchorRule,
  nextDueDate,
  recurrenceSchema,
  type RecurrenceRule,
} from '@/lib/tasks/recurrence';
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  addDays,
  amsterdamToday,
  dateToDay,
  dayToDate,
} from '@/lib/tasks/task-shared';
import {
  LABEL_SELECT,
  REF_SELECT,
  idInput,
  isUniqueViolation,
  optionalRef,
  resolveClientProject,
  verifyLabels,
  type Db,
} from './workspace-shared';

export const UPCOMING_DAYS = 14;

const TASK_INCLUDE = {
  labels: LABEL_SELECT,
  client: REF_SELECT,
  project: REF_SELECT,
  note: { select: { id: true, title: true, archivedAt: true } },
} satisfies Prisma.TaskInclude;

type TaskRow = Prisma.TaskGetPayload<{ include: typeof TASK_INCLUDE }>;

// Writes return only the id and the row is read back here: an include on a write makes Prisma read
// each relation with its own query in parallel on one connection (pg warns), a read is one join.
function loadTask(db: Db, id: string) {
  return db.task.findUniqueOrThrow({ where: { id }, include: TASK_INCLUDE });
}

// The UI works with calendar days, not Dates
function serialize(task: TaskRow) {
  const { note, recurrence, ...rest } = task;
  return {
    ...rest,
    dueDate: task.dueDate ? dateToDay(task.dueDate) : null,
    recurrence: (recurrence as RecurrenceRule | null) ?? null,
    note: note && !note.archivedAt ? { id: note.id, title: note.title } : null,
  };
}
export type TaskDto = ReturnType<typeof serialize>;

async function ownTask(db: Db, userId: string, id: string) {
  const task = await db.task.findFirst({ where: { id, userId } });
  if (!task) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' });
  return task;
}

const title = z.string().trim().min(1).max(500);
const description = z.string().max(20_000).nullish();

const fields = z.object({
  description,
  priority: z.enum(TASK_PRIORITIES).optional(),
  dueDate: dateString.nullish(),
  recurrence: recurrenceSchema.nullish(),
  clientId: optionalRef,
  projectId: optionalRef,
  labelIds: z.array(idInput).max(50).optional(),
});

const NEEDS_DUE_DATE = 'A repeating task needs a due date';

export const tasksRouter = createTRPCRouter({
  list: protectedProcedure
    .input(
      z
        .object({
          view: z.enum(['today', 'upcoming', 'inbox', 'all']).optional(),
          upcomingDays: z.number().int().min(1).max(90).optional(),
          includeDone: z.boolean().optional(),
          clientId: idInput.optional(),
          projectId: idInput.optional(),
          labelId: idInput.optional(),
          noteId: idInput.optional(),
        })
        .optional()
    )
    .query(async ({ ctx, input }) => {
      const today = amsterdamToday();
      const view = input?.view ?? 'all';
      const where: Prisma.TaskWhereInput = {
        userId: ctx.userId,
        ...(input?.clientId && { clientId: input.clientId }),
        ...(input?.projectId && { projectId: input.projectId }),
        ...(input?.labelId && { labels: { some: { id: input.labelId } } }),
        ...(input?.noteId && { noteId: input.noteId }),
      };
      if (view !== 'all' || !input?.includeDone) where.status = { not: 'done' };
      if (view === 'today') where.dueDate = { lte: today };
      if (view === 'upcoming') {
        where.dueDate = { gt: today, lte: addDays(today, input?.upcomingDays ?? UPCOMING_DAYS) };
      }
      // Untriaged: nothing says when or where it belongs
      if (view === 'inbox')
        Object.assign(where, { dueDate: null, clientId: null, projectId: null });

      const tasks = await ctx.db.task.findMany({
        where,
        include: TASK_INCLUDE,
        orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
        take: 500,
      });
      return tasks.map(serialize);
    }),

  byIds: protectedProcedure
    .input(z.object({ ids: z.array(idInput).max(500) }))
    .query(async ({ ctx, input }) => {
      if (input.ids.length === 0) return [];
      const tasks = await ctx.db.task.findMany({
        where: { id: { in: input.ids }, userId: ctx.userId },
        include: TASK_INCLUDE,
      });
      return tasks.map(serialize);
    }),

  // From a note (/task): the task joins that note and, unless given, takes its client, project and labels
  create: protectedProcedure
    .input(fields.extend({ title, status: z.enum(TASK_STATUSES).optional(), noteId: optionalRef }))
    .mutation(async ({ ctx, input }) => {
      if (input.recurrence && !input.dueDate) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: NEEDS_DUE_DATE });
      }
      let inherited = { clientId: null as string | null, projectId: null as string | null };
      let labelIds = input.labelIds;
      if (input.noteId) {
        const note = await ctx.db.note.findFirst({
          where: { id: input.noteId, userId: ctx.userId, archivedAt: null },
          include: { labels: { select: { id: true } } },
        });
        if (!note) throw new TRPCError({ code: 'NOT_FOUND', message: 'Note not found' });
        if (input.clientId === undefined && input.projectId === undefined) {
          inherited = { clientId: note.clientId, projectId: note.projectId };
        }
        labelIds ??= note.labels.map((l) => l.id);
      }
      const refs = await resolveClientProject(ctx.db, ctx.userId, input, inherited);
      const labels = await verifyLabels(ctx.db, ctx.userId, labelIds ?? []);
      const status = input.status ?? 'todo';
      const task = await ctx.db.task.create({
        data: {
          userId: ctx.userId,
          title: input.title,
          description: input.description || null,
          status,
          completedAt: status === 'done' ? new Date() : null,
          priority: input.priority ?? 'none',
          dueDate: input.dueDate ? dayToDate(input.dueDate) : null,
          recurrence: input.recurrence ?? Prisma.DbNull,
          noteId: input.noteId ?? null,
          ...refs,
          labels: { connect: labels.map((id) => ({ id })) },
        },
        select: { id: true },
      });
      return serialize(await loadTask(ctx.db, task.id));
    }),

  // Everything but the status, which goes through setStatus (it drives recurrence)
  update: protectedProcedure
    .input(fields.extend({ id: idInput, title: title.optional() }))
    .mutation(async ({ ctx, input }) => {
      const task = await ownTask(ctx.db, ctx.userId, input.id);
      const dueDate =
        input.dueDate === undefined
          ? task.dueDate
          : input.dueDate
            ? dayToDate(input.dueDate)
            : null;
      const recurrence = input.recurrence === undefined ? task.recurrence : input.recurrence;
      if (recurrence && !dueDate) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: NEEDS_DUE_DATE });
      }
      const refs = await resolveClientProject(ctx.db, ctx.userId, input, task);
      const labels =
        input.labelIds === undefined
          ? undefined
          : await verifyLabels(ctx.db, ctx.userId, input.labelIds);
      const updated = await ctx.db.task.update({
        where: { id: task.id },
        data: {
          ...(input.title !== undefined && { title: input.title }),
          ...(input.description !== undefined && { description: input.description || null }),
          ...(input.priority !== undefined && { priority: input.priority }),
          ...(input.dueDate !== undefined && { dueDate }),
          ...(input.recurrence !== undefined && { recurrence: input.recurrence ?? Prisma.DbNull }),
          ...refs,
          ...(labels && { labels: { set: labels.map((id) => ({ id })) } }),
        },
        select: { id: true },
      });
      return serialize(await loadTask(ctx.db, updated.id));
    }),

  // Done on a repeating task spawns the next one, at most once per task: done → todo → done reuses
  // the successor that already exists (recurrenceSourceId is unique, which also settles races).
  setStatus: protectedProcedure
    .input(z.object({ id: idInput, status: z.enum(TASK_STATUSES) }))
    .mutation(async ({ ctx, input }) => {
      await ownTask(ctx.db, ctx.userId, input.id);
      // One query at a time inside the transaction (it is one connection); full rows load after commit
      const run = () =>
        ctx.db.$transaction(async (tx) => {
          const task = await tx.task.update({
            where: { id: input.id },
            data: {
              status: input.status,
              completedAt: input.status === 'done' ? new Date() : null,
            },
          });
          const rule = recurrenceSchema.safeParse(task.recurrence);
          if (input.status !== 'done' || !rule.success || !task.dueDate) return null;
          const existing = await tx.task.findFirst({
            where: { recurrenceSourceId: task.id },
            select: { id: true },
          });
          if (existing) return null;
          const { labels } = await tx.task.findUniqueOrThrow({
            where: { id: task.id },
            select: { labels: { select: { id: true } } },
          });
          const created = await tx.task.create({
            data: {
              userId: ctx.userId,
              title: task.title,
              description: task.description,
              priority: task.priority,
              dueDate: nextDueDate(rule.data, task.dueDate),
              recurrence: anchorRule(rule.data, task.dueDate),
              recurrenceSourceId: task.id,
              clientId: task.clientId,
              projectId: task.projectId,
              labels: { connect: labels.map((l) => ({ id: l.id })) },
            },
            select: { id: true },
          });
          return created.id;
        });
      let spawnedId: string | null;
      try {
        spawnedId = await run();
      } catch (error) {
        // Another request spawned the successor first; the retry sees it and skips spawning
        if (!isUniqueViolation(error)) throw error;
        spawnedId = await run();
      }
      const task = await loadTask(ctx.db, input.id);
      const spawned = spawnedId ? await loadTask(ctx.db, spawnedId) : null;
      return { task: serialize(task), spawned: spawned ? serialize(spawned) : null };
    }),

  delete: protectedProcedure.input(z.object({ id: idInput })).mutation(async ({ ctx, input }) => {
    await ownTask(ctx.db, ctx.userId, input.id);
    await ctx.db.$transaction(async (tx) => {
      await tx.noteLink.deleteMany({ where: { targetType: 'task', targetId: input.id } });
      await tx.task.delete({ where: { id: input.id } });
    });
    return { id: input.id };
  }),
});
