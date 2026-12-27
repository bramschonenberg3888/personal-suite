import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { validateCostsConnection, fetchAllCostEntries } from '@/lib/api/notion-costs';
import { Prisma } from '@/generated/prisma/client';
import { planSync, SyncGuardError } from '@/lib/finance/sync';
import { buildCostWhere } from '@/lib/finance/where';
import { section4aVat } from '@/lib/finance/vat';
import { moneyToNumbers, sumDecimal, toCents, toDecimal, toNumber } from '@/lib/finance/money';

const COST_MONEY_FIELDS = ['vat', 'amountExclVat'] as const;

function runSyncPlan<T extends { id: string }>(
  localIds: string[],
  entries: T[],
  force: boolean | undefined
) {
  try {
    return planSync(localIds, entries, { force });
  } catch (error) {
    if (error instanceof SyncGuardError) {
      throw new TRPCError({ code: 'CONFLICT', message: error.message });
    }
    throw error;
  }
}

export const costsRouter = createTRPCRouter({
  // Connection management
  connection: createTRPCRouter({
    get: protectedProcedure.query(async ({ ctx }) => {
      const connection = await ctx.db.notionConnection.findUnique({
        where: { userId: ctx.userId },
      });
      return connection
        ? {
            costsDatabaseId: connection.costsDatabaseId,
            costsLastSyncAt: connection.costsLastSyncAt,
          }
        : null;
    }),

    save: protectedProcedure
      .input(z.object({ databaseId: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        return ctx.db.notionConnection.upsert({
          where: { userId: ctx.userId },
          create: {
            userId: ctx.userId,
            costsDatabaseId: input.databaseId,
          },
          update: {
            costsDatabaseId: input.databaseId,
          },
        });
      }),

    validate: protectedProcedure
      .input(z.object({ databaseId: z.string().min(1) }))
      .query(async ({ input }) => {
        return validateCostsConnection(input.databaseId);
      }),
  }),

  // Sync from Notion
  sync: protectedProcedure
    .input(z.object({ force: z.boolean().optional() }).optional())
    .mutation(async ({ ctx, input }) => {
      const connection = await ctx.db.notionConnection.findUnique({
        where: { userId: ctx.userId },
      });

      if (!connection?.costsDatabaseId) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'No Notion costs database configured. Please set up your database ID first.',
        });
      }

      const entries = await fetchAllCostEntries(connection.costsDatabaseId);
      const local = await ctx.db.costEntry.findMany({
        where: { userId: ctx.userId },
        select: { notionPageId: true },
      });
      const plan = runSyncPlan(
        local.map((e) => e.notionPageId),
        entries,
        input?.force
      );

      await ctx.db.$transaction(
        async (tx) => {
          await tx.costEntry.deleteMany({
            where: { userId: ctx.userId, notionPageId: { in: plan.toDelete } },
          });

          for (const entry of plan.toUpsert) {
            await tx.costEntry.upsert({
              where: { notionPageId: entry.id },
              create: {
                notionPageId: entry.id,
                userId: ctx.userId,
                name: entry.name,
                vat: toCents(entry.vat),
                amountExclVat: toCents(entry.amountExclVat),
                invoiceDate: entry.invoiceDate,
                year: entry.year,
                quarter: entry.quarter,
                description: entry.description,
                vatRemarks: entry.vatRemarks,
                vatSection: entry.vatSection,
              },
              update: {
                name: entry.name,
                vat: toCents(entry.vat),
                amountExclVat: toCents(entry.amountExclVat),
                invoiceDate: entry.invoiceDate,
                year: entry.year,
                quarter: entry.quarter,
                description: entry.description,
                vatRemarks: entry.vatRemarks,
                vatSection: entry.vatSection,
                syncedAt: new Date(),
              },
            });
          }

          await tx.notionConnection.update({
            where: { userId: ctx.userId },
            data: { costsLastSyncAt: new Date() },
          });
        },
        { timeout: 60_000 }
      );

      return { synced: entries.length, deleted: plan.toDelete.length };
    }),

  // Entry queries
  entries: createTRPCRouter({
    list: protectedProcedure
      .input(
        z
          .object({
            startDate: z.date().optional(),
            endDate: z.date().optional(),
            vatSections: z.array(z.string()).optional(),
            years: z.array(z.number()).optional(),
            limit: z.number().min(1).max(1000).optional(),
          })
          .optional()
      )
      .query(async ({ ctx, input }) => {
        const where = buildCostWhere(ctx.userId, input);

        const rows = await ctx.db.costEntry.findMany({
          where,
          orderBy: { invoiceDate: 'desc' },
          take: input?.limit,
        });
        return rows.map((row) => moneyToNumbers(row, COST_MONEY_FIELDS));
      }),

    kpis: protectedProcedure
      .input(
        z
          .object({
            startDate: z.date().optional(),
            endDate: z.date().optional(),
            vatSections: z.array(z.string()).optional(),
            years: z.array(z.number()).optional(),
          })
          .optional()
      )
      .query(async ({ ctx, input }) => {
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
      .input(
        z.object({
          groupBy: z.enum(['month', 'quarter', 'year']),
          startDate: z.date().optional(),
          endDate: z.date().optional(),
          vatSections: z.array(z.string()).optional(),
          years: z.array(z.number()).optional(),
        })
      )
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

    bySection: protectedProcedure
      .input(
        z
          .object({
            startDate: z.date().optional(),
            endDate: z.date().optional(),
            vatSections: z.array(z.string()).optional(),
            years: z.array(z.number()).optional(),
          })
          .optional()
      )
      .query(async ({ ctx, input }) => {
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
