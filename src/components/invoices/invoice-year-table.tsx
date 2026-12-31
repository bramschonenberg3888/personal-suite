import Link from 'next/link';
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
import {
  NOT_INVOICED_LABEL,
  formatCurrency,
  formatCurrencyShort,
  formatDate,
} from './invoice-format';
import { InvoiceStatusBadge } from './invoice-status-badge';
import { NOT_INVOICED, type Invoice, type UninvoicedEntry } from './invoice-calculations';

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
    (selectedStatus === 'all' || selectedStatus === NOT_INVOICED);
  // Void invoices are listed but count for nothing; drafts are not declared yet
  const issued = yearInvoices.filter((inv) => inv.status === 'sent' || inv.status === 'paid');
  const yearRevenue = issued.reduce((sum, inv) => sum + inv.amountExclVat, 0);
  const yearVat = issued.reduce((sum, inv) => sum + inv.vatAmount, 0);
  const yearIncomeTax = issued.reduce((sum, inv) => sum + inv.taxReservation, 0);

  return (
    <Card key={year}>
      <CardContent>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <h3 className="text-lg font-semibold">{year || 'Drafts'}</h3>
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
              <TableHead className="hidden md:table-cell">Client</TableHead>
              <TableHead className="hidden md:table-cell">Invoice Date</TableHead>
              <TableHead className="hidden md:table-cell">Due</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">
                Amount<span className="hidden md:inline"> (excl. VAT)</span>
              </TableHead>
              <TableHead className="hidden text-right md:table-cell">VAT</TableHead>
              <TableHead className="hidden text-right md:table-cell">Amount (incl. VAT)</TableHead>
              <TableHead className="hidden text-right md:table-cell">Reserve</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {yearInvoices.map((invoice) => (
              <TableRow
                key={invoice.id}
                className={invoice.status === 'void' ? 'text-muted-foreground' : undefined}
              >
                <TableCell className="relative font-medium">
                  <Link
                    href={`/finance/invoices/${invoice.id}`}
                    className="underline-offset-4 after:absolute after:inset-0 hover:underline"
                  >
                    {invoice.number ?? 'Draft'}
                  </Link>
                  <span className="text-muted-foreground block text-xs font-normal md:hidden">
                    {invoice.clientName}
                  </span>
                </TableCell>
                <TableCell className="hidden md:table-cell">{invoice.clientName}</TableCell>
                <TableCell className="hidden md:table-cell">
                  {formatDate(invoice.issueDate)}
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {formatDate(invoice.dueDate)}
                </TableCell>
                <TableCell>
                  <InvoiceStatusBadge status={invoice.status} overdue={invoice.overdue} />
                </TableCell>
                <TableCell className="text-right">
                  {formatCurrency(invoice.amountExclVat)}
                </TableCell>
                <TableCell className="hidden text-right md:table-cell">
                  {formatCurrency(invoice.vatAmount)}
                </TableCell>
                <TableCell className="hidden text-right md:table-cell">
                  {formatCurrency(invoice.amountInclVat)}
                </TableCell>
                <TableCell className="hidden text-right md:table-cell">
                  {formatCurrency(invoice.taxReservation)}
                </TableCell>
              </TableRow>
            ))}
            {showUninvoiced && (
              <TableRow className="text-muted-foreground">
                <TableCell className="font-medium italic">
                  {uninvoicedForYear.entryCount} entries
                </TableCell>
                <TableCell className="hidden md:table-cell">-</TableCell>
                <TableCell className="hidden md:table-cell">-</TableCell>
                <TableCell className="hidden md:table-cell">-</TableCell>
                <TableCell>
                  <Badge variant="outline" className="border-border bg-muted text-muted-foreground">
                    {NOT_INVOICED_LABEL}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  {formatCurrency(uninvoicedForYear.revenue)}
                </TableCell>
                <TableCell className="hidden text-right md:table-cell">
                  {formatCurrency(uninvoicedForYear.revenue * VAT_RATE)}
                </TableCell>
                <TableCell className="hidden text-right md:table-cell">
                  {formatCurrency(uninvoicedForYear.revenue * (1 + VAT_RATE))}
                </TableCell>
                <TableCell className="hidden text-right md:table-cell">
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
