import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { Prisma, type Invoice, type PrismaClient } from '@/generated/prisma/client';
import {
  DEFAULT_VAT_RATE,
  INVOICE_STATUSES,
  invoiceTotals,
  isOverdue,
  nextInvoiceNumber,
  amsterdamYear,
} from '@/lib/finance/invoice';
import { moneyToNumbers, toDecimal } from '@/lib/finance/money';

const MAX_ENTRIES = 500;
const ISSUE_ATTEMPTS = 3;

const INVOICE_MONEY_FIELDS = [
  'vatRate',
  'amountExclVat',
  'vatAmount',
  'amountInclVat',
  'taxReservation',
] as const;
const ENTRY_MONEY_FIELDS = ['rate', 'revenue', 'taxReservation', 'netIncome'] as const;

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'Not a valid date');
const vatRate = z.number().min(0).max(1);
const notes = z.string().trim().max(2000);
const entryIds = z.array(z.string().min(1)).min(1).max(MAX_ENTRIES);

const toDate = (value: string) => new Date(`${value}T00:00:00Z`);
const toRate = (value: number) => new Prisma.Decimal(String(value)).toDecimalPlaces(4);

type Tx = Prisma.TransactionClient;

function serialize(invoice: Invoice) {
  return { ...moneyToNumbers(invoice, INVOICE_MONEY_FIELDS), overdue: isOverdue(invoice) };
}

async function ownInvoice(db: PrismaClient | Tx, userId: string, id: string) {
  const invoice = await db.invoice.findFirst({ where: { id, userId } });
  if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: 'Invoice not found' });
  return invoice;
}

function requireStatus(invoice: { status: string }, allowed: string[], action: string) {
  if (!allowed.includes(invoice.status)) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: `A ${invoice.status} invoice cannot be ${action}`,
    });
  }
}

// Puts the entries on the invoice, or rejects the whole call (never a partial invoice).
async function claimEntries(
  tx: Tx,
  userId: string,
  invoiceId: string,
  clientId: string,
  ids: string[]
) {
  const unique = [...new Set(ids)];
  const entries = await tx.revenueEntry.findMany({
    where: { id: { in: unique }, userId },
    select: { id: true, clientId: true, billable: true, revenue: true, invoiceId: true },
  });
  if (entries.length !== unique.length) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Some entries were not found' });
  }
  for (const entry of entries) {
    if (entry.clientId !== clientId) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'An entry belongs to a different client than the invoice',
      });
    }
    if (!entry.billable) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'A non-billable entry cannot be invoiced',
      });
    }
    if (!entry.revenue || !toDecimal(entry.revenue).gt(0)) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'An entry without revenue cannot be invoiced',
      });
    }
    if (entry.invoiceId && entry.invoiceId !== invoiceId) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'An entry is already on another invoice',
      });
    }
  }
  const { count } = await tx.revenueEntry.updateMany({
    where: { id: { in: unique }, userId, OR: [{ invoiceId: null }, { invoiceId }] },
    data: { invoiceId },
  });
  if (count !== unique.length) {
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'An entry was put on another invoice in the meantime',
    });
  }
}

async function nextNumberFor(db: PrismaClient | Tx, userId: string, issueDate: Date) {
  const taken = await db.invoice.findMany({
    where: { userId, number: { startsWith: `${amsterdamYear(issueDate)}-` } },
    select: { number: true },
  });
  return nextInvoiceNumber(
    taken.map((i) => i.number),
    issueDate
  );
}

async function refreshTotals(tx: Tx, invoiceId: string, rate: Prisma.Decimal) {
  const entries = await tx.revenueEntry.findMany({
    where: { invoiceId },
    select: { revenue: true, taxReservation: true },
  });
  return { entries, totals: invoiceTotals(entries, rate) };
}

