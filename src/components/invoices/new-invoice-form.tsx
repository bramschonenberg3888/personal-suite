'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { previewTotals } from '@/lib/finance/invoice-shared';
import { useTRPC } from '@/trpc/client';
import { SelectableEntryList } from './invoice-entry-list';
import { InvoiceTotalsCard } from './invoice-totals-card';
import { formatVatPercent, parseVatPercent } from './vat-percent';

const touchField = 'h-11 md:h-9';

export function NewInvoiceForm() {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [clientId, setClientId] = useState('');
  // Everything is selected until you untick it, so entries that load later are selected too
  const [deselected, setDeselected] = useState<Set<string>>(new Set());
  const [vatText, setVatText] = useState('21');

  const { data: clients } = useQuery(trpc.hours.clients.list.queryOptions());
  const { data: entries, isLoading: entriesLoading } = useQuery(
    trpc.invoices.uninvoiced.queryOptions({ clientId }, { enabled: !!clientId })
  );

  const vatRate = parseVatPercent(vatText);
  const selected = useMemo(
    () => (entries ?? []).filter((e) => !deselected.has(e.id)),
    [entries, deselected]
  );
  const totals = useMemo(() => previewTotals(selected, vatRate ?? 0), [selected, vatRate]);

  const create = useMutation(
    trpc.invoices.createDraft.mutationOptions({
      onSuccess: async (draft) => {
        await Promise.all([
          queryClient.invalidateQueries(trpc.invoices.pathFilter()),
          queryClient.invalidateQueries(trpc.revenue.entries.pathFilter()),
        ]);
        router.push(`/finance/invoices/${draft.id}`);
      },
    })
  );

  const toggle = (id: string) =>
    setDeselected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const allSelected = !!entries && selected.length === entries.length;
  const toggleAll = () =>
    setDeselected(allSelected ? new Set((entries ?? []).map((e) => e.id)) : new Set());

  const canSave = !!clientId && selected.length > 0 && vatRate !== null && !create.isPending;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <div className="space-y-2">
          <Label htmlFor="invoice-client">Client</Label>
          <Select
            value={clientId}
            onValueChange={(value) => {
              setClientId(value);
              setDeselected(new Set());
            }}
          >
            <SelectTrigger id="invoice-client" className={`w-full ${touchField}`}>
              <SelectValue placeholder="Choose a client" />
            </SelectTrigger>
            <SelectContent>
              {clients?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="invoice-vat">VAT rate (%)</Label>
          <Input
            id="invoice-vat"
            inputMode="decimal"
            className={touchField}
            value={vatText}
            onChange={(e) => setVatText(e.target.value)}
            aria-invalid={vatRate === null}
          />
          {vatRate === null && (
            <p className="text-destructive text-xs">Enter a rate between 0 and 100</p>
          )}
        </div>
      </div>

      {clientId && entriesLoading && (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}

      {clientId && entries && entries.length === 0 && (
        <p className="text-muted-foreground text-sm">
          This client has no billable hours waiting to be invoiced.
        </p>
      )}

      {entries && entries.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Hours to invoice</h2>
            <Button variant="outline" size="sm" className="h-11 md:h-8" onClick={toggleAll}>
              {allSelected ? 'Select none' : 'Select all'}
            </Button>
          </div>
          <SelectableEntryList
            label="Uninvoiced entries"
            entries={entries}
            isSelected={(id) => !deselected.has(id)}
            onToggle={toggle}
          />
        </section>
      )}

      {clientId && entries && entries.length > 0 && (
        <div className="space-y-3">
          <InvoiceTotalsCard totals={totals} vatPercent={Number(formatVatPercent(vatRate ?? 0))} />
          <p className="text-muted-foreground text-sm">
            {selected.length} of {entries.length} entries selected. The invoice number is assigned
            when you send it.
          </p>
          {create.error && (
            <p role="alert" className="text-destructive text-sm">
              {create.error.message}
            </p>
          )}
          <Button
            className="h-11 w-full sm:w-auto md:h-9"
            disabled={!canSave}
            onClick={() =>
              vatRate !== null &&
              create.mutate({ clientId, entryIds: selected.map((e) => e.id), vatRate })
            }
          >
            {create.isPending && <Loader2 className="animate-spin" />}
            Save as draft
          </Button>
        </div>
      )}
    </div>
  );
}
