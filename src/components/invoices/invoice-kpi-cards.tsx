import { Receipt, Clock, FileText, TrendingUp, Calculator, Users } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { formatCurrencyShort } from './invoice-format';
import type { computeMetrics } from './invoice-calculations';

interface InvoiceKpiCardsProps {
  loading: boolean;
  metrics: ReturnType<typeof computeMetrics>;
}

export function InvoiceKpiCards({ loading, metrics }: InvoiceKpiCardsProps) {
  return loading ? (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
      {[...Array(6)].map((_, i) => (
        <Card key={i}>
          <CardContent>
            <div className="bg-muted h-16 animate-pulse rounded" />
          </CardContent>
        </Card>
      ))}
    </div>
  ) : (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
      <Card>
        <CardContent className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="bg-primary/10 rounded-full p-3">
            <TrendingUp className="text-primary h-5 w-5" />
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Total Revenue</p>
            <p className="text-lg font-semibold sm:text-xl">
              {formatCurrencyShort(metrics.totalRevenue)}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="rounded-full bg-success/10 p-3">
            <FileText className="h-5 w-5 text-success" />
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Paid</p>
            <p className="text-lg font-semibold sm:text-xl">
              {formatCurrencyShort(metrics.paidTotal)}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="rounded-full bg-warning/10 p-3">
            <Clock className="h-5 w-5 text-warning" />
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Outstanding</p>
            <p className="text-lg font-semibold sm:text-xl">
              {formatCurrencyShort(metrics.outstandingTotal)}
            </p>
            {metrics.overdueCount > 0 && (
              <p className="text-destructive text-xs">
                {metrics.overdueCount} overdue ({formatCurrencyShort(metrics.overdueTotal)})
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="rounded-full bg-destructive/10 p-3">
            <FileText className="h-5 w-5 text-destructive" />
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Not invoiced</p>
            <p className="text-lg font-semibold sm:text-xl">
              {formatCurrencyShort(metrics.uninvoicedTotal)}
            </p>
            {metrics.draftTotal > 0 && (
              <p className="text-muted-foreground text-xs">
                + {formatCurrencyShort(metrics.draftTotal)} in drafts
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="bg-muted rounded-full p-3">
            <Receipt className="text-muted-foreground h-5 w-5" />
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Invoices</p>
            <p className="text-lg font-semibold sm:text-xl">{metrics.invoiceCount}</p>
            <p className="text-muted-foreground text-xs">
              Avg: {formatCurrencyShort(metrics.avgInvoice)}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="rounded-full bg-info/10 p-3">
            <Calculator className="h-5 w-5 text-info" />
          </div>
          <div>
            <p className="text-muted-foreground text-xs">VAT on invoices</p>
            <p className="text-lg font-semibold sm:text-xl">
              {formatCurrencyShort(metrics.totalVat)}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="rounded-full bg-accent p-3">
            <Users className="h-5 w-5 text-accent-foreground" />
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Income tax reserve</p>
            <p className="text-lg font-semibold sm:text-xl">
              {formatCurrencyShort(metrics.totalIncomeTax)}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