export const invoicesRouter = createTRPCRouter({
  list: protectedProcedure
    .input(
      z
        .object({
          statuses: z.array(z.enum(INVOICE_STATUSES)).optional(),
          clientTypes: z.array(z.string()).optional(),
          clientId: z.string().optional(),
        })
        .optional()
    )
    .query(async ({ ctx, input }) => {
      const invoices = await ctx.db.invoice.findMany({
        where: {
          userId: ctx.userId,
          ...(input?.statuses?.length && { status: { in: input.statuses } }),
          ...(input?.clientId && { clientId: input.clientId }),
          ...(input?.clientTypes?.length && { client: { clientType: { in: input.clientTypes } } }),
        },
        include: {
          client: { select: { name: true, clientType: true } },
          _count: { select: { entries: true } },
        },
        orderBy: [{ issueDate: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }],
      });
      return invoices.map(({ client, _count, ...invoice }) => ({
        ...serialize(invoice),
        clientName: client.name,
        clientType: client.clientType,
        entryCount: _count.entries,
      }));
    }),

  // Client types that occur on invoices, for the dashboard filter
  filterOptions: protectedProcedure.query(async ({ ctx }) => {
    const invoices = await ctx.db.invoice.findMany({
      where: { userId: ctx.userId },
      select: { client: { select: { clientType: true } } },
    });
    const clientTypes = [
      ...new Set(invoices.map((i) => i.client.clientType).filter(Boolean)),
    ].sort() as string[];
    return { clientTypes };
  }),

  get: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const invoice = await ctx.db.invoice.findFirst({
        where: { id: input.id, userId: ctx.userId },
        include: {
          client: { select: { id: true, name: true, clientType: true } },
          entries: {
            orderBy: [{ startTime: 'asc' }, { syncedAt: 'asc' }],
            include: { service: { select: { name: true } } },
          },
        },
      });
      if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: 'Invoice not found' });
      const { entries, client, ...rest } = invoice;
      return {
        ...serialize(rest),
        client,
        entries: entries.map((e) => moneyToNumbers(e, ENTRY_MONEY_FIELDS)),
      };
    }),

  // Entries that can still go on an invoice for this client
  uninvoiced: protectedProcedure
    .input(z.object({ clientId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const entries = await ctx.db.revenueEntry.findMany({
        where: {
          userId: ctx.userId,
          clientId: input.clientId,
          invoiceId: null,
          billable: true,
          revenue: { gt: 0 },
        },
        orderBy: [{ startTime: 'asc' }, { syncedAt: 'asc' }],
        include: { service: { select: { name: true } } },
      });
      return entries.map((e) => moneyToNumbers(e, ENTRY_MONEY_FIELDS));
    }),

  // What the next sent invoice would be numbered; the real number is assigned when it is sent
  nextNumber: protectedProcedure
    .input(z.object({ issueDate: dateString }))
    .query(async ({ ctx, input }) => ({
      number: await nextNumberFor(ctx.db, ctx.userId, toDate(input.issueDate)),
    })),

  createDraft: protectedProcedure
    .input(
      z.object({
        clientId: z.string().min(1),
        entryIds,
        vatRate: vatRate.optional(),
        notes: notes.nullish(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const client = await ctx.db.client.findFirst({
        where: { id: input.clientId, userId: ctx.userId },
        select: { id: true },
      });
      if (!client) throw new TRPCError({ code: 'NOT_FOUND', message: 'Client not found' });
      const rate =
        input.vatRate === undefined ? new Prisma.Decimal(DEFAULT_VAT_RATE) : toRate(input.vatRate);

      return ctx.db.$transaction(async (tx) => {
        const invoice = await tx.invoice.create({
          data: {
            userId: ctx.userId,
            clientId: input.clientId,
            vatRate: rate,
            notes: input.notes || null,
          },
        });
        await claimEntries(tx, ctx.userId, invoice.id, input.clientId, input.entryIds);
        const { totals } = await refreshTotals(tx, invoice.id, rate);
        const saved = await tx.invoice.update({ where: { id: invoice.id }, data: totals });
        return serialize(saved);
      });
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.string().min(1),
        vatRate: vatRate.optional(),
        issueDate: dateString.nullish(),
        dueDate: dateString.nullish(),
        notes: notes.nullish(),
        addEntryIds: z.array(z.string().min(1)).max(MAX_ENTRIES).optional(),
        removeEntryIds: z.array(z.string().min(1)).max(MAX_ENTRIES).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.db.$transaction(async (tx) => {
        const invoice = await ownInvoice(tx, ctx.userId, input.id);
        requireStatus(invoice, ['draft'], 'edited');

        if (input.removeEntryIds?.length) {
          await tx.revenueEntry.updateMany({
            where: { id: { in: input.removeEntryIds }, userId: ctx.userId, invoiceId: invoice.id },
            data: { invoiceId: null },
          });
        }
        if (input.addEntryIds?.length) {
          await claimEntries(tx, ctx.userId, invoice.id, invoice.clientId, input.addEntryIds);
        }

        const rate = input.vatRate === undefined ? invoice.vatRate : toRate(input.vatRate);
        const { entries, totals } = await refreshTotals(tx, invoice.id, rate);
        if (entries.length === 0) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'An invoice needs at least one entry; delete the draft instead',
          });
        }

        const saved = await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            ...totals,
            vatRate: rate,
            ...(input.issueDate !== undefined && {
              issueDate: input.issueDate ? toDate(input.issueDate) : null,
            }),
            ...(input.dueDate !== undefined && {
              dueDate: input.dueDate ? toDate(input.dueDate) : null,
            }),
            ...(input.notes !== undefined && { notes: input.notes || null }),
          },
        });
        return serialize(saved);
      });
    }),

  deleteDraft: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      // The entries are released by the foreign key (ON DELETE SET NULL)
      const { count } = await ctx.db.invoice.deleteMany({
        where: { id: input.id, userId: ctx.userId, status: 'draft' },
      });
      if (count === 0) {
        await ownInvoice(ctx.db, ctx.userId, input.id);
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Only a draft can be deleted' });
      }
      return { id: input.id };
    }),

  // Sending assigns the next number (consecutive per year) and freezes the totals
  issue: protectedProcedure
    .input(z.object({ id: z.string().min(1), issueDate: dateString, dueDate: dateString }))
    .mutation(async ({ ctx, input }) => {
      const issueDate = toDate(input.issueDate);
      const dueDate = toDate(input.dueDate);
      if (dueDate < issueDate) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'The due date cannot be before the invoice date',
        });
      }

      for (let attempt = 1; ; attempt++) {
        try {
          return await ctx.db.$transaction(async (tx) => {
            const invoice = await ownInvoice(tx, ctx.userId, input.id);
            requireStatus(invoice, ['draft'], 'sent');

            const { entries, totals } = await refreshTotals(tx, invoice.id, invoice.vatRate);
            if (entries.length === 0) {
              throw new TRPCError({ code: 'BAD_REQUEST', message: 'The invoice has no entries' });
            }

            const number = await nextNumberFor(tx, ctx.userId, issueDate);

            const { count } = await tx.invoice.updateMany({
              where: { id: invoice.id, userId: ctx.userId, status: 'draft' },
              data: { ...totals, number, issueDate, dueDate, status: 'sent' },
            });
            if (count !== 1) {
              throw new TRPCError({
                code: 'CONFLICT',
                message: 'The invoice was changed in the meantime',
              });
            }
            return serialize(await ownInvoice(tx, ctx.userId, invoice.id));
          });
        } catch (error) {
          const numberTaken =
            error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
          if (!numberTaken) throw error;
          if (attempt >= ISSUE_ATTEMPTS) {
            throw new TRPCError({
              code: 'CONFLICT',
              message: 'Could not reserve an invoice number, please try again',
            });
          }
        }
      }
    }),

  markPaid: protectedProcedure
    .input(z.object({ id: z.string().min(1), paidAt: dateString }))
    .mutation(async ({ ctx, input }) => {
      const invoice = await ownInvoice(ctx.db, ctx.userId, input.id);
      requireStatus(invoice, ['sent'], 'marked as paid');
      const { count } = await ctx.db.invoice.updateMany({
        where: { id: invoice.id, userId: ctx.userId, status: 'sent' },
        data: { status: 'paid', paidAt: toDate(input.paidAt) },
      });
      if (count !== 1) {
        throw new TRPCError({
          code: 'CONFLICT',
          message: 'The invoice was changed in the meantime',
        });
      }
      return serialize(await ownInvoice(ctx.db, ctx.userId, invoice.id));
    }),

  // Undoes a sent or paid invoice: its entries are free again, its number stays used
  void: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.$transaction(async (tx) => {
        const invoice = await ownInvoice(tx, ctx.userId, input.id);
        requireStatus(invoice, ['sent', 'paid'], 'voided');
        await tx.revenueEntry.updateMany({
          where: { invoiceId: invoice.id, userId: ctx.userId },
          data: { invoiceId: null },
        });
        const saved = await tx.invoice.update({
          where: { id: invoice.id },
          data: { status: 'void' },
        });
        return serialize(saved);
      });
    }),
});
