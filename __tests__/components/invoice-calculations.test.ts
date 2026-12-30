import { describe, expect, it } from 'vitest';
import {
  NOT_INVOICED,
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
    id: 'x',
    number: '2026-001',
    issueDate: new Date(2026, 0, 15),
    status: 'paid',
    overdue: false,
    clientType: 'SCEX',
    amountExclVat: 1000,
    vatAmount: 210,
    amountInclVat: 1210,
    taxReservation: 300,
    ...overrides,
  }) as Invoice;

const all = { year: 'all', quarter: 'all', month: 'all', week: 'all' };

const invoices = [
  invoice({
    id: 'a',
    number: '2025-002',
    issueDate: new Date(2025, 10, 3),
    amountExclVat: 500,
    vatAmount: 105,
  }),
  invoice({ id: 'b', number: '2026-001', issueDate: new Date(2026, 0, 15) }),
  invoice({
    id: 'c',
    number: '2026-002',
    issueDate: new Date(2026, 3, 1),
    status: 'sent',
    clientType: 'Direct',
    amountExclVat: 2000,
    vatAmount: 0, // a 0% invoice
    taxReservation: 600,
  }),
  invoice({
    id: 'd',
    number: null,
    issueDate: null,
    status: 'draft',
    amountExclVat: 50,
    vatAmount: 10.5,
    taxReservation: 18.5,
  }),
  invoice({ id: 'e', number: '2026-003', status: 'void', amountExclVat: 9999 }),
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
  it('puts drafts first, then newest first, newest number first on the same day', () => {
    expect(filterAndSortInvoices(invoices, all).map((i) => i.id)).toEqual([
      'd',
      'c',
      'e',
      'b',
      'a',
    ]);
  });

  it('never hides a draft behind a date filter', () => {
    const in2025 = filterAndSortInvoices(invoices, { ...all, year: '2025' });
    expect(in2025.map((i) => i.id).sort()).toEqual(['a', 'd']);
  });

  it('puts 1 April in Q2 and 31 March in Q1', () => {
    const edge = [
      invoice({ id: 'a', issueDate: new Date(2026, 2, 31) }),
      invoice({ id: 'b', issueDate: new Date(2026, 3, 1) }),
    ];
    expect(filterAndSortInvoices(edge, { ...all, quarter: 'Q1' }).map((i) => i.id)).toEqual(['a']);
    expect(filterAndSortInvoices(edge, { ...all, quarter: 'Q2' }).map((i) => i.id)).toEqual(['b']);
  });
});

describe('grouping and uninvoiced totals', () => {
  const byYear = mapUninvoicedByYear(uninvoiced);

  it('shows drafts as their own group first, and adds years that only have uninvoiced entries', () => {
    const rows = filterAndSortInvoices(invoices, { ...all, year: '2026' });
    expect(groupInvoicesByYear(rows, byYear, 'all').map(([y]) => y)).toEqual([0, 2026, 2025]);
    expect(groupInvoicesByYear(rows, byYear, 'paid').map(([y]) => y)).toEqual([0, 2026]);
    expect(groupInvoicesByYear([], byYear, NOT_INVOICED).map(([y]) => y)).toEqual([2026, 2025]);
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

  it('splits paid from outstanding, counts drafts and uninvoiced as revenue, ignores void', () => {
    const m = computeMetrics(invoices, 400);
    expect(m.paidTotal).toBe(1500);
    expect(m.outstandingTotal).toBe(2000);
    expect(m.draftTotal).toBe(50);
    expect(m.totalRevenue).toBe(3950);
    expect(m.invoiceCount).toBe(3);
    expect(m.avgInvoice).toBeCloseTo(3500 / 3);
  });

  it("sums each invoice's own VAT (a 0% invoice adds none) and reserve over sent and paid", () => {
    const m = computeMetrics(invoices, 400);
    expect(m.totalVat).toBe(315);
    expect(m.totalIncomeTax).toBe(1200);
  });

  it('reports overdue outstanding invoices', () => {
    const m = computeMetrics(
      [
        invoice({ status: 'sent', overdue: true, amountExclVat: 700 }),
        invoice({ status: 'sent', overdue: false, amountExclVat: 300 }),
      ],
      0
    );
    expect(m.outstandingTotal).toBe(1000);
    expect(m.overdueCount).toBe(1);
    expect(m.overdueTotal).toBe(700);
  });
});

describe('breakdowns', () => {
  it('lists the uninvoiced amount as its own status, biggest first, without void', () => {
    const byYear = mapUninvoicedByYear(uninvoiced);
    const rows = computeStatusBreakdown(invoices, 400, uninvoiced, byYear, 'all');
    expect(rows[0]).toEqual({ name: 'Sent', value: 2000, count: 1 });
    expect(rows.find((r) => r.name === 'Not invoiced')).toEqual({
      name: 'Not invoiced',
      value: 400,
      count: 7,
    });
    expect(rows.some((r) => r.name === 'Void')).toBe(false);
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
