import type { Prisma } from '@/generated/prisma/client';

export interface RevenueFilterInput {
  startDate?: Date;
  endDate?: Date;
  clients?: string[];
  types?: string[];
  billable?: boolean;
  statuses?: string[];
  clientTypes?: string[];
}

export interface CostFilterInput {
  startDate?: Date;
  endDate?: Date;
  vatSections?: string[];
  years?: number[];
}

function dateRange(startDate?: Date, endDate?: Date) {
  if (!startDate && !endDate) return undefined;
  return {
    ...(startDate && { gte: startDate }),
    ...(endDate && { lte: endDate }),
  };
}

export function buildRevenueWhere(
  userId: string,
  input: RevenueFilterInput | undefined,
  options: { dateField?: 'startTime' | 'invoiceDate'; base?: Prisma.RevenueEntryWhereInput } = {}
): Prisma.RevenueEntryWhereInput {
  const where: Prisma.RevenueEntryWhereInput = { userId, ...options.base };

  const range = dateRange(input?.startDate, input?.endDate);
  if (range) where[options.dateField ?? 'startTime'] = range;
  if (input?.clients?.length) where.client = { in: input.clients };
  if (input?.types?.length) where.type = { in: input.types };
  if (input?.billable !== undefined) where.billable = input.billable;
  if (input?.statuses?.length) where.invoiceStatus = { in: input.statuses };
  if (input?.clientTypes?.length) where.clientType = { in: input.clientTypes };

  return where;
}

export function buildCostWhere(
  userId: string,
  input: CostFilterInput | undefined,
  base: Prisma.CostEntryWhereInput = {}
): Prisma.CostEntryWhereInput {
  const where: Prisma.CostEntryWhereInput = { userId, ...base };

  const range = dateRange(input?.startDate, input?.endDate);
  if (range) where.invoiceDate = range;
  if (input?.vatSections?.length) where.vatSection = { in: input.vatSections };
  if (input?.years?.length) where.year = { in: input.years };

  return where;
}
