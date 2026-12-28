'use client';

import { useMemo } from 'react';
import { RefreshCw, Loader2, AlertCircle, Database } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useTRPC } from '@/trpc/client';
import { useQueryClient, useQuery, useMutation } from '@tanstack/react-query';
import { usePersistedState } from '@/hooks/use-persisted-state';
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

  const queryClient = useQueryClient();
  const { data: connection, isLoading: connectionLoading } = useQuery(
    trpc.revenue.connection.get.queryOptions()
  );

  const { data: filterOptions } = useQuery(
    trpc.revenue.entries.invoiceFilterOptions.queryOptions(undefined, {
      enabled: !!connection,
    })
  );

  const { data: invoices, isLoading: invoicesLoading } = useQuery(
    trpc.revenue.entries.byInvoice.queryOptions(
      {
        statuses: selectedStatus !== 'all' ? [selectedStatus] : undefined,
        clientTypes: selectedClientType !== 'all' ? [selectedClientType] : undefined,
      },
      { enabled: !!connection }
    )
  );

  const { data: uninvoiced } = useQuery(
    trpc.revenue.entries.uninvoiced.queryOptions(undefined, {
      enabled: !!connection,
    })
  );

  const syncMutation = useMutation(
    trpc.revenue.sync.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries(trpc.revenue.entries.pathFilter());
        queryClient.invalidateQueries(trpc.revenue.connection.pathFilter());
      },
    })
  );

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
    () => groupInvoicesByYear(filteredInvoices, uninvoicedByYear, selectedStatus),
    [filteredInvoices, uninvoicedByYear, selectedStatus]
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

  const handleSync = () => {
    syncMutation.mutate(undefined, {
      onError: (error) => {
        if (error.data?.code === 'CONFLICT' && window.confirm(`${error.message}\n\nSync anyway?`)) {
          syncMutation.mutate({ force: true });
        }
      },
    });
  };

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
    selectedStatus !== 'all' ||
    selectedClientType !== 'all';

  // No connection configured
  if (!connectionLoading && !connection?.revenueDatabaseId) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <div className="bg-muted rounded-full p-4">
          <Database className="text-muted-foreground h-8 w-8" />
        </div>
        <h2 className="mt-4 text-xl font-semibold">Connect Your Notion Database</h2>
        <p className="text-muted-foreground mt-2 max-w-sm text-center">
          To view invoices, connect your Notion time tracking database in the Settings tab.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold">Invoice Overview</h2>
          {connection?.revenueLastSyncAt && (
            <p className="text-muted-foreground mt-1 text-sm">
              Last synced:{' '}
              {new Intl.DateTimeFormat('nl-NL', {
                dateStyle: 'medium',
                timeStyle: 'short',
              }).format(new Date(connection.revenueLastSyncAt))}
            </p>
          )}
        </div>
        <Button onClick={handleSync} disabled={syncMutation.isPending}>
          {syncMutation.isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Syncing...
            </>
          ) : (
            <>
              <RefreshCw className="mr-2 h-4 w-4" />
              Sync Now
            </>
          )}
        </Button>
      </div>

      {syncMutation.error && (
        <Card className="border-destructive/30 bg-destructive/10">
          <CardContent className="flex items-center gap-2 py-3">
            <AlertCircle className="h-5 w-5 text-destructive" />
            <span className="text-destructive">{syncMutation.error.message}</span>
          </CardContent>
        </Card>
      )}

      <InvoiceFilters
        selectedYear={selectedYear}
        setSelectedYear={setSelectedYear}
        selectedQuarter={selectedQuarter}
        setSelectedQuarter={setSelectedQuarter}
        selectedMonth={selectedMonth}
        setSelectedMonth={setSelectedMonth}
        selectedWeek={selectedWeek}
        setSelectedWeek={setSelectedWeek}
        selectedStatus={selectedStatus}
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
              No invoices found. Make sure your Notion database has entries with invoice numbers.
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
            selectedStatus={selectedStatus}
          />
        ))
      )}
    </div>
  );
}
