import { z } from 'zod';
import { createTRPCRouter, protectedProcedure } from '../init';
import { Prisma } from '@/generated/prisma/client';
import { buildRevenueWhere } from '@/lib/finance/where';
import { amsterdamQuarter, amsterdamYear } from '@/lib/finance/invoice';
import { moneyToNumbers, sumDecimal, toCents, toDecimal, toNumber } from '@/lib/finance/money';

const REVENUE_MONEY_FIELDS = ['rate', 'revenue', 'taxReservation', 'netIncome'] as const;
const TARGET_MONEY_FIELDS = ['targetValue'] as const;

export const revenueRouter = createTRPCRouter({
  // Entry queries
  entries: createTRPCRouter({
    list: protectedProcedure
      .input(
        z
          .object({
            startDate: z.date().optional(),
            endDate: z.date().optional(),
            clients: z.array(z.string()).optional(),
            types: z.array(z.string()).optional(),
            billable: z.boolean().optional(),
            limit: z.number().min(1).max(1000).optional(),
          })
          .optional()
      )
      .query(async ({ ctx, input }) => {
        const where = buildRevenueWhere(ctx.userId, input);

        const rows = await ctx.db.revenueEntry.findMany({
          where,
          orderBy: { startTime: 'desc' },
          take: input?.limit,
        });
        return rows.map((row) => moneyToNumbers(row, REVENUE_MONEY_FIELDS));
      }),

    kpis: protectedProcedure
      .input(
        z
          .object({
            startDate: z.date().optional(),
            endDate: z.date().optional(),
            clients: z.array(z.string()).optional(),
            types: z.array(z.string()).optional(),
            billable: z.boolean().optional(),
          })
          .optional()
      )
      .query(async ({ ctx, input }) => {
        const where = buildRevenueWhere(ctx.userId, input);

        const entries = await ctx.db.revenueEntry.findMany({ where });

        const totalRevenue = toNumber(sumDecimal(entries.map((e) => e.revenue)));
        const totalNetIncome = toNumber(sumDecimal(entries.map((e) => e.netIncome)));
        const totalHours = entries.reduce((sum, e) => sum + (e.hours ?? 0), 0);
        const totalKilometers = entries.reduce((sum, e) => sum + (e.kilometers ?? 0), 0);
        const billableEntries = entries.filter((e) => e.billable);
        const billableHours = billableEntries.reduce((sum, e) => sum + (e.hours ?? 0), 0);
        const avgHourlyRate = billableHours > 0 ? totalRevenue / billableHours : 0;

        return {
          totalRevenue,
          totalNetIncome,
          totalHours,
          billableHours,
          totalKilometers,
          avgHourlyRate,
          entryCount: entries.length,
        };
      }),

    byPeriod: protectedProcedure
      .input(
        z.object({
          groupBy: z.enum(['week', 'month', 'quarter', 'year']),
          startDate: z.date().optional(),
          endDate: z.date().optional(),
          clients: z.array(z.string()).optional(),
          types: z.array(z.string()).optional(),
          billable: z.boolean().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        const where = buildRevenueWhere(ctx.userId, input);

        const entries = await ctx.db.revenueEntry.findMany({
          where,
          orderBy: [{ year: 'asc' }, { monthNumber: 'asc' }, { week: 'asc' }],
        });

        // Group entries by period
        const grouped = new Map<
          string,
          { revenue: Prisma.Decimal; netIncome: Prisma.Decimal; hours: number }
        >();

        for (const entry of entries) {
          let key: string;
          switch (input.groupBy) {
            case 'week':
              key =
                entry.year && entry.week
                  ? `${entry.year}-W${String(entry.week).padStart(2, '0')}`
                  : 'Unknown';
              break;
            case 'month':
              key =
                entry.year && entry.month
                  ? `${entry.year}-${entry.month.toLowerCase()}`
                  : 'Unknown';
              break;
            case 'quarter':
              key = entry.year && entry.quarter ? `${entry.year} ${entry.quarter}` : 'Unknown';
              break;
            case 'year':
              key = entry.year?.toString() ?? 'Unknown';
              break;
          }

          const current = grouped.get(key) ?? {
            revenue: toDecimal(0),
            netIncome: toDecimal(0),
            hours: 0,
          };
          current.revenue = current.revenue.plus(toDecimal(entry.revenue));
          current.netIncome = current.netIncome.plus(toDecimal(entry.netIncome));
          current.hours += entry.hours ?? 0;
          grouped.set(key, current);
        }

        return Array.from(grouped.entries())
          .map(([period, data]) => ({
            period,
            revenue: toNumber(data.revenue),
            netIncome: toNumber(data.netIncome),
            hours: data.hours,
          }))
          .filter((d) => d.period !== 'Unknown');
      }),

    byClient: protectedProcedure
      .input(
        z
          .object({
            startDate: z.date().optional(),
            endDate: z.date().optional(),
            clients: z.array(z.string()).optional(),
            billable: z.boolean().optional(),
          })
          .optional()
      )
      .query(async ({ ctx, input }) => {
        const where = buildRevenueWhere(ctx.userId, input, { base: { client: { not: null } } });

        const entries = await ctx.db.revenueEntry.findMany({ where });

        const grouped = new Map<string, { revenue: Prisma.Decimal; hours: number }>();

        for (const entry of entries) {
          const client = entry.client ?? 'Unknown';
          const current = grouped.get(client) ?? { revenue: toDecimal(0), hours: 0 };
          current.revenue = current.revenue.plus(toDecimal(entry.revenue));
          current.hours += entry.hours ?? 0;
          grouped.set(client, current);
        }

        return Array.from(grouped.entries())
          .map(([client, data]) => ({
            client,
            revenue: toNumber(data.revenue),
            hours: data.hours,
          }))
          .sort((a, b) => b.revenue - a.revenue);
      }),

    byType: protectedProcedure
      .input(
        z
          .object({
            startDate: z.date().optional(),
            endDate: z.date().optional(),
            clients: z.array(z.string()).optional(),
            billable: z.boolean().optional(),
          })
          .optional()
      )
      .query(async ({ ctx, input }) => {
        const where = buildRevenueWhere(ctx.userId, input, { base: { type: { not: null } } });

        const entries = await ctx.db.revenueEntry.findMany({ where });

        const grouped = new Map<string, { revenue: Prisma.Decimal; hours: number }>();

        for (const entry of entries) {
          const type = entry.type ?? 'Unknown';
          const current = grouped.get(type) ?? { revenue: toDecimal(0), hours: 0 };
          current.revenue = current.revenue.plus(toDecimal(entry.revenue));
          current.hours += entry.hours ?? 0;
          grouped.set(type, current);
        }

        return Array.from(grouped.entries())
          .map(([type, data]) => ({
            type,
            revenue: toNumber(data.revenue),
            hours: data.hours,
          }))
          .sort((a, b) => b.revenue - a.revenue);
      }),

    filterOptions: protectedProcedure.query(async ({ ctx }) => {
      const entries = await ctx.db.revenueEntry.findMany({
        where: { userId: ctx.userId },
        select: { client: true, type: true },
      });

      const clients = [...new Set(entries.map((e) => e.client).filter(Boolean))] as string[];
      const types = [...new Set(entries.map((e) => e.type).filter(Boolean))] as string[];

      return { clients: clients.sort(), types: types.sort() };
    }),

    // Billable work that is not on any invoice yet, per work year
    uninvoiced: protectedProcedure.query(async ({ ctx }) => {
      const entries = await ctx.db.revenueEntry.findMany({
        where: { userId: ctx.userId, invoiceId: null, billable: true, revenue: { gt: 0 } },
        select: { year: true, revenue: true, taxReservation: true },
      });

      const grouped = new Map<
        number,
        { revenue: Prisma.Decimal; taxReservation: Prisma.Decimal; entryCount: number }
      >();

      for (const entry of entries) {
        const year = entry.year ?? 0;
        const current = grouped.get(year) ?? {
          revenue: toDecimal(0),
          taxReservation: toDecimal(0),
          entryCount: 0,
        };
        current.revenue = current.revenue.plus(toDecimal(entry.revenue));
        current.taxReservation = current.taxReservation.plus(toDecimal(entry.taxReservation));
        current.entryCount += 1;
        grouped.set(year, current);
      }

      return Array.from(grouped.entries())
        .map(([year, data]) => ({
          year,
          revenue: toNumber(data.revenue),
          taxReservation: toNumber(data.taxReservation),
          entryCount: data.entryCount,
        }))
        .sort((a, b) => b.year - a.year);
    }),

    // Sent and paid invoices per quarter of the invoice date; draft and void invoices are not declared
    btwByQuarter: protectedProcedure.query(async ({ ctx }) => {
      const invoices = await ctx.db.invoice.findMany({
        where: { userId: ctx.userId, status: { in: ['sent', 'paid'] }, issueDate: { not: null } },
        select: { issueDate: true, amountExclVat: true, vatAmount: true },
        orderBy: { issueDate: 'asc' },
      });

      const grouped = new Map<
        string,
        { year: number; quarter: string; revenue: Prisma.Decimal; vat: Prisma.Decimal }
      >();

      for (const invoice of invoices) {
        const date = invoice.issueDate!;
        const year = amsterdamYear(date);
        const quarter = `Q${amsterdamQuarter(date)}`;
        const key = `${year} ${quarter}`;

        const current = grouped.get(key) ?? {
          year,
          quarter,
          revenue: toDecimal(0),
          vat: toDecimal(0),
        };
        current.revenue = current.revenue.plus(toDecimal(invoice.amountExclVat));
        current.vat = current.vat.plus(toDecimal(invoice.vatAmount));
        grouped.set(key, current);
      }

      const data = Array.from(grouped.values())
        .map((d) => ({ ...d, revenue: toNumber(d.revenue), vat: toNumber(d.vat) }))
        .sort((a, b) => (a.year !== b.year ? a.year - b.year : a.quarter.localeCompare(b.quarter)));

      const years = [...new Set(data.map((d) => d.year))].sort((a, b) => b - a);

      return { data, years };
    }),
  }),

  // Target management
  targets: createTRPCRouter({
    get: protectedProcedure.input(z.object({ year: z.number() })).query(async ({ ctx, input }) => {
      const target = await ctx.db.revenueTarget.findUnique({
        where: {
          userId_year: {
            userId: ctx.userId,
            year: input.year,
          },
        },
      });
      return target ? moneyToNumbers(target, TARGET_MONEY_FIELDS) : null;
    }),

    list: protectedProcedure.query(async ({ ctx }) => {
      const targets = await ctx.db.revenueTarget.findMany({
        where: { userId: ctx.userId },
        orderBy: { year: 'desc' },
      });
      return targets.map((target) => moneyToNumbers(target, TARGET_MONEY_FIELDS));
    }),

    upsert: protectedProcedure
      .input(
        z.object({
          year: z.number(),
          targetValue: z.number().min(0),
          notes: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const target = await ctx.db.revenueTarget.upsert({
          where: {
            userId_year: {
              userId: ctx.userId,
              year: input.year,
            },
          },
          create: {
            userId: ctx.userId,
            year: input.year,
            targetValue: toCents(input.targetValue),
            notes: input.notes,
          },
          update: {
            targetValue: toCents(input.targetValue),
            notes: input.notes,
          },
        });
        return moneyToNumbers(target, TARGET_MONEY_FIELDS);
      }),

    delete: protectedProcedure
      .input(z.object({ year: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const target = await ctx.db.revenueTarget.delete({
          where: {
            userId_year: {
              userId: ctx.userId,
              year: input.year,
            },
          },
        });
        return moneyToNumbers(target, TARGET_MONEY_FIELDS);
      }),

    // Get comprehensive target analytics for a year
    analytics: protectedProcedure
      .input(z.object({ year: z.number() }))
      .query(async ({ ctx, input }) => {
        const [target, entries] = await Promise.all([
          ctx.db.revenueTarget.findUnique({
            where: {
              userId_year: {
                userId: ctx.userId,
                year: input.year,
              },
            },
          }),
          ctx.db.revenueEntry.findMany({
            where: {
              userId: ctx.userId,
              year: input.year,
              billable: true,
            },
          }),
        ]);

        if (!target) {
          return null;
        }

        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth() + 1; // 1-indexed
        const isCurrentYear = input.year === currentYear;

        const targetValue = toNumber(target.targetValue);

        // Calculate total revenue achieved
        const totalRevenue = toNumber(sumDecimal(entries.map((e) => e.revenue)));

        // Calculate revenue by month
        const monthlyRevenueExact = new Map<number, Prisma.Decimal>();
        for (const entry of entries) {
          if (entry.monthNumber) {
            const current = toDecimal(monthlyRevenueExact.get(entry.monthNumber));
            monthlyRevenueExact.set(entry.monthNumber, current.plus(toDecimal(entry.revenue)));
          }
        }
        const monthlyRevenue = new Map<number, number>(
          [...monthlyRevenueExact].map(([month, revenue]) => [month, toNumber(revenue)])
        );

        // Progress calculations
        const progressPercent = (totalRevenue / targetValue) * 100;
        const remainingTarget = Math.max(0, targetValue - totalRevenue);

        // Time-based calculations
        const totalMonths = 12;
        const elapsedMonths = isCurrentYear ? currentMonth : 12;
        const remainingMonths = isCurrentYear ? 12 - currentMonth : 0;

        // Fractional month calculation for accurate pacing
        const daysInCurrentMonth = new Date(currentYear, currentMonth, 0).getDate();
        const currentDayOfMonth = now.getDate();
        const fractionalCurrentMonth = currentDayOfMonth / daysInCurrentMonth;
        const fractionalElapsedMonths = isCurrentYear
          ? currentMonth - 1 + fractionalCurrentMonth
          : 12;

        // Expected revenue at this point (linear distribution, fractional)
        const expectedRevenue = (targetValue / totalMonths) * fractionalElapsedMonths;
        const paceVariance = totalRevenue - expectedRevenue;
        const isOnPace = paceVariance >= 0;

        // Dynamic monthly target (adjusts based on progress)
        const requiredMonthlyAverage = remainingMonths > 0 ? remainingTarget / remainingMonths : 0;

        // Original monthly target (static)
        const originalMonthlyTarget = targetValue / totalMonths;

        // Projected year-end revenue based on current pace (fractional)
        const monthlyAverageActual =
          fractionalElapsedMonths > 0 ? totalRevenue / fractionalElapsedMonths : 0;
        const projectedYearEnd = monthlyAverageActual * totalMonths;

        // Monthly breakdown with targets vs actuals
        const monthlyBreakdown = Array.from({ length: 12 }, (_, i) => {
          const month = i + 1;
          const actual = monthlyRevenue.get(month) ?? 0;

          // Calculate cumulative values
          let cumulativeActual = 0;
          for (let m = 1; m <= month; m++) {
            cumulativeActual += monthlyRevenue.get(m) ?? 0;
          }
          const cumulativeTarget = originalMonthlyTarget * month;

          // Calculate dynamic target for remaining months
          let dynamicTarget = originalMonthlyTarget;
          if (isCurrentYear && month > currentMonth) {
            // Future months get adjusted target based on remaining revenue
            dynamicTarget = requiredMonthlyAverage;
          }

          return {
            month,
            monthName: [
              'Jan',
              'Feb',
              'Mar',
              'Apr',
              'May',
              'Jun',
              'Jul',
              'Aug',
              'Sep',
              'Oct',
              'Nov',
              'Dec',
            ][i],
            actual,
            target: originalMonthlyTarget,
            dynamicTarget,
            cumulativeActual,
            cumulativeTarget,
            variance: actual - originalMonthlyTarget,
            isAchieved: actual >= originalMonthlyTarget,
            isFuture: isCurrentYear && month > currentMonth,
            isCurrent: isCurrentYear && month === currentMonth,
          };
        });

        // Quarterly breakdown
        const quarterlyBreakdown = [1, 2, 3, 4].map((quarter) => {
          const startMonth = (quarter - 1) * 3 + 1;
          const endMonth = quarter * 3;
          let actual = 0;
          for (let m = startMonth; m <= endMonth; m++) {
            actual += monthlyRevenue.get(m) ?? 0;
          }
          const quarterTarget = targetValue / 4;

          return {
            quarter: `Q${quarter}`,
            actual,
            target: quarterTarget,
            variance: actual - quarterTarget,
            progressPercent: (actual / quarterTarget) * 100,
            isFuture: isCurrentYear && startMonth > currentMonth,
          };
        });

        // Calculate best/worst months
        const monthsWithRevenue = monthlyBreakdown.filter((m) => m.actual > 0);
        const bestMonth =
          monthsWithRevenue.length > 0
            ? monthsWithRevenue.reduce((best, m) => (m.actual > best.actual ? m : best))
            : null;
        const worstMonth =
          monthsWithRevenue.length > 0
            ? monthsWithRevenue.reduce((worst, m) => (m.actual < worst.actual ? m : worst))
            : null;

        // Days remaining in the year
        const endOfYear = new Date(input.year, 11, 31);
        const daysRemaining = isCurrentYear
          ? Math.ceil((endOfYear.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
          : 0;

        // Daily required revenue
        const dailyRequired = daysRemaining > 0 ? remainingTarget / daysRemaining : 0;

        // Weekly required revenue
        const weeksRemaining = Math.ceil(daysRemaining / 7);
        const weeklyRequired = weeksRemaining > 0 ? remainingTarget / weeksRemaining : 0;

        // Current month focus (only meaningful for current year)
        const currentMonthRevenue = monthlyRevenue.get(currentMonth) ?? 0;
        const cumulativeTargetThroughMonth = originalMonthlyTarget * currentMonth;
        const neededThisMonth = Math.max(0, cumulativeTargetThroughMonth - totalRevenue);
        const daysRemainingInMonth = daysInCurrentMonth - currentDayOfMonth;
        const monthNames = [
          'January',
          'February',
          'March',
          'April',
          'May',
          'June',
          'July',
          'August',
          'September',
          'October',
          'November',
          'December',
        ];

        return {
          target: targetValue,
          notes: target.notes,
          year: input.year,

          // Progress
          totalRevenue,
          progressPercent,
          remainingTarget,

          // Time context
          isCurrentYear,
          elapsedMonths,
          fractionalElapsedMonths,
          remainingMonths,
          daysRemaining,

          // Pacing
          expectedRevenue,
          paceVariance,
          isOnPace,
          pacePercent: expectedRevenue > 0 ? (totalRevenue / expectedRevenue) * 100 : 0,

          // Dynamic targets
          originalMonthlyTarget,
          requiredMonthlyAverage,
          dailyRequired,
          weeklyRequired,

          // Projections
          projectedYearEnd,
          projectedVsTarget: projectedYearEnd - targetValue,
          willMeetTarget: projectedYearEnd >= targetValue,

          // Averages
          monthlyAverageActual,

          // Breakdowns
          monthlyBreakdown,
          quarterlyBreakdown,

          // Highlights
          bestMonth: bestMonth ? { month: bestMonth.monthName, revenue: bestMonth.actual } : null,
          worstMonth: worstMonth
            ? { month: worstMonth.monthName, revenue: worstMonth.actual }
            : null,

          // Current month focus
          currentMonthFocus: isCurrentYear
            ? {
                monthName: monthNames[currentMonth - 1],
                monthNumber: currentMonth,
                revenueThisMonth: currentMonthRevenue,
                monthlyTarget: originalMonthlyTarget,
                cumulativeTargetThroughMonth,
                cumulativeActualRevenue: totalRevenue,
                neededThisMonth,
                daysElapsedInMonth: currentDayOfMonth,
                daysRemainingInMonth,
                daysInMonth: daysInCurrentMonth,
                monthProgressPercent: (currentDayOfMonth / daysInCurrentMonth) * 100,
              }
            : null,
        };
      }),
  }),
});
