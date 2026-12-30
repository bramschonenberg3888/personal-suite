'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  FileText,
  Lock,
  Pencil,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { formatDuration } from '@/lib/finance/duration';
import { isFullySynced, isPushFailed } from '@/lib/finance/simplicate-status';
import { formatDayLabel, groupByWeekAndDay } from './hours-utils';
import type { RecentEntry } from './types';

interface EntryListProps {
  entries: RecentEntry[];
  onEdit: (_entry: RecentEntry) => void;
  onDelete: (_entry: RecentEntry) => void;
}

function formatTotals(minutes: number, kilometers: number) {
  const parts: string[] = [];
  if (minutes > 0) parts.push(`${formatDuration(minutes)} h`);
  if (kilometers > 0) parts.push(`${Math.round(kilometers * 10) / 10} km`);
  return parts.join(' · ') || '0:00 h';
}

function SimplicateStatus({ entry }: { entry: RecentEntry }) {
  if (isFullySynced(entry)) {
    return (
      <Badge variant="outline" className="text-success border-success/30">
        <CheckCircle2 aria-hidden="true" /> In Simplicate
      </Badge>
    );
  }
  if (isPushFailed(entry)) {
    return (
      <Badge variant="outline" className="text-destructive border-destructive/30">
        <XCircle aria-hidden="true" /> Push failed
      </Badge>
    );
  }
  if (!entry.service?.simplicateProjectId) {
    return (
      <Badge variant="outline" className="text-warning border-warning/30">
        <AlertTriangle aria-hidden="true" /> No Simplicate mapping
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      <CircleDashed aria-hidden="true" /> Not pushed
    </Badge>
  );
}

function InvoiceBadge({ entry }: { entry: RecentEntry }) {
  if (!entry.invoiceId) return null;
  const label = entry.invoice?.number ? `Invoice ${entry.invoice.number}` : 'On a draft invoice';
  return (
    <Badge asChild variant="outline">
      <Link href={`/finance/invoices/${entry.invoiceId}`}>
        <FileText aria-hidden="true" /> {label}
      </Link>
    </Badge>
  );
}

export function EntryList({ entries, onEdit, onDelete }: EntryListProps) {
  const weeks = groupByWeekAndDay(entries);

  if (weeks.length === 0) {
    return <p className="text-muted-foreground text-sm">No entries in the last two weeks yet.</p>;
  }

  return (
    <div className="space-y-6">
      {weeks.map((week) => (
        <section key={week.key} aria-label={`Week ${week.week}`} className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">Week {week.week}</h2>
            <span className="text-muted-foreground text-sm tabular-nums">
              {formatTotals(week.minutes, week.kilometers)}
            </span>
          </div>

          {week.days.map((day) => (
            <Card key={day.key} className="gap-0 py-0">
              <div className="bg-muted/40 flex items-baseline justify-between rounded-t-xl border-b px-4 py-2">
                <h3 className="text-sm font-medium">{formatDayLabel(day.key)}</h3>
                <span className="text-muted-foreground text-sm tabular-nums">
                  {formatTotals(day.minutes, day.kilometers)}
                </span>
              </div>
              <CardContent className="divide-y px-0">
                {day.entries.map((entry) => (
                  <div
                    key={entry.id}
                    data-testid="entry-row"
                    className="flex items-start gap-3 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-medium tabular-nums">
                          {entry.minutes ? formatDuration(entry.minutes) : `${entry.kilometers} km`}
                        </span>
                        <span className="truncate text-sm">
                          {entry.client ?? 'No client'}
                          {entry.service ? ` · ${entry.service.name}` : ''}
                        </span>
                      </div>
                      {entry.description && (
                        <p className="text-muted-foreground text-sm break-words">
                          {entry.description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        {entry.minutes && entry.kilometers ? (
                          <span className="text-muted-foreground text-xs">
                            + {entry.kilometers} km
                          </span>
                        ) : null}
                        {!entry.billable && <Badge variant="secondary">Not billable</Badge>}
                        <InvoiceBadge entry={entry} />
                        <SimplicateStatus entry={entry} />
                      </div>
                    </div>
                    <div className="flex shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 md:size-9"
                        disabled={entry.id.startsWith('pending-') || !!entry.invoiceId}
                        onClick={() => onEdit(entry)}
                        aria-label={`Edit entry of ${formatDayLabel(day.key)}`}
                        title={entry.invoiceId ? 'On an invoice, so it is locked' : undefined}
                      >
                        {entry.invoiceId ? <Lock /> : <Pencil />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 md:size-9"
                        disabled={entry.id.startsWith('pending-') || !!entry.invoiceId}
                        onClick={() => onDelete(entry)}
                        aria-label={`Delete entry of ${formatDayLabel(day.key)}`}
                        title={entry.invoiceId ? 'On an invoice, so it is locked' : undefined}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </section>
      ))}
    </div>
  );
}
