import { getWeek } from 'date-fns';
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@/trpc/routers/_app';
import { quarterNumber, quarterOf } from '@/lib/finance/vat';
import { INVOICE_STATUS_LABELS, NOT_INVOICED_LABEL, type ChartGroupBy } from './invoice-format';

type Outputs = inferRouterOutputs<AppRouter>;
export type Invoice = Outputs['invoices']['list'][number];
export type UninvoicedEntry = Outputs['revenue']['entries']['uninvoiced'][number];

export const NOT_INVOICED = 'uninvoiced';

// Sent and paid invoices are the ones that count as invoiced; a void invoice counts nowhere
const isIssued = (inv: Invoice) => inv.status === 'sent' || inv.status === 'paid';
const isCounted = (inv: Invoice) => inv.status !== 'void';

export interface DateSelection {
  year: string;
  quarter: string;
  month: string;
  week: string;
}

export function deriveDateFilters(invoices: Invoice[] | undefined) {
  if (!invoices) return { years: [], quarters: [], months: [], weeks: [] };

  const years = new Set<number>();
  const quarters = new Set<string>();
  const months = new Set<number>();
  const weeks = new Set<number>();

  for (const inv of invoices) {
    if (inv.issueDate) {
      const date = new Date(inv.issueDate);
      years.add(date.getFullYear());
      quarters.add(quarterOf(date));
      months.add(date.getMonth() + 1);
      weeks.add(getWeek(date, { weekStartsOn: 1 }));
    }
  }

  return {
    years: Array.from(years).sort((a, b) => b - a),
    quarters: ['Q1', 'Q2', 'Q3', 'Q4'].filter((q) => quarters.has(q)),
    months: Array.from(months).sort((a, b) => a - b),
    weeks: Array.from(weeks).sort((a, b) => a - b),
  };
}

// Drafts have no date yet, so the date filters never hide them
export function filterAndSortInvoices(invoices: Invoice[] | undefined, selected: DateSelection) {
  if (!invoices) return [];

  return invoices
    .filter((inv) => {
      if (!inv.issueDate) return true;
      const date = new Date(inv.issueDate);
      const year = date.getFullYear();
      const quarter = quarterOf(date);
      const month = date.getMonth() + 1;
      const week = getWeek(date, { weekStartsOn: 1 });

      if (selected.year !== 'all' && year !== parseInt(selected.year)) return false;
      if (selected.quarter !== 'all' && quarter !== selected.quarter) return false;
      if (selected.month !== 'all' && month !== parseInt(selected.month)) return false;
      if (selected.week !== 'all' && week !== parseInt(selected.week)) return false;

      return true;
    })
    .sort((a, b) => {
      const dateA = a.issueDate ? new Date(a.issueDate).getTime() : Infinity;
      const dateB = b.issueDate ? new Date(b.issueDate).getTime() : Infinity;
      if (dateA !== dateB) return dateB - dateA;
      return (b.number ?? '').localeCompare(a.number ?? '');
    });
}

export function mapUninvoicedByYear(uninvoiced: UninvoicedEntry[] | undefined) {
  const map = new Map<number, UninvoicedEntry>();
  if (!uninvoiced) return map;
  for (const entry of uninvoiced) {
    map.set(entry.year, entry);
  }
  return map;
}

export function groupInvoicesByYear(
  filteredInvoices: Invoice[],
  uninvoicedByYear: Map<number, UninvoicedEntry>,
  selectedStatus: string
) {
  const groups = new Map<number, Invoice[]>();

  for (const inv of filteredInvoices) {
    const year = inv.issueDate ? new Date(inv.issueDate).getFullYear() : 0;
    const existing = groups.get(year) ?? [];
    existing.push(inv);
    groups.set(year, existing);
  }

  // Ensure years with only uninvoiced entries also appear
  if (selectedStatus === 'all' || selectedStatus === NOT_INVOICED) {
    for (const [year] of uninvoicedByYear) {
      if (!groups.has(year)) {
        groups.set(year, []);
      }
    }
  }

  // Drafts (year 0) first, then newest year first
  const order = (year: number) => (year === 0 ? Infinity : year);
  return Array.from(groups.entries()).sort(([a], [b]) => order(b) - order(a));
}

// Respects the year filter
export function uninvoicedTotalFor(
  uninvoiced: UninvoicedEntry[] | undefined,
  uninvoicedByYear: Map<number, UninvoicedEntry>,
  selectedYear: string
) {
  if (!uninvoiced) return 0;
  if (selectedYear === 'all') {
    return uninvoiced.reduce((sum, entry) => sum + entry.revenue, 0);
  }
  const yearEntry = uninvoicedByYear.get(parseInt(selectedYear));
  return yearEntry?.revenue ?? 0;
}

