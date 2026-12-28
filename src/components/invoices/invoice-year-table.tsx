import { TrendingUp, Calculator, Users } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { VAT_RATE } from '@/lib/finance/vat';
import { STATUS_COLORS, formatCurrency, formatCurrencyShort, formatDate } from './invoice-format';
import type { Invoice, UninvoicedEntry } from './invoice-calculations';

interface InvoiceYearTableProps {
  year: number;
  yearInvoices: Invoice[];
  uninvoicedForYear: UninvoicedEntry | undefined;
  selectedStatus: string;
}

export function InvoiceYearTable({
  year,
  yearInvoices,
  uninvoicedForYear,
  selectedStatus,
}: InvoiceYearTableProps) {
  const showUninvoiced =
    uninvoicedForYear &&
    uninvoicedForYear.revenue > 0 &&
    (selectedStatus === 'all' || selectedStatus === 'niet gefactureerd');
  const yearRevenue = yearInvoices.reduce((sum, inv) => sum + inv.revenue, 0);
  const yearVat = yearRevenue * VAT_RATE;
  const yearIncomeTax = yearInvoices.reduce((sum, inv) => sum + inv.taxReservation, 0);

  return (
    <Card key={year}>
      <CardContent className="pt-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <h3 className="text-lg font-semibold">{year || 'No Date'}</h3>
          <div className="flex flex-wrap items-center gap-6 text-sm">
            <span className="text-muted-foreground">
              {yearInvoices.length} invoice{yearInvoices.length !== 1 ? 's' : ''}
            </span>
            <div className="flex items-center gap-1.5">
              <TrendingUp className="text-primary h-4 w-4" />
              <span className="font-medium">{formatCurrencyShort(yearRevenue)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calculator className="h-4 w-4 text-info" />
              <span className="text-muted-foreground">VAT</span>
              <span className="font-medium">{formatCurrencyShort(yearVat)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Users className="h-4 w-4 text-accent-foreground" />
              <span className="text-muted-foreground">Tax</span>
              <span className="font-medium">{formatCurrencyShort(yearIncomeTax)}</span>
            </div>
          </div>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice #</TableHead>
              <TableHead>Invoice Date</TableHead>
              <TableHead>Client Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Amount (excl. VAT)</TableHead>
              <TableHead className="text-right">VAT</TableHead>
              <TableHead className="text-right">Amount (incl. VAT)</TableHead>
              <TableHead className="text-right">Income Tax</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {yearInvoices.map((invoice) => {
              const vat = invoice.revenue * VAT_RATE;
              return (
                <TableRow key={invoice.invoiceNumber}>
                  <TableCell className="font-medium">{invoice.invoiceNumber}</TableCell>
                  <TableCell>{formatDate(invoice.invoiceDate)}</TableCell>
                  <TableCell>{invoice.clientType ?? '-'}</TableCell>
                  <TableCell>
                    {invoice.invoiceStatus ? (
                      <Badge
                        variant="outline"
                        style={{
                          borderColor:
                            STATUS_COLORS[invoice.invoiceStatus.toLowerCase()] ??
                            STATUS_COLORS.default,
                          backgroundColor: `${STATUS_COLORS[invoice.invoiceStatus.toLowerCase()] ?? STATUS_COLORS.default}20`,
                          color:
                            STATUS_COLORS[invoice.invoiceStatus.toLowerCase()] ??
                            STATUS_COLORS.default,
                        }}
                      >
                        {invoice.invoiceStatus}
                      </Badge>
                    ) : (
                      '-'
                    )}
                  </TableCell>
                  <TableCell className="text-right">{formatCurrency(invoice.revenue)}</TableCell>
                  <TableCell className="text-right">{formatCurrency(vat)}</TableCell>
                  <TableCell className="text-right">
                    {formatCurrency(invoice.revenue + vat)}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatCurrency(invoice.taxReservation)}
                  </TableCell>
                </TableRow>
              );
            })}
            {showUninvoiced && (
              <TableRow className="text-muted-foreground">
                <TableCell className="font-medium italic">
                  {uninvoicedForYear.entryCount} entries
                </TableCell>
                <TableCell>-</TableCell>
                <TableCell>-</TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    style={{
                      borderColor: STATUS_COLORS.default,
                      backgroundColor: `${STATUS_COLORS.default}20`,
                      color: STATUS_COLORS.default,
                    }}
                  >
                    Niet gefactureerd
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  {formatCurrency(uninvoicedForYear.revenue)}
                </TableCell>
                <TableCell className="text-right">
                  {formatCurrency(uninvoicedForYear.revenue * VAT_RATE)}
                </TableCell>
                <TableCell className="text-right">
                  {formatCurrency(uninvoicedForYear.revenue * (1 + VAT_RATE))}
                </TableCell>
                <TableCell className="text-right">
                  {formatCurrency(uninvoicedForYear.taxReservation)}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
