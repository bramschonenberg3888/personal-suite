import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { deriveEntryFields } from '@/lib/finance/hours';
import { MAX_ENTRY_MINUTES, minutesBetween } from '@/lib/finance/duration';
import { moneyToNumbers, toCents } from '@/lib/finance/money';

const MAX_AHEAD_MS = 366 * 86_400_000;
const MAX_KILOMETERS = 2000;
const MAX_MONEY = 100_000;

const name = z.string().trim().min(1).max(100);
const money = z.number().min(0).max(MAX_MONEY);
const simplicateId = z.string().trim().min(1).max(100);
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');
const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'Not a valid date');

const entryInput = z.object({
  clientId: z.string().min(1),
  serviceId: z.string().min(1),
  date: dateString,
  minutes: z.number().int().min(1).max(MAX_ENTRY_MINUTES).optional(),
  startTime: timeOfDay.optional(),
  endTime: timeOfDay.optional(),
  breakMinutes: z.number().int().min(0).max(MAX_ENTRY_MINUTES).optional(),
  kilometers: z.number().min(0).max(MAX_KILOMETERS).optional(),
  description: z.string().trim().max(500).optional(),
  billable: z.boolean().optional(),
  // Overrides the service/client rate; for a kilometres-only entry it is the per-km rate
  rate: money.optional(),
});
type EntryInput = z.infer<typeof entryInput>;

const CLIENT_MONEY_FIELDS = ['defaultRate'] as const;
const SERVICE_MONEY_FIELDS = ['rate'] as const;
const ENTRY_MONEY_FIELDS = ['rate', 'revenue', 'taxReservation', 'netIncome'] as const;

function rethrowUnique(error: unknown, message: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new TRPCError({ code: 'CONFLICT', message });
  }
  throw error;
}

// Entries on an invoice are part of what was billed, so they cannot change or disappear under it
function lockedError(invoice: { number: string | null; status: string } | null): TRPCError {
  const message =
    invoice?.status === 'draft' || !invoice?.number
      ? 'This entry is on a draft invoice; remove it from the invoice first'
      : `This entry is on invoice ${invoice.number}; void the invoice first`;
  return new TRPCError({ code: 'CONFLICT', message });
}

const INVOICE_REF = { select: { number: true, status: true } } as const;

async function ownClient(db: PrismaClient, userId: string, id: string) {
  const client = await db.client.findFirst({ where: { id, userId } });
  if (!client) throw new TRPCError({ code: 'NOT_FOUND', message: 'Client not found' });
  return client;
}

async function ownService(db: PrismaClient, userId: string, id: string) {
  const service = await db.service.findFirst({ where: { id, userId } });
  if (!service) throw new TRPCError({ code: 'NOT_FOUND', message: 'Service not found' });
  return service;
}

async function buildEntryData(db: PrismaClient, userId: string, input: EntryInput) {
  const service = await db.service.findFirst({
    where: { id: input.serviceId, clientId: input.clientId, userId },
    include: { client: true },
  });
  if (!service) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'That service does not belong to this client',
    });
  }

  const date = new Date(`${input.date}T00:00:00Z`);
  if (date.getTime() > Date.now() + MAX_AHEAD_MS) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Date is too far in the future' });
  }

  const kilometers = input.kilometers && input.kilometers > 0 ? input.kilometers : null;
  const minutes =
    input.minutes ??
    (input.startTime && input.endTime
      ? minutesBetween(input.startTime, input.endTime, input.breakMinutes ?? 0)
      : null);
  if (!minutes && !kilometers) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Enter a duration (or start and end time) or kilometres',
    });
  }

  const toDate = (time: string) => new Date(`${input.date}T${time}:00Z`);
  const start = input.startTime ? toDate(input.startTime) : date;
  let end: Date | null = null;
  if (input.startTime && input.endTime) {
    end = toDate(input.endTime);
    if (end.getTime() <= start.getTime()) end = new Date(end.getTime() + 86_400_000);
  }

  const billable = input.billable ?? service.billableDefault;
  const kmOnly = !minutes;
  const resolvedRate = kmOnly
    ? (input.rate ?? null)
    : (input.rate ?? service.rate ?? service.client.defaultRate ?? null);
  // Like the Notion rows: a non-billable entry carries no rate
  const rate = billable ? resolvedRate : null;

  const derived = deriveEntryFields({ start, minutes, kilometers, billable, rate });

  return {
    clientId: service.clientId,
    serviceId: service.id,
    client: service.client.name,
    clientType: service.client.clientType,
    type: kmOnly ? 'Kilometers' : 'Uren',
    description: input.description || null,
    kilometers,
    minutes: minutes ?? null,
    hours: derived.hours,
    billable,
    startTime: start,
    endTime: end,
    breakMinutes: input.breakMinutes && input.breakMinutes > 0 ? input.breakMinutes : null,
    rate: toCents(rate),
    revenue: derived.revenue,
    taxReservation: derived.taxReservation,
    netIncome: derived.netIncome,
    year: derived.year,
    quarter: derived.quarter,
    month: derived.month,
    monthNumber: derived.monthNumber,
    week: derived.week,
  };
}

