import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { INVOICE_STATUS_LABELS } from './invoice-format';

const STYLES: Record<string, string> = {
  draft: 'border-border bg-muted text-muted-foreground',
  sent: 'border-warning/30 bg-warning/10 text-warning',
  paid: 'border-success/30 bg-success/10 text-success',
  void: 'border-border text-muted-foreground line-through',
};

export function InvoiceStatusBadge({
  status,
  overdue = false,
}: {
  status: string;
  overdue?: boolean;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge variant="outline" className={cn(STYLES[status])}>
        {INVOICE_STATUS_LABELS[status] ?? status}
      </Badge>
      {overdue && (
        <Badge
          variant="outline"
          className="border-destructive/30 bg-destructive/10 text-destructive"
        >
          Overdue
        </Badge>
      )}
    </span>
  );
}
