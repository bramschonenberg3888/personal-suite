'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { Loader2, Plus } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useTRPC } from '@/trpc/client';
import { useQuery } from '@tanstack/react-query';
import { usePersistedState } from '@/hooks/use-persisted-state';
import { INVOICE_STATUSES } from '@/lib/finance/invoice-shared';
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
} from './invoice-calculations';
import {
  ClientTypeBreakdownCard,
  RevenueOverTimeChart,
  StatusBreakdownCard,
} from './invoice-charts';
import { InvoiceFilters } from './invoice-filters';
import type { ChartGroupBy, ChartType } from './invoice-format';
import { InvoiceKpiCards } from './invoice-kpi-cards';
import { InvoiceYearTable } from './invoice-year-table';

export function InvoicesDashboard() {
  const trpc = useTRPC();

  const [selectedYear, setSelectedYear] = usePersistedState('finance.invoices.selectedYear', 'all');
  const [selectedQuarter, setSelectedQuarter] = usePersistedState(
    'finance.invoices.selectedQuarter',
    'all'
  );
  const [selectedMonth, setSelectedMonth] = usePersistedState(
    'finance.invoices.selectedMonth',
    'all'
  );
  const [selectedWeek, setSelectedWeek] = usePersistedState('finance.invoices.selectedWeek', 'all');
  const [selectedStatus, setSelectedStatus] = usePersistedState(
    'finance.invoices.selectedStatus',
    'all'
  );
  const [selectedClientType, setSelectedClientType] = usePersistedState(
    'finance.invoices.selectedClientType',
    'all'
  );
  const [chartType, setChartType] = usePersistedState<ChartType>(
    'finance.invoices.chartType',
    'bar'
  );
  const [chartGroupBy, setChartGroupBy] = usePersistedState<ChartGroupBy>(
    'finance.invoices.chartGroupBy',
    'month'
  );

  // A status saved by an older version of this page may no longer exist
  const status =
    selectedStatus === 'all' ||
    selectedStatus === NOT_INVOICED ||
    (INVOICE_STATUSES as readonly string[]).includes(selectedStatus)
      ? selectedStatus
      : 'all';

  const { data: clientTypeOptions } = useQuery(trpc.invoices.filterOptions.queryOptions());
  const filterOptions = useMemo(
    () => ({ statuses: [...INVOICE_STATUSES], clientTypes: clientTypeOptions?.clientTypes ?? [] }),
    [clientTypeOptions]
  );

  const { data: fetchedInvoices, isLoading: invoicesLoading } = useQuery(
    trpc.invoices.list.queryOptions({
      statuses:
        status !== 'all' && status !== NOT_INVOICED
          ? [status as (typeof INVOICE_STATUSES)[number]]
          : undefined,
      clientTypes: selectedClientType !== 'all' ? [selectedClientType] : undefined,
    })
  );
  const invoices = useMemo(
    () => (status === NOT_INVOICED ? [] : fetchedInvoices),
    [status, fetchedInvoices]
  );

  const { data: uninvoiced } = useQuery(trpc.revenue.entries.uninvoiced.queryOptions());

  const dateFilters = useMemo(() => deriveDateFilters(invoices), [invoices]);

  const filteredInvoices = useMemo(
    () =>
      filterAndSortInvoices(invoices, {
        year: selectedYear,
        quarter: selectedQuarter,
        month: selectedMonth,
        week: selectedWeek,
      }),
    [invoices, selectedYear, selectedQuarter, selectedMonth, selectedWeek]
  );

  const uninvoicedByYear = useMemo(() => mapUninvoicedByYear(uninvoiced), [uninvoiced]);

  const groupedByYear = useMemo(
    () => groupInvoicesByYear(filteredInvoices, uninvoicedByYear, status),
    [filteredInvoices, uninvoicedByYear, status]
  );

  const filteredUninvoicedTotal = useMemo(
    () => uninvoicedTotalFor(uninvoiced, uninvoicedByYear, selectedYear),
    [uninvoiced, uninvoicedByYear, selectedYear]
  );

  const metrics = useMemo(
    () => computeMetrics(filteredInvoices, filteredUninvoicedTotal),
    [filteredInvoices, filteredUninvoicedTotal]
  );

  const statusBreakdown = useMemo(
    () =>
      computeStatusBreakdown(
        filteredInvoices,
        filteredUninvoicedTotal,
        uninvoiced,
        uninvoicedByYear,
        selectedYear
      ),
    [filteredInvoices, filteredUninvoicedTotal, uninvoiced, uninvoicedByYear, selectedYear]
  );

  const clientTypeBreakdown = useMemo(
    () => computeClientTypeBreakdown(filteredInvoices),
    [filteredInvoices]
  );

  const periodBreakdown = useMemo(
    () => computePeriodBreakdown(filteredInvoices, chartGroupBy),
    [filteredInvoices, chartGroupBy]
  );

  const clearFilters = () => {
    setSelectedYear('all');
    setSelectedQuarter('all');
    setSelectedMonth('all');
    setSelectedWeek('all');
    setSelectedStatus('all');
    setSelectedClientType('all');
  };

  const hasFilters =
    selectedYear !== 'all' ||
    selectedQuarter !== 'all' ||
    selectedMonth !== 'all' ||
    selectedWeek !== 'all' ||
    status !== 'all' ||
    selectedClientType !== 'all';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Invoice Overview</h2>
        <Button asChild>
          <Link href="/finance/invoices/new">
            <Plus className="mr-2 h-4 w-4" />
            New invoice
          </Link>
        </Button>
      </div>

      <InvoiceFilters
        selectedYear={selectedYear}
        setSelectedYear={setSelectedYear}
        selectedQuarter={selectedQuarter}
        setSelectedQuarter={setSelectedQuarter}
        selectedMonth={selectedMonth}
        setSelectedMonth={setSelectedMonth}
        selectedWeek={selectedWeek}
        setSelectedWeek={setSelectedWeek}
        selectedStatus={status}
        setSelectedStatus={setSelectedStatus}
        selectedClientType={selectedClientType}
        setSelectedClientType={setSelectedClientType}
        dateFilters={dateFilters}
        filterOptions={filterOptions}
        hasFilters={hasFilters}
        clearFilters={clearFilters}
      />

      <InvoiceKpiCards loading={invoicesLoading} metrics={metrics} />

      {!invoicesLoading && filteredInvoices.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          {periodBreakdown.length > 0 && (
            <RevenueOverTimeChart
              data={periodBreakdown}
              chartType={chartType}
              setChartType={setChartType}
              chartGroupBy={chartGroupBy}
              setChartGroupBy={setChartGroupBy}
            />
          )}
          {statusBreakdown.length > 0 && <StatusBreakdownCard data={statusBreakdown} />}
          {clientTypeBreakdown.length > 0 && <ClientTypeBreakdownCard data={clientTypeBreakdown} />}
        </div>
      )}

      {invoicesLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="text-muted-foreground h-8 w-8 animate-spin" />
        </div>
      ) : filteredInvoices.length === 0 ? (
        <Card>
          <CardContent className="py-12">
            <div className="text-muted-foreground text-center">
              No invoices yet. Create one from your uninvoiced hours with the New invoice button.
            </div>
          </CardContent>
        </Card>
      ) : (
        groupedByYear.map(([year, yearInvoices]) => (
          <InvoiceYearTable
            key={year}
            year={year}
            yearInvoices={yearInvoices}
            uninvoicedForYear={uninvoicedByYear.get(year)}
            selectedStatus={status}
          />
        ))
      )}
    </div>
  );
}
