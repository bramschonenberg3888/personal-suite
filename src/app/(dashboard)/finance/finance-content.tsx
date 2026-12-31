'use client';

import { useState, useEffect } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RevenueDashboard } from '@/components/revenue/revenue-dashboard';
import { CostsDashboard } from '@/components/costs/costs-dashboard';
import { InvoicesDashboard } from '@/components/invoices/invoices-dashboard';
import { TargetTracking } from '@/components/revenue/target-tracking';
import { SimplicateSettings } from '@/components/simplicate/simplicate-settings';
import { SuppliersSettings } from '@/components/costs/suppliers-settings';
import { TimeEntriesList } from '@/components/revenue/time-entries-list';
import { BtwDashboard } from '@/components/finance/btw-dashboard';
import { DollarSign, Receipt, Settings, FileText } from 'lucide-react';
import { usePersistedState } from '@/hooks/use-persisted-state';

export function FinanceContent() {
  const [activeTab, setActiveTab] = usePersistedState('finance.activeTab', 'revenue');
  const [activeSubTab, setActiveSubTab] = usePersistedState(
    'finance.revenue.activeSubTab',
    'dashboard'
  );
  const [mounted, setMounted] = useState(false);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  return (
    <div className="space-y-6">
      <PageHeader title="Finance" description="Revenue, invoices and costs" />

      {!mounted ? (
        <div className="bg-muted h-10 w-full animate-pulse rounded-lg" />
      ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="w-full sm:w-fit">
            <TabsTrigger value="revenue" className="gap-2">
              <DollarSign aria-hidden="true" className="hidden h-4 w-4 sm:block" />
              Revenue
            </TabsTrigger>
            <TabsTrigger value="costs" className="gap-2">
              <Receipt aria-hidden="true" className="hidden h-4 w-4 sm:block" />
              Costs
            </TabsTrigger>
            <TabsTrigger value="btw" className="gap-2">
              <FileText aria-hidden="true" className="hidden h-4 w-4 sm:block" />
              BTW
            </TabsTrigger>
            <TabsTrigger value="settings" className="gap-2">
              <Settings aria-hidden="true" className="hidden h-4 w-4 sm:block" />
              Settings
            </TabsTrigger>
          </TabsList>

          <TabsContent value="revenue">
            <Tabs value={activeSubTab} onValueChange={setActiveSubTab} className="space-y-6">
              <TabsList variant="line" className="gap-2 sm:gap-4">
                <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
                <TabsTrigger value="targets">Targets</TabsTrigger>
                <TabsTrigger value="invoices">Invoices</TabsTrigger>
                <TabsTrigger value="simplicate">
                  Simplicate<span className="hidden sm:inline"> Sync</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="dashboard">
                <RevenueDashboard />
              </TabsContent>

              <TabsContent value="targets">
                <TargetTracking />
              </TabsContent>

              <TabsContent value="invoices">
                <InvoicesDashboard />
              </TabsContent>

              <TabsContent value="simplicate">
                <TimeEntriesList />
              </TabsContent>
            </Tabs>
          </TabsContent>

          <TabsContent value="costs">
            <CostsDashboard />
          </TabsContent>

          <TabsContent value="btw">
            <BtwDashboard />
          </TabsContent>

          <TabsContent value="settings">
            <div className="space-y-6">
              <SuppliersSettings />
              <SimplicateSettings />
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
