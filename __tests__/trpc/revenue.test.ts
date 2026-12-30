import { describe, it, expect, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { revenueRouter } from '@/trpc/routers/revenue';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';
import { makeSession } from '../helpers/auth-session';

const dec = (value: string) => new Prisma.Decimal(value);

function caller(db: unknown) {
  return createCallerFactory(revenueRouter)({
    userId: DEFAULT_USER_ID,
    db: db as PrismaClient,
    session: makeSession(),
  });
}

describe('revenue.entries.btwByQuarter', () => {
  const invoice = (issueDate: string, excl: string, vat: string) => ({
    issueDate: new Date(issueDate),
    amountExclVat: dec(excl),
    vatAmount: dec(vat),
  });

  it('sums revenue and the VAT of each invoice per quarter of the invoice date', async () => {
    const findMany = vi.fn().mockResolvedValue([
      invoice('2026-01-15T00:00:00Z', '1000.00', '210.00'),
      invoice('2026-03-31T00:00:00Z', '500.00', '0.00'), // a 0% invoice adds revenue but no VAT
      invoice('2026-04-01T00:00:00Z', '200.00', '42.00'),
      invoice('2025-12-31T23:00:00Z', '100.00', '21.00'), // 1 Jan 2026 in Dutch time
    ]);
    const result = await caller({ invoice: { findMany } }).entries.btwByQuarter();

    expect(result.data).toEqual([
      { year: 2026, quarter: 'Q1', revenue: 1600, vat: 231 },
      { year: 2026, quarter: 'Q2', revenue: 200, vat: 42 },
    ]);
    expect(result.years).toEqual([2026]);
  });

  it('only counts sent and paid invoices of the signed-in user', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    await caller({ invoice: { findMany } }).entries.btwByQuarter();
    expect(findMany.mock.calls[0][0].where).toEqual({
      userId: DEFAULT_USER_ID,
      status: { in: ['sent', 'paid'] },
      issueDate: { not: null },
    });
  });

  it('puts a late-evening UTC date in the next Dutch quarter', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValue([invoice('2025-09-30T22:00:00Z', '100.00', '21.00')]);
    const result = await caller({ invoice: { findMany } }).entries.btwByQuarter();
    expect(result.data).toEqual([{ year: 2025, quarter: 'Q4', revenue: 100, vat: 21 }]);
  });
});

describe('revenue.entries.uninvoiced', () => {
  it('totals billable work without an invoice per year', async () => {
    const findMany = vi.fn().mockResolvedValue([
      { year: 2026, revenue: dec('165'), taxReservation: dec('61.05') },
      { year: 2026, revenue: dec('100'), taxReservation: dec('37') },
      { year: 2025, revenue: dec('50'), taxReservation: dec('18.5') },
    ]);
    const result = await caller({ revenueEntry: { findMany } }).entries.uninvoiced();

    expect(result).toEqual([
      { year: 2026, revenue: 265, taxReservation: 98.05, entryCount: 2 },
      { year: 2025, revenue: 50, taxReservation: 18.5, entryCount: 1 },
    ]);
    expect(findMany.mock.calls[0][0].where).toEqual({
      userId: DEFAULT_USER_ID,
      invoiceId: null,
      billable: true,
      revenue: { gt: 0 },
    });
  });
});