export const hoursRouter = createTRPCRouter({
  clients: createTRPCRouter({
    list: protectedProcedure
      .input(z.object({ includeArchived: z.boolean().optional() }).optional())
      .query(async ({ ctx, input }) => {
        const all = input?.includeArchived ?? false;
        const clients = await ctx.db.client.findMany({
          where: { userId: ctx.userId, ...(all ? {} : { active: true }) },
          orderBy: { name: 'asc' },
          include: {
            services: { where: all ? {} : { active: true }, orderBy: { name: 'asc' } },
          },
        });
        return clients.map((client) => ({
          ...moneyToNumbers(client, CLIENT_MONEY_FIELDS),
          services: client.services.map((s) => moneyToNumbers(s, SERVICE_MONEY_FIELDS)),
        }));
      }),

    // A new client always gets a default service so hours can be entered straight away
    create: protectedProcedure
      .input(
        z.object({
          name,
          clientType: z.string().trim().max(50).nullish(),
          defaultRate: money.nullish(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        try {
          const client = await ctx.db.client.create({
            data: {
              userId: ctx.userId,
              name: input.name,
              clientType: input.clientType || null,
              defaultRate: toCents(input.defaultRate ?? null),
              services: { create: { userId: ctx.userId, name: 'Algemeen' } },
            },
            include: { services: true },
          });
          return {
            ...moneyToNumbers(client, CLIENT_MONEY_FIELDS),
            services: client.services.map((s) => moneyToNumbers(s, SERVICE_MONEY_FIELDS)),
          };
        } catch (error) {
          rethrowUnique(error, 'A client with that name already exists');
        }
      }),

    update: protectedProcedure
      .input(
        z.object({
          id: z.string().min(1),
          name: name.optional(),
          clientType: z.string().trim().max(50).nullish(),
          defaultRate: money.nullish(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await ownClient(ctx.db, ctx.userId, input.id);
        try {
          return await ctx.db.$transaction(async (tx) => {
            const updated = await tx.client.update({
              where: { id: input.id },
              data: {
                ...(input.name !== undefined && { name: input.name }),
                ...(input.clientType !== undefined && { clientType: input.clientType || null }),
                ...(input.defaultRate !== undefined && {
                  defaultRate: toCents(input.defaultRate),
                }),
              },
            });
            // The legacy text columns feed the existing dashboards, so keep them in step
            await tx.revenueEntry.updateMany({
              where: { clientId: input.id, userId: ctx.userId },
              data: { client: updated.name, clientType: updated.clientType },
            });
            return moneyToNumbers(updated, CLIENT_MONEY_FIELDS);
          });
        } catch (error) {
          rethrowUnique(error, 'A client with that name already exists');
        }
      }),

    archive: protectedProcedure
      .input(z.object({ id: z.string().min(1), active: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        await ownClient(ctx.db, ctx.userId, input.id);
        await ctx.db.client.update({ where: { id: input.id }, data: { active: input.active } });
        return { id: input.id, active: input.active };
      }),
  }),

  services: createTRPCRouter({
    // Services that still have entries to push but no Simplicate project, so a push would fail
    unmapped: protectedProcedure.query(async ({ ctx }) => {
      const services = await ctx.db.service.findMany({
        where: { userId: ctx.userId, simplicateProjectId: null },
        select: {
          id: true,
          name: true,
          client: { select: { name: true } },
          _count: { select: { entries: { where: { simplicateHoursId: null } } } },
        },
        orderBy: { name: 'asc' },
      });
      return services
        .filter((s) => s._count.entries > 0)
        .map((s) => ({
          id: s.id,
          name: s.name,
          clientName: s.client.name,
          pendingEntries: s._count.entries,
        }));
    }),

    create: protectedProcedure
      .input(
        z.object({
          clientId: z.string().min(1),
          name,
          rate: money.nullish(),
          simplicateProjectId: simplicateId.nullish(),
          simplicateServiceId: simplicateId.nullish(),
          simplicateHourTypeId: simplicateId.nullish(),
          billableDefault: z.boolean().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await ownClient(ctx.db, ctx.userId, input.clientId);
        try {
          const service = await ctx.db.service.create({
            data: {
              userId: ctx.userId,
              clientId: input.clientId,
              name: input.name,
              rate: toCents(input.rate ?? null),
              simplicateProjectId: input.simplicateProjectId ?? null,
              simplicateServiceId: input.simplicateServiceId ?? null,
              simplicateHourTypeId: input.simplicateHourTypeId ?? null,
              billableDefault: input.billableDefault ?? true,
            },
          });
          return moneyToNumbers(service, SERVICE_MONEY_FIELDS);
        } catch (error) {
          rethrowUnique(error, 'This client already has a service with that name');
        }
      }),

    update: protectedProcedure
      .input(
        z.object({
          id: z.string().min(1),
          name: name.optional(),
          rate: money.nullish(),
          simplicateProjectId: simplicateId.nullish(),
          simplicateServiceId: simplicateId.nullish(),
          simplicateHourTypeId: simplicateId.nullish(),
          billableDefault: z.boolean().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await ownService(ctx.db, ctx.userId, input.id);
        try {
          const service = await ctx.db.service.update({
            where: { id: input.id },
            data: {
              ...(input.name !== undefined && { name: input.name }),
              ...(input.rate !== undefined && { rate: toCents(input.rate) }),
              ...(input.simplicateProjectId !== undefined && {
                simplicateProjectId: input.simplicateProjectId,
              }),
              ...(input.simplicateServiceId !== undefined && {
                simplicateServiceId: input.simplicateServiceId,
              }),
              ...(input.simplicateHourTypeId !== undefined && {
                simplicateHourTypeId: input.simplicateHourTypeId,
              }),
              ...(input.billableDefault !== undefined && {
                billableDefault: input.billableDefault,
              }),
            },
          });
          return moneyToNumbers(service, SERVICE_MONEY_FIELDS);
        } catch (error) {
          rethrowUnique(error, 'This client already has a service with that name');
        }
      }),

    archive: protectedProcedure
      .input(z.object({ id: z.string().min(1), active: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        await ownService(ctx.db, ctx.userId, input.id);
        await ctx.db.service.update({ where: { id: input.id }, data: { active: input.active } });
        return { id: input.id, active: input.active };
      }),
  }),

  entries: createTRPCRouter({
    create: protectedProcedure.input(entryInput).mutation(async ({ ctx, input }) => {
      const data = await buildEntryData(ctx.db, ctx.userId, input);
      const entry = await ctx.db.revenueEntry.create({ data: { ...data, userId: ctx.userId } });
      return moneyToNumbers(entry, ENTRY_MONEY_FIELDS);
    }),

    update: protectedProcedure
      .input(entryInput.extend({ id: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...rest } = input;
        const existing = await ctx.db.revenueEntry.findFirst({
          where: { id, userId: ctx.userId },
          select: { id: true, invoiceId: true, invoice: INVOICE_REF },
        });
        if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Entry not found' });
        if (existing.invoiceId) throw lockedError(existing.invoice);
        const data = await buildEntryData(ctx.db, ctx.userId, rest);
        try {
          const entry = await ctx.db.revenueEntry.update({ where: { id, invoiceId: null }, data });
          return moneyToNumbers(entry, ENTRY_MONEY_FIELDS);
        } catch (error) {
          // Put on an invoice between the check above and the write
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
            throw lockedError(null);
          }
          throw error;
        }
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        const { count } = await ctx.db.revenueEntry.deleteMany({
          where: { id: input.id, userId: ctx.userId, invoiceId: null },
        });
        if (count === 0) {
          const existing = await ctx.db.revenueEntry.findFirst({
            where: { id: input.id, userId: ctx.userId },
            select: { invoice: INVOICE_REF },
          });
          if (existing) throw lockedError(existing.invoice);
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Entry not found' });
        }
        return { id: input.id };
      }),

    // `from` is the first day to show, chosen by the browser so "today" follows the user's clock
    recent: protectedProcedure
      .input(z.object({ from: dateString }))
      .query(async ({ ctx, input }) => {
        const [entries, lastUsed] = await Promise.all([
          ctx.db.revenueEntry.findMany({
            where: { userId: ctx.userId, startTime: { gte: new Date(`${input.from}T00:00:00Z`) } },
            orderBy: [{ startTime: 'desc' }, { syncedAt: 'desc' }],
            include: {
              service: {
                select: {
                  name: true,
                  simplicateProjectId: true,
                  simplicateServiceId: true,
                },
              },
              invoice: INVOICE_REF,
            },
          }),
          ctx.db.revenueEntry.findMany({
            where: { userId: ctx.userId, clientId: { not: null }, serviceId: { not: null } },
            orderBy: { startTime: 'desc' },
            distinct: ['clientId'],
            select: { clientId: true, serviceId: true },
          }),
        ]);

        return {
          entries: entries.map((e) => moneyToNumbers(e, ENTRY_MONEY_FIELDS)),
          lastServiceByClient: Object.fromEntries(
            lastUsed.map((row) => [row.clientId as string, row.serviceId as string])
          ),
        };
      }),
  }),
});
