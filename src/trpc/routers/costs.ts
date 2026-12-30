import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { dateString } from '../inputs';
import { Prisma } from '@/generated/prisma/client';
import { buildCostWhere } from '@/lib/finance/where';
import { section4aVat } from '@/lib/finance/vat';
import { moneyToNumbers, sumDecimal, toCents, toDecimal, toNumber } from '@/lib/finance/money';
import {
  COST_CATEGORIES,
  VAT_SECTIONS,
  cleanSupplierName,
  isSameSupplierName,
  matchSupplier,
} from '@/lib/finance/costs-shared';
import { amsterdamQuarter, amsterdamYear } from '@/lib/finance/invoice-shared';

const COST_MONEY_FIELDS = ['vat', 'amountExclVat'] as const;
const MAX_AHEAD_MS = 366 * 86_400_000;
const MAX_MONEY = 100_000;

const id = z.string().min(1);
const supplierName = z.string().transform(cleanSupplierName).pipe(z.string().min(1).max(100));
const money = z.number().min(-MAX_MONEY).max(MAX_MONEY); // negative for credit notes
const vatSection = z.enum(VAT_SECTIONS).nullable();
const category = z.enum(COST_CATEGORIES).nullable();

const costFields = z.object({
  supplier: supplierName,
  date: dateString,
  amountExclVat: money,
  vat: money,
  vatSection,
  category,
  description: z.string().trim().max(500).optional(),
  vatRemarks: z.string().trim().max(1000).optional(),
});
type CostInput = z.infer<typeof costFields>;

const noVatOnNone = (input: { vatSection: string | null; vat: number }) =>
  input.vatSection !== 'none' || input.vat === 0;
const NO_VAT_ERROR = { message: 'A cost without VAT must have a VAT amount of 0', path: ['vat'] };

const costFilter = z.object({
  startDate: z.date().optional(),
  endDate: z.date().optional(),
  vatSections: z.array(z.string()).optional(),
  years: z.array(z.number()).optional(),
  needsAttention: z.boolean().optional(),
});

type Tx = Prisma.TransactionClient;

async function ownSupplier(tx: Tx, userId: string, supplierId: string) {
  const supplier = await tx.supplier.findFirst({ where: { id: supplierId, userId } });
  if (!supplier) throw new TRPCError({ code: 'NOT_FOUND', message: 'Supplier not found' });
  return supplier;
}

// The supplier with this name or alias, otherwise a new one that takes this cost's choices as defaults
async function findOrCreateSupplier(tx: Tx, userId: string, input: CostInput) {
  const suppliers = await tx.supplier.findMany({ where: { userId } });
  const existing = matchSupplier(input.supplier, suppliers);
  if (existing) return existing;
  return tx.supplier.create({
    data: {
      userId,
      name: input.supplier,
      defaultVatSection: input.vatSection,
      defaultCategory: input.category,
    },
  });
}

function mergeAliases(name: string, aliases: string[]): string[] {
  return [...new Set(aliases)].filter((alias) => !isSameSupplierName(alias, name));
}

function parseCostDate(value: string): Date {
  const date = new Date(`${value}T00:00:00Z`);
  if (date.getTime() > Date.now() + MAX_AHEAD_MS) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Date is too far in the future' });
  }
  return date;
}

function costData(input: CostInput, supplier: { id: string; name: string }, invoiceDate: Date) {
  return {
    supplierId: supplier.id,
    name: supplier.name,
    category: input.category,
    invoiceDate,
    year: amsterdamYear(invoiceDate),
    quarter: `Q${amsterdamQuarter(invoiceDate)}`,
    amountExclVat: toCents(input.amountExclVat),
    vat: toCents(input.vat),
    vatSection: input.vatSection,
    description: input.description || null,
    vatRemarks: input.vatRemarks || null,
  };
}