export function computeMetrics(filteredInvoices: Invoice[], uninvoicedTotal: number) {
  const issued = filteredInvoices.filter(isIssued);
  const sum = (invoices: Invoice[], pick: (_inv: Invoice) => number) =>
    invoices.reduce((total, inv) => total + pick(inv), 0);

  const paidTotal = sum(
    issued.filter((inv) => inv.status === 'paid'),
    (inv) => inv.amountExclVat
  );
  const outstanding = issued.filter((inv) => inv.status === 'sent');
  const outstandingTotal = sum(outstanding, (inv) => inv.amountExclVat);
  const overdue = outstanding.filter((inv) => inv.overdue);
  const draftTotal = sum(
    filteredInvoices.filter((inv) => inv.status === 'draft'),
    (inv) => inv.amountExclVat
  );
  const invoicedTotal = paidTotal + outstandingTotal;
  const invoiceCount = issued.length;

  return {
    totalRevenue: invoicedTotal + draftTotal + uninvoicedTotal,
    paidTotal,
    outstandingTotal,
    overdueCount: overdue.length,
    overdueTotal: sum(overdue, (inv) => inv.amountExclVat),
    draftTotal,
    uninvoicedTotal,
    invoiceCount,
    avgInvoice: invoiceCount > 0 ? invoicedTotal / invoiceCount : 0,
    totalVat: sum(issued, (inv) => inv.vatAmount),
    totalIncomeTax: sum(issued, (inv) => inv.taxReservation),
  };
}

export function computeStatusBreakdown(
  filteredInvoices: Invoice[],
  uninvoicedTotal: number,
  uninvoiced: UninvoicedEntry[] | undefined,
  uninvoicedByYear: Map<number, UninvoicedEntry>,
  selectedYear: string
) {
  if (!filteredInvoices.length && !uninvoicedTotal) return [];

  const byStatus = new Map<string, { count: number; revenue: number }>();

  for (const inv of filteredInvoices.filter(isCounted)) {
    const status = INVOICE_STATUS_LABELS[inv.status] ?? inv.status;
    const current = byStatus.get(status) ?? { count: 0, revenue: 0 };
    current.count += 1;
    current.revenue += inv.amountExclVat;
    byStatus.set(status, current);
  }

  if (uninvoicedTotal > 0) {
    const uninvoicedCount =
      selectedYear === 'all'
        ? (uninvoiced?.reduce((sum, e) => sum + e.entryCount, 0) ?? 0)
        : (uninvoicedByYear.get(parseInt(selectedYear))?.entryCount ?? 0);
    byStatus.set(NOT_INVOICED_LABEL, {
      count: uninvoicedCount,
      revenue: uninvoicedTotal,
    });
  }

  return Array.from(byStatus.entries())
    .map(([status, data]) => ({
      name: status,
      value: data.revenue,
      count: data.count,
    }))
    .sort((a, b) => b.value - a.value);
}

export function computeClientTypeBreakdown(filteredInvoices: Invoice[]) {
  if (!filteredInvoices.length) return [];

  const byType = new Map<string, { count: number; revenue: number }>();

  for (const inv of filteredInvoices.filter(isCounted)) {
    const clientType = inv.clientType ?? 'Unknown';
    const current = byType.get(clientType) ?? { count: 0, revenue: 0 };
    current.count += 1;
    current.revenue += inv.amountExclVat;
    byType.set(clientType, current);
  }

  return Array.from(byType.entries())
    .map(([clientType, data]) => ({
      name: clientType,
      value: data.revenue,
      count: data.count,
    }))
    .sort((a, b) => b.value - a.value);
}

// Revenue per period, with empty periods in the date range filled with 0
export function computePeriodBreakdown(filteredInvoices: Invoice[], groupBy: ChartGroupBy) {
  if (!filteredInvoices.some(isIssued)) return [];

  const byPeriod = new Map<string, number>();
  let minDate: Date | null = null;
  let maxDate: Date | null = null;

  for (const inv of filteredInvoices.filter(isIssued)) {
    if (inv.issueDate) {
      const date = new Date(inv.issueDate);
      if (!minDate || date < minDate) minDate = date;
      if (!maxDate || date > maxDate) maxDate = date;

      let key: string;
      if (groupBy === 'month') {
        key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      } else if (groupBy === 'quarter') {
        key = `${date.getFullYear()}-Q${quarterNumber(date)}`;
      } else {
        key = `${date.getFullYear()}`;
      }
      byPeriod.set(key, (byPeriod.get(key) ?? 0) + inv.amountExclVat);
    }
  }

  if (!minDate || !maxDate) return [];

  const periods: { period: string; revenue: number }[] = [];

  if (groupBy === 'month') {
    const current = new Date(minDate.getFullYear(), minDate.getMonth(), 1);
    const end = new Date(maxDate.getFullYear(), maxDate.getMonth(), 1);
    while (current <= end) {
      const key = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}`;
      periods.push({ period: key, revenue: byPeriod.get(key) ?? 0 });
      current.setMonth(current.getMonth() + 1);
    }
  } else if (groupBy === 'quarter') {
    const endQ = quarterNumber(maxDate);
    let year = minDate.getFullYear();
    let quarter = quarterNumber(minDate);
    while (year < maxDate.getFullYear() || (year === maxDate.getFullYear() && quarter <= endQ)) {
      const key = `${year}-Q${quarter}`;
      periods.push({ period: key, revenue: byPeriod.get(key) ?? 0 });
      quarter++;
      if (quarter > 4) {
        quarter = 1;
        year++;
      }
    }
  } else {
    for (let year = minDate.getFullYear(); year <= maxDate.getFullYear(); year++) {
      const key = `${year}`;
      periods.push({ period: key, revenue: byPeriod.get(key) ?? 0 });
    }
  }

  return periods;
}
