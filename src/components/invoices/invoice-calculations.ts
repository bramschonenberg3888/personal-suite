import { getWeek } from 'date-fns';
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@/trpc/routers/_app';
import { VAT_RATE, quarterNumber, quarterOf } from '@/lib/finance/vat';
import type { ChartGroupBy } from './invoice-format';

type Entries = inferRouterOutputs<AppRouter>['revenue']['entries'];
export type Invoice = Entries['byInvoice'][number];
export type UninvoicedEntry = Entries['uninvoiced'][number];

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
    if (inv.invoiceDate) {
      const date = new Date(inv.invoiceDate);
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

export function filterAndSortInvoices(invoices: Invoice[] | undefined, selected: DateSelection) {
  if (!invoices) return [];

  return invoices
    .filter((inv) => {
      if (!inv.invoiceDate) return selected.year === 'all';
      const date = new Date(inv.invoiceDate);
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
      const dateA = a.invoiceDate ? new Date(a.invoiceDate).getTime() : 0;
      const dateB = b.invoiceDate ? new Date(b.invoiceDate).getTime() : 0;
      if (dateA !== dateB) return dateB - dateA;
      return (b.invoiceNumber ?? '').localeCompare(a.invoiceNumber ?? '');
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
    const year = inv.invoiceDate ? new Date(inv.invoiceDate).getFullYear() : 0;
    const existing = groups.get(year) ?? [];
    existing.push(inv);
    groups.set(year, existing);
  }

  // Ensure years with only uninvoiced entries also appear
  if (selectedStatus === 'all' || selectedStatus === 'niet gefactureerd') {
    for (const [year] of uninvoicedByYear) {
      if (!groups.has(year)) {
        groups.set(year, []);
      }
    }
  }

  return Array.from(groups.entries()).sort(([a], [b]) => b - a);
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
  if (!filteredInvoices.length && !uninvoicedTotal) {
    return {
      totalRevenue: 0,
      paidTotal: 0,
      outstandingTotal: 0,
      uninvoicedTotal: 0,
      invoiceCount: 0,
      avgInvoice: 0,
      totalVat: 0,
      totalIncomeTax: 0,
    };
  }

  const totalRevenue =
    filteredInvoices.reduce((sum, inv) => sum + inv.revenue, 0) + uninvoicedTotal;
  const paidTotal = filteredInvoices
    .filter((inv) => inv.invoiceStatus?.toLowerCase() === 'betaald')
    .reduce((sum, inv) => sum + inv.revenue, 0);
  const outstandingTotal = filteredInvoices
    .filter((inv) => inv.invoiceStatus?.toLowerCase() === 'gefactureerd')
    .reduce((sum, inv) => sum + inv.revenue, 0);
  const invoiceCount = filteredInvoices.length;
  const avgInvoice = invoiceCount > 0 ? totalRevenue / invoiceCount : 0;
  const totalVat = totalRevenue * VAT_RATE;
  const totalIncomeTax = filteredInvoices.reduce((sum, inv) => sum + inv.taxReservation, 0);

  return {
    totalRevenue,
    paidTotal,
    outstandingTotal,
    uninvoicedTotal,
    invoiceCount,
    avgInvoice,
    totalVat,
    totalIncomeTax,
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

  for (const inv of filteredInvoices) {
    const status = inv.invoiceStatus ?? 'Unknown';
    const current = byStatus.get(status) ?? { count: 0, revenue: 0 };
    current.count += 1;
    current.revenue += inv.revenue;
    byStatus.set(status, current);
  }

  if (uninvoicedTotal > 0) {
    const uninvoicedCount =
      selectedYear === 'all'
        ? (uninvoiced?.reduce((sum, e) => sum + e.entryCount, 0) ?? 0)
        : (uninvoicedByYear.get(parseInt(selectedYear))?.entryCount ?? 0);
    byStatus.set('Niet gefactureerd', {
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

  for (const inv of filteredInvoices) {
    const clientType = inv.clientType ?? 'Unknown';
    const current = byType.get(clientType) ?? { count: 0, revenue: 0 };
    current.count += 1;
    current.revenue += inv.revenue;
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
  if (!filteredInvoices.length) return [];

  const byPeriod = new Map<string, number>();
  let minDate: Date | null = null;
  let maxDate: Date | null = null;

  for (const inv of filteredInvoices) {
    if (inv.invoiceDate) {
      const date = new Date(inv.invoiceDate);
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
      byPeriod.set(key, (byPeriod.get(key) ?? 0) + inv.revenue);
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