export const costsRouter = createTRPCRouter({
  suppliers: createTRPCRouter({
    list: protectedProcedure.query(async ({ ctx }) => {
      const suppliers = await ctx.db.supplier.findMany({
        where: { userId: ctx.userId },
        include: { _count: { select: { costs: true } } },
      });
      return suppliers
        .map(({ _count, ...supplier }) => ({ ...supplier, costCount: _count.costs }))
        .sort((a, b) => a.name.localeCompare(b.name));
    }),

    update: protectedProcedure
      .input(
        z.object({
          id,
          name: supplierName.optional(),
          defaultVatSection: vatSection.optional(),
          defaultCategory: category.optional(),
          active: z.boolean().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const { id: supplierId, name: newName, ...rest } = input;
        return ctx.db.$transaction(async (tx) => {
          const supplier = await ownSupplier(tx, ctx.userId, supplierId);
          const name = newName ?? supplier.name;

          if (name !== supplier.name) {
            const others = await tx.supplier.findMany({
              where: { userId: ctx.userId, id: { not: supplier.id } },
            });
            const taken = matchSupplier(name, others);
            if (taken) {
              throw new TRPCError({
                code: 'CONFLICT',
                message: `${taken.name} already uses that name; merge the two suppliers instead`,
              });
            }
            await tx.costEntry.updateMany({
              where: { userId: ctx.userId, supplierId: supplier.id },
              data: { name },
            });
          }

          return tx.supplier.update({
            where: { id: supplier.id },
            data: {
              ...rest,
              name,
              // The old name stays as an alias, so an invoice that still carries it finds this supplier
              aliases: mergeAliases(name, [...supplier.aliases, supplier.name]),
            },
          });
        });
      }),

    // Moves everything from source to target and removes source; its names live on as target's aliases
    merge: protectedProcedure
      .input(z.object({ sourceId: id, targetId: id }))
      .mutation(async ({ ctx, input }) => {
        if (input.sourceId === input.targetId) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Choose two different suppliers' });
        }
        return ctx.db.$transaction(async (tx) => {
          const source = await ownSupplier(tx, ctx.userId, input.sourceId);
          const target = await ownSupplier(tx, ctx.userId, input.targetId);

          const moved = await tx.costEntry.updateMany({
            where: { userId: ctx.userId, supplierId: source.id },
            data: { supplierId: target.id, name: target.name },
          });
          await tx.supplier.update({
            where: { id: target.id },
            data: {
              aliases: mergeAliases(target.name, [
                ...target.aliases,
                source.name,
                ...source.aliases,
              ]),
            },
          });
          await tx.supplier.delete({ where: { id: source.id } });
          return { moved: moved.count };
        });
      }),
  }),

  entries: createTRPCRouter({
    create: protectedProcedure
      .input(
        costFields
          .extend({ allowDuplicate: z.boolean().optional() })
          .refine(noVatOnNone, NO_VAT_ERROR)
      )
      .mutation(async ({ ctx, input }) => {
        const invoiceDate = parseCostDate(input.date);
        const row = await ctx.db.$transaction(async (tx) => {
          const supplier = await findOrCreateSupplier(tx, ctx.userId, input);
          const data = costData(input, supplier, invoiceDate);

          if (!input.allowDuplicate) {
            const duplicate = await tx.costEntry.findFirst({
              where: {
                userId: ctx.userId,
                supplierId: supplier.id,
                invoiceDate,
                amountExclVat: data.amountExclVat,
              },
            });
            if (duplicate) {
              throw new TRPCError({
                code: 'CONFLICT',
                message: `There is already a cost from ${supplier.name} with this date and amount`,
              });
            }
          }
          return tx.costEntry.create({ data: { userId: ctx.userId, ...data } });
        });
        return moneyToNumbers(row, COST_MONEY_FIELDS);
      }),

    update: protectedProcedure
      .input(costFields.extend({ id }).refine(noVatOnNone, NO_VAT_ERROR))
      .mutation(async ({ ctx, input }) => {
        const invoiceDate = parseCostDate(input.date);
        const row = await ctx.db.$transaction(async (tx) => {
          const cost = await tx.costEntry.findFirst({
            where: { id: input.id, userId: ctx.userId },
          });
          if (!cost) throw new TRPCError({ code: 'NOT_FOUND', message: 'Cost not found' });
          const supplier = await findOrCreateSupplier(tx, ctx.userId, input);
          return tx.costEntry.update({
            where: { id: cost.id },
            data: costData(input, supplier, invoiceDate),
          });
        });
        return moneyToNumbers(row, COST_MONEY_FIELDS);
      }),

    delete: protectedProcedure.input(z.object({ id })).mutation(async ({ ctx, input }) => {
      const { count } = await ctx.db.costEntry.deleteMany({
        where: { id: input.id, userId: ctx.userId },
      });
      if (count === 0) throw new TRPCError({ code: 'NOT_FOUND', message: 'Cost not found' });
      return { id: input.id };
    }),

    list: protectedProcedure
      .input(costFilter.extend({ limit: z.number().min(1).max(1000).optional() }).optional())
      .query(async ({ ctx, input }) => {
        const where = buildCostWhere(ctx.userId, input);

        const rows = await ctx.db.costEntry.findMany({
          where,
          orderBy: { invoiceDate: 'desc' },
          take: input?.limit,
        });
        return rows.map((row) => moneyToNumbers(row, COST_MONEY_FIELDS));
      }),

    kpis: protectedProcedure.input(costFilter.optional()).query(async ({ ctx, input }) => {
      const where = buildCostWhere(ctx.userId, input);

      const entries = await ctx.db.costEntry.findMany({ where });

      const totalCosts = sumDecimal(entries.map((e) => e.amountExclVat));
      const totalVat = sumDecimal(entries.map((e) => e.vat));
      const avgCostPerEntry = entries.length > 0 ? toNumber(totalCosts) / entries.length : 0;

      return {
        totalCosts: toNumber(totalCosts),
        totalVat: toNumber(totalVat),
        totalInclVat: toNumber(totalCosts.plus(totalVat)),
        avgCostPerEntry,
        entryCount: entries.length,
      };
    }),

    byPeriod: protectedProcedure
      .input(costFilter.extend({ groupBy: z.enum(['month', 'quarter', 'year']) }))
      .query(async ({ ctx, input }) => {
        const where = buildCostWhere(ctx.userId, input);

        const entries = await ctx.db.costEntry.findMany({
          where,
          orderBy: [{ year: 'asc' }, { invoiceDate: 'asc' }],
        });

        // Group entries by period
        const grouped = new Map<string, { costs: Prisma.Decimal; vat: Prisma.Decimal }>();

        for (const entry of entries) {
          let key: string;
          switch (input.groupBy) {
            case 'month':
              if (entry.invoiceDate) {
                const date = new Date(entry.invoiceDate);
                const monthName = date.toLocaleString('nl-NL', { month: 'long' });
                key = `${date.getFullYear()}-${monthName}`;
              } else {
                key = 'Unknown';
              }
              break;
            case 'quarter':
              key = entry.year && entry.quarter ? `${entry.year} ${entry.quarter}` : 'Unknown';
              break;
            case 'year':
              key = entry.year?.toString() ?? 'Unknown';
              break;
          }

          const current = grouped.get(key) ?? { costs: toDecimal(0), vat: toDecimal(0) };
          current.costs = current.costs.plus(toDecimal(entry.amountExclVat));
          current.vat = current.vat.plus(toDecimal(entry.vat));
          grouped.set(key, current);
        }

        return Array.from(grouped.entries())
          .map(([period, data]) => ({
            period,
            costs: toNumber(data.costs),
            vat: toNumber(data.vat),
          }))
          .filter((d) => d.period !== 'Unknown');
      }),

    bySection: protectedProcedure.input(costFilter.optional()).query(async ({ ctx, input }) => {
      const where = buildCostWhere(ctx.userId, input, { vatSection: { not: null } });

      const entries = await ctx.db.costEntry.findMany({ where });

      const grouped = new Map<string, { costs: Prisma.Decimal; vat: Prisma.Decimal }>();

      for (const entry of entries) {
        const section = entry.vatSection ?? 'Unknown';
        const current = grouped.get(section) ?? { costs: toDecimal(0), vat: toDecimal(0) };
        current.costs = current.costs.plus(toDecimal(entry.amountExclVat));
        current.vat = current.vat.plus(toDecimal(entry.vat));
        grouped.set(section, current);
      }

      return Array.from(grouped.entries())
        .map(([section, data]) => ({
          section,
          costs: toNumber(data.costs),
          vat: toNumber(data.vat),
        }))
        .sort((a, b) => b.costs - a.costs);
    }),

    filterOptions: protectedProcedure.query(async ({ ctx }) => {
      const entries = await ctx.db.costEntry.findMany({
        where: { userId: ctx.userId },
        select: { vatSection: true, year: true },
      });

      const vatSections = [
        ...new Set(entries.map((e) => e.vatSection).filter(Boolean)),
      ] as string[];
      const years = [...new Set(entries.map((e) => e.year).filter(Boolean))] as number[];

      return {
        vatSections: vatSections.sort(),
        years: years.sort((a, b) => b - a),
      };
    }),

    btwByQuarter: protectedProcedure.query(async ({ ctx }) => {
      const entries = await ctx.db.costEntry.findMany({
        where: { userId: ctx.userId },
        select: { year: true, quarter: true, vatSection: true, amountExclVat: true, vat: true },
        orderBy: [{ year: 'asc' }, { invoiceDate: 'asc' }],
      });

      const grouped = new Map<
        string,
        {
          year: number;
          quarter: string;
          regularVat: Prisma.Decimal;
          section4aAmount: Prisma.Decimal;
          section4aVat: Prisma.Decimal;
        }
      >();

      for (const entry of entries) {
        if (!entry.year || !entry.quarter) continue;
        const key = `${entry.year} ${entry.quarter}`;
        const current = grouped.get(key) ?? {
          year: entry.year,
          quarter: entry.quarter,
          regularVat: toDecimal(0),
          section4aAmount: toDecimal(0),
          section4aVat: toDecimal(0),
        };

        const amount = toDecimal(entry.amountExclVat);
        const storedVat = toDecimal(entry.vat);

        if (entry.vatSection?.startsWith('4a')) {
          current.section4aAmount = current.section4aAmount.plus(amount);
          current.section4aVat = current.section4aVat.plus(section4aVat(amount, storedVat));
        } else {
          current.regularVat = current.regularVat.plus(storedVat);
        }

        grouped.set(key, current);
      }

      return Array.from(grouped.values())
        .map((d) => ({
          ...d,
          regularVat: toNumber(d.regularVat),
          section4aAmount: toNumber(d.section4aAmount),
          section4aVat: toNumber(d.section4aVat),
        }))
        .sort((a, b) => (a.year !== b.year ? a.year - b.year : a.quarter.localeCompare(b.quarter)));
    }),
  }),
});
