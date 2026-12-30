import type { Prisma } from '@/generated/prisma/client';

export interface RevenueFilterInput {
  startDate?: Date;
  endDate?: Date;
  clients?: string[];
  types?: string[];
  billable?: boolean;
  clientTypes?: string[];
}

export interface CostFilterInput {
  startDate?: Date;
  endDate?: Date;
  vatSections?: string[];
  years?: number[];
  needsAttention?: boolean;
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
  options: { base?: Prisma.RevenueEntryWhereInput } = {}
): Prisma.RevenueEntryWhereInput {
  const where: Prisma.RevenueEntryWhereInput = { userId, ...options.base };

  const range = dateRange(input?.startDate, input?.endDate);
  if (range) where.startTime = range;
  if (input?.clients?.length) where.client = { in: input.clients };
  if (input?.types?.length) where.type = { in: input.types };
  if (input?.billable !== undefined) where.billable = input.billable;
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
  // Keep in step with missingCostFields in costs-shared.ts
  if (input?.needsAttention) {
    where.OR = [
      { supplierId: null },
      { invoiceDate: null },
      { amountExclVat: null },
      { vatSection: null },
    ];
  }

  return where;
}
