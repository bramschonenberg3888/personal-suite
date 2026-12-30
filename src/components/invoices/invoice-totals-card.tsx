import { Card, CardContent } from '@/components/ui/card';
import { formatCurrency } from './invoice-format';

interface Totals {
  amountExclVat: number;
  vatAmount: number;
  amountInclVat: number;
  taxReservation: number;
}

export function InvoiceTotalsCard({
  totals,
  vatPercent,
  className,
}: {
  totals: Totals;
  vatPercent: number;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardContent className="space-y-1 text-sm">
        <Row label="Amount (excl. VAT)" value={formatCurrency(totals.amountExclVat)} />
        <Row label={`VAT (${vatPercent}%)`} value={formatCurrency(totals.vatAmount)} />
        <Row label="Amount (incl. VAT)" value={formatCurrency(totals.amountInclVat)} strong />
        <Row
          label="Income tax reserve (estimate)"
          value={formatCurrency(totals.taxReservation)}
          muted
        />
      </CardContent>
    </Card>
  );
}

function Row({
  label,
  value,
  strong,
  muted,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 ${strong ? 'border-t pt-2 text-base font-semibold' : ''} ${muted ? 'text-muted-foreground' : ''}`}
    >
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
