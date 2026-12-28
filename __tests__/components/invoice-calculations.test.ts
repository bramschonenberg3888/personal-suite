import { describe, expect, it } from 'vitest';
import {
  computeClientTypeBreakdown,
  computeMetrics,
  computePeriodBreakdown,
  computeStatusBreakdown,
  deriveDateFilters,
  filterAndSortInvoices,
  groupInvoicesByYear,
  mapUninvoicedByYear,
  uninvoicedTotalFor,
  type Invoice,
  type UninvoicedEntry,
} from '@/components/invoices/invoice-calculations';

const invoice = (overrides: Partial<Invoice>): Invoice =>
  ({
    invoiceNumber: '2026-001',
    invoiceDate: new Date(2026, 0, 15),
    invoiceStatus: 'Betaald',
    clientType: 'SCEX',
    revenue: 1000,
    taxReservation: 300,
    ...overrides,
  }) as Invoice;

const all = { year: 'all', quarter: 'all', month: 'all', week: 'all' };

const invoices = [
  invoice({ invoiceNumber: '2025-002', invoiceDate: new Date(2025, 10, 3), revenue: 500 }),
  invoice({ invoiceNumber: '2026-001', invoiceDate: new Date(2026, 0, 15), revenue: 1000 }),
  invoice({
    invoiceNumber: '2026-002',
    invoiceDate: new Date(2026, 3, 1),
    invoiceStatus: 'Gefactureerd',
    clientType: 'Direct',
    revenue: 2000,
    taxReservation: 600,
  }),
  invoice({ invoiceNumber: 'no-date', invoiceDate: null, revenue: 50 }),
];

const uninvoiced = [
  { year: 2025, revenue: 100, taxReservation: 30, entryCount: 2 },
  { year: 2026, revenue: 400, taxReservation: 120, entryCount: 5 },
] as UninvoicedEntry[];

describe('deriveDateFilters', () => {
  it('lists years newest first and only quarters that occur', () => {
    const filters = deriveDateFilters(invoices);
    expect(filters.years).toEqual([2026, 2025]);
    expect(filters.quarters).toEqual(['Q1', 'Q2', 'Q4']);
    expect(filters.months).toEqual([1, 4, 11]);
  });

  it('returns empty lists while loading', () => {
    expect(deriveDateFilters(undefined)).toEqual({
      years: [],
      quarters: [],
      months: [],
      weeks: [],
    });
  });
});

describe('filterAndSortInvoices', () => {
  it('sorts newest first and keeps undated invoices only when no year is selected', () => {
    const sorted = filterAndSortInvoices(invoices, all);
    expect(sorted.map((i) => i.invoiceNumber)).toEqual([
      '2026-002',
      '2026-001',
      '2025-002',
      'no-date',
    ]);
    expect(filterAndSortInvoices(invoices, { ...all, year: '2026' })).toHaveLength(2);
  });

  it('puts 1 April in Q2 and 31 March in Q1', () => {
    const edge = [
      invoice({ invoiceNumber: 'a', invoiceDate: new Date(2026, 2, 31) }),
      invoice({ invoiceNumber: 'b', invoiceDate: new Date(2026, 3, 1) }),
    ];
    expect(
      filterAndSortInvoices(edge, { ...all, quarter: 'Q1' }).map((i) => i.invoiceNumber)
    ).toEqual(['a']);
    expect(
      filterAndSortInvoices(edge, { ...all, quarter: 'Q2' }).map((i) => i.invoiceNumber)
    ).toEqual(['b']);
  });
});

describe('grouping and uninvoiced totals', () => {
  const byYear = mapUninvoicedByYear(uninvoiced);

  it('adds years that only have uninvoiced entries, except when filtering on another status', () => {
    const only2026 = filterAndSortInvoices(invoices, { ...all, year: '2026' });
    expect(groupInvoicesByYear(only2026, byYear, 'all').map(([y]) => y)).toEqual([2026, 2025]);
    expect(groupInvoicesByYear(only2026, byYear, 'betaald').map(([y]) => y)).toEqual([2026]);
  });

  it('respects the year filter in the uninvoiced total', () => {
    expect(uninvoicedTotalFor(uninvoiced, byYear, 'all')).toBe(500);
    expect(uninvoicedTotalFor(uninvoiced, byYear, '2026')).toBe(400);
    expect(uninvoicedTotalFor(uninvoiced, byYear, '2024')).toBe(0);
    expect(uninvoicedTotalFor(undefined, byYear, 'all')).toBe(0);
  });
});

describe('computeMetrics', () => {
  it('is all zeros without data', () => {
    expect(computeMetrics([], 0).totalRevenue).toBe(0);
  });

  it('adds uninvoiced revenue to the total and splits paid from outstanding', () => {
    const m = computeMetrics(invoices, 400);
    expect(m.totalRevenue).toBe(3950);
    expect(m.paidTotal).toBe(1550);
    expect(m.outstandingTotal).toBe(2000);
    expect(m.invoiceCount).toBe(4);
    expect(m.totalVat).toBeCloseTo(3950 * 0.21);
    expect(m.totalIncomeTax).toBe(1500);
  });
});

describe('breakdowns', () => {
  it('lists the uninvoiced amount as its own status, biggest first', () => {
    const byYear = mapUninvoicedByYear(uninvoiced);
    const rows = computeStatusBreakdown(invoices, 400, uninvoiced, byYear, 'all');
    expect(rows[0]).toEqual({ name: 'Gefactureerd', value: 2000, count: 1 });
    expect(rows.find((r) => r.name === 'Niet gefactureerd')).toEqual({
      name: 'Niet gefactureerd',
      value: 400,
      count: 7,
    });
  });

  it('groups by client type', () => {
    const rows = computeClientTypeBreakdown(invoices);
    expect(rows.map((r) => [r.name, r.value])).toEqual([
      ['Direct', 2000],
      ['SCEX', 1550],
    ]);
  });

  it('fills empty months between the first and last invoice with 0', () => {
    const periods = computePeriodBreakdown(invoices, 'month');
    expect(periods[0]).toEqual({ period: '2025-11', revenue: 500 });
    expect(periods.find((p) => p.period === '2025-12')).toEqual({ period: '2025-12', revenue: 0 });
    expect(periods.at(-1)).toEqual({ period: '2026-04', revenue: 2000 });
    expect(periods).toHaveLength(6);
  });

  it('groups by quarter and year', () => {
    expect(computePeriodBreakdown(invoices, 'quarter').map((p) => p.period)).toEqual([
      '2025-Q4',
      '2026-Q1',
      '2026-Q2',
    ]);
    expect(computePeriodBreakdown(invoices, 'year')).toEqual([
      { period: '2025', revenue: 500 },
      { period: '2026', revenue: 3000 },
    ]);
  });
});
