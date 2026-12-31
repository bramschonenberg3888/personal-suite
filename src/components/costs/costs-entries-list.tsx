'use client';

import { useState, useMemo, useCallback } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Loader2,
  Pencil,
  Receipt,
  Trash2,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useTRPC } from '@/trpc/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { costCategoryLabel, missingCostFields, vatSectionLabel } from '@/lib/finance/costs-shared';
import { CostDialog } from './cost-form';
import type { CostFilters, CostRow } from './types';

const formatDate = (date: Date | null) => {
  if (!date) return '-';
  return format(new Date(date), 'dd MMM yyyy');
};

const formatCurrency = (amount: number | null) => {
  if (amount === null || amount === undefined) return '-';
  return new Intl.NumberFormat('nl-NL', {
    style: 'currency',
    currency: 'EUR',
  }).format(amount);
};

function AttentionBadge({ cost }: { cost: CostRow }) {
  const missing = missingCostFields(cost);
  if (missing.length === 0) return null;
  return (
    <Badge variant="outline" className="text-warning border-warning/30 whitespace-normal">
      <AlertTriangle aria-hidden="true" className="shrink-0" /> Missing {missing.join(', ')}
    </Badge>
  );
}

function DeleteCostDialog({ cost, onClose }: { cost: CostRow; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const remove = useMutation(
    trpc.costs.entries.delete.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries(trpc.costs.pathFilter());
        onClose();
      },
    })
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this cost?</DialogTitle>
          <DialogDescription>
            {cost.name}, {formatDate(cost.invoiceDate)}, {formatCurrency(cost.amountExclVat)} excl.
            VAT. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        {remove.error && (
          <p role="alert" className="text-destructive text-sm">
            {remove.error.message}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} className="h-11 md:h-9">
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => remove.mutate({ id: cost.id })}
            disabled={remove.isPending}
            className="h-11 md:h-9"
          >
            {remove.isPending && <Loader2 className="animate-spin" />}
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CostsEntriesList({ filters }: { filters: CostFilters }) {
  const trpc = useTRPC();
  const [editing, setEditing] = useState<CostRow | null>(null);
  const [deleting, setDeleting] = useState<CostRow | null>(null);

  const [isExpanded, setIsExpanded] = useState(true);

  const { data: entries, isLoading } = useQuery(trpc.costs.entries.list.queryOptions(filters));

  // Group entries by year (newest first)
  const entriesByYear = useMemo(() => {
    if (!entries) return new Map<number, CostRow[]>();
    const grouped = new Map<number, CostRow[]>();
    for (const entry of entries) {
      const year =
        entry.year ?? (entry.invoiceDate ? new Date(entry.invoiceDate).getFullYear() : 0);
      const group = grouped.get(year);
      if (group) {
        group.push(entry);
      } else {
        grouped.set(year, [entry]);
      }
    }
    // Sort by year descending
    return new Map([...grouped.entries()].sort((a, b) => b[0] - a[0]));
  }, [entries]);

  const [collapsedYears, setCollapsedYears] = useState<Set<number>>(new Set());

  // Most recent year for default expansion
  const mostRecentYear = useMemo(() => {
    const years = [...entriesByYear.keys()];
    return years.length > 0 ? years[0] : null;
  }, [entriesByYear]);

  const toggleYearCollapse = useCallback((year: number) => {
    setCollapsedYears((prev) => {
      const next = new Set(prev);
      if (next.has(year)) {
        next.delete(year);
      } else {
        next.add(year);
      }
      return next;
    });
  }, []);

  const getYearTotals = useCallback((yearEntries: CostRow[]) => {
    const totalExclVat = yearEntries.reduce((sum, e) => sum + (e.amountExclVat ?? 0), 0);
    const totalVat = yearEntries.reduce((sum, e) => sum + (e.vat ?? 0), 0);
    return { totalExclVat, totalVat, totalInclVat: totalExclVat + totalVat };
  }, []);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  if (!entries || entries.length === 0) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-8 text-center text-sm">
          {filters.needsAttention ? 'Every cost is complete.' : 'No costs to show.'}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-4">
            <CardTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              Cost Entries
            </CardTitle>
            <Badge variant="secondary">{entries.length} entries</Badge>
          </div>
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={isExpanded ? 'Hide cost entries' : 'Show cost entries'}
            >
              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
          </CollapsibleTrigger>
        </CardHeader>

        <CollapsibleContent>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="hidden lg:table-cell">Date</TableHead>
                    <TableHead className="w-full">Supplier</TableHead>
                    <TableHead className="hidden lg:table-cell">Category</TableHead>
                    <TableHead className="hidden lg:table-cell">VAT treatment</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Excl. VAT</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">VAT</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">Incl. VAT</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                {[...entriesByYear.entries()].map(([year, yearEntries]) => {
                  // Most recent year expanded by default, others collapsed unless toggled.
                  // Costs that need attention are few, so those are all expanded.
                  const openByDefault = filters.needsAttention === true || year === mostRecentYear;
                  const isCollapsed = openByDefault === collapsedYears.has(year);
                  const totals = getYearTotals(yearEntries);

                  return (
                    <TableBody key={year}>
                      <TableRow
                        className="bg-muted/50 hover:bg-muted cursor-pointer"
                        onClick={() => toggleYearCollapse(year)}
                      >
                        <TableCell colSpan={8}>
                          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
                            <div className="flex items-center gap-3">
                              {isCollapsed ? (
                                <ChevronRight className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                              <span className="font-semibold">{year === 0 ? 'Unknown' : year}</span>
                              <span className="text-muted-foreground text-sm">
                                {yearEntries.length}{' '}
                                {yearEntries.length === 1 ? 'entry' : 'entries'}
                              </span>
                            </div>
                            <div className="text-muted-foreground flex flex-wrap gap-x-6 text-sm">
                              <span>Excl: {formatCurrency(totals.totalExclVat)}</span>
                              <span>VAT: {formatCurrency(totals.totalVat)}</span>
                              <span className="font-medium text-foreground">
                                Total: {formatCurrency(totals.totalInclVat)}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                      {!isCollapsed &&
                        yearEntries.map((entry) => (
                          <TableRow key={entry.id} data-testid="cost-row">
                            <TableCell className="hidden lg:table-cell">
                              {formatDate(entry.invoiceDate)}
                            </TableCell>
                            <TableCell className="w-full max-w-0 space-y-1 whitespace-normal">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="font-medium break-words">{entry.name}</p>
                                <span className="shrink-0 tabular-nums sm:hidden">
                                  {formatCurrency(entry.amountExclVat)}
                                </span>
                              </div>
                              <p className="text-muted-foreground text-xs break-words lg:hidden">
                                {[
                                  formatDate(entry.invoiceDate),
                                  entry.vatSection && vatSectionLabel(entry.vatSection),
                                  entry.category && costCategoryLabel(entry.category),
                                ]
                                  .filter(Boolean)
                                  .join(', ')}
                              </p>
                              {entry.description && (
                                <p
                                  className="text-muted-foreground line-clamp-2 text-sm break-words lg:line-clamp-1"
                                  title={entry.description}
                                >
                                  {entry.description}
                                </p>
                              )}
                              <AttentionBadge cost={entry} />
                            </TableCell>
                            <TableCell className="hidden lg:table-cell">
                              {entry.category ? costCategoryLabel(entry.category) : '-'}
                            </TableCell>
                            <TableCell className="hidden lg:table-cell">
                              {entry.vatSection ? (
                                <Badge variant="outline">{vatSectionLabel(entry.vatSection)}</Badge>
                              ) : (
                                <span className="text-muted-foreground">-</span>
                              )}
                            </TableCell>
                            <TableCell className="hidden text-right tabular-nums sm:table-cell">
                              {formatCurrency(entry.amountExclVat)}
                            </TableCell>
                            <TableCell className="hidden text-right tabular-nums lg:table-cell">
                              {formatCurrency(entry.vat)}
                            </TableCell>
                            <TableCell className="hidden text-right font-medium tabular-nums lg:table-cell">
                              {formatCurrency((entry.amountExclVat ?? 0) + (entry.vat ?? 0))}
                            </TableCell>
                            <TableCell className="px-0 md:px-2">
                              <div className="flex">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-11 md:size-9"
                                  aria-label={`Edit cost of ${entry.name}, ${formatDate(entry.invoiceDate)}`}
                                  onClick={() => setEditing(entry)}
                                >
                                  <Pencil />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-11 md:size-9"
                                  aria-label={`Delete cost of ${entry.name}, ${formatDate(entry.invoiceDate)}`}
                                  onClick={() => setDeleting(entry)}
                                >
                                  <Trash2 />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  );
                })}
              </Table>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>

      {editing && <CostDialog cost={editing} onClose={() => setEditing(null)} />}
      {deleting && <DeleteCostDialog cost={deleting} onClose={() => setDeleting(null)} />}
    </Card>
  );
}
