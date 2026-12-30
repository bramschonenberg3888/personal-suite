'use client';

import type { ReactNode } from 'react';
import { formatDuration } from '@/lib/finance/duration';
import { cn } from '@/lib/utils';
import { formatCurrency, formatWorkDate } from './invoice-format';

export interface InvoiceEntryRow {
  id: string;
  startTime: Date | null;
  description: string | null;
  minutes: number | null;
  kilometers: number | null;
  revenue: number | null;
  service?: { name: string } | null;
}

function quantity(entry: InvoiceEntryRow) {
  const parts: string[] = [];
  if (entry.minutes) parts.push(`${formatDuration(entry.minutes)} h`);
  if (entry.kilometers) parts.push(`${Math.round(entry.kilometers * 10) / 10} km`);
  return parts.join(' + ') || '-';
}

function EntryText({ entry }: { entry: InvoiceEntryRow }) {
  return (
    <>
      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm font-medium">
          {formatWorkDate(entry.startTime)}
          <span className="text-muted-foreground ml-2 font-normal tabular-nums">
            {quantity(entry)}
          </span>
        </span>
        <span className="text-sm font-medium tabular-nums">
          {formatCurrency(entry.revenue ?? 0)}
        </span>
      </span>
      {(entry.description || entry.service) && (
        <span className="text-muted-foreground block text-sm break-words">
          {[entry.service?.name, entry.description].filter(Boolean).join(' · ')}
        </span>
      )}
    </>
  );
}

interface SelectableProps {
  entries: InvoiceEntryRow[];
  isSelected: (_id: string) => boolean;
  onToggle: (_id: string) => void;
  label: string;
}

// A stacked list (no wide table) with a big touch target per row
export function SelectableEntryList({ entries, isSelected, onToggle, label }: SelectableProps) {
  return (
    <ul aria-label={label} className="divide-y rounded-lg border">
      {entries.map((entry) => (
        <li key={entry.id}>
          <label
            data-testid="invoice-entry-row"
            className={cn(
              'hover:bg-muted/40 flex min-h-14 cursor-pointer items-start gap-3 px-4 py-3',
              !isSelected(entry.id) && 'text-muted-foreground'
            )}
          >
            <input
              type="checkbox"
              className="accent-primary mt-0.5 size-5 shrink-0"
              checked={isSelected(entry.id)}
              onChange={() => onToggle(entry.id)}
              aria-label={`${formatWorkDate(entry.startTime)} ${entry.description ?? ''}`.trim()}
            />
            <span className="min-w-0 flex-1 space-y-0.5">
              <EntryText entry={entry} />
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

export function ReadOnlyEntryList({
  entries,
  action,
}: {
  entries: InvoiceEntryRow[];
  action?: (_entry: InvoiceEntryRow) => ReactNode;
}) {
  return (
    <ul aria-label="Entries on this invoice" className="divide-y rounded-lg border">
      {entries.map((entry) => (
        <li
          key={entry.id}
          data-testid="invoice-entry-row"
          className="flex min-h-14 items-start gap-3 px-4 py-3"
        >
          <span className="min-w-0 flex-1 space-y-0.5">
            <EntryText entry={entry} />
          </span>
          {action?.(entry)}
        </li>
      ))}
    </ul>
  );
}
