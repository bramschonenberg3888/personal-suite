'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { Loader2, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { inferRouterOutputs } from '@trpc/server';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/layout/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { amsterdamDay, defaultDueDate } from '@/lib/finance/invoice-shared';
import { useTRPC } from '@/trpc/client';
import type { AppRouter } from '@/trpc/routers/_app';
import { ReadOnlyEntryList, SelectableEntryList } from './invoice-entry-list';
import { formatDate } from './invoice-format';
import { InvoiceStatusBadge } from './invoice-status-badge';
import { InvoiceTotalsCard } from './invoice-totals-card';
import { formatVatPercent, parseVatPercent } from './vat-percent';

type InvoiceData = inferRouterOutputs<AppRouter>['invoices']['get'];
type Action = 'send' | 'pay' | 'void' | 'delete' | null;

const touchField = 'h-11 md:h-9';
const touchButton = 'h-11 md:h-9';
const today = () => format(new Date(), 'yyyy-MM-dd');
const dayInput = (date: Date | null) => (date ? amsterdamDay(date) : '');
const addDays = (day: string) => amsterdamDay(defaultDueDate(new Date(`${day}T00:00:00Z`)));
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export function InvoiceDetail({ id }: { id: string }) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Action>(null);

  const { data: invoice, isLoading, error } = useQuery(trpc.invoices.get.queryOptions({ id }));

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries(trpc.invoices.pathFilter()),
      queryClient.invalidateQueries(trpc.revenue.entries.pathFilter()),
      queryClient.invalidateQueries(trpc.hours.entries.pathFilter()),
    ]);

  const close = async () => {
    await refresh();
    setAction(null);
  };

  const issue = useMutation(trpc.invoices.issue.mutationOptions({ onSuccess: close }));
  const markPaid = useMutation(trpc.invoices.markPaid.mutationOptions({ onSuccess: close }));
  const voidInvoice = useMutation(trpc.invoices.void.mutationOptions({ onSuccess: close }));
  const deleteDraft = useMutation(
    trpc.invoices.deleteDraft.mutationOptions({
      onSuccess: async () => {
        // Not invoices.get: this page would refetch the invoice it just deleted
        await Promise.all([
          queryClient.invalidateQueries(trpc.invoices.list.pathFilter()),
          queryClient.invalidateQueries(trpc.invoices.uninvoiced.pathFilter()),
          queryClient.invalidateQueries(trpc.revenue.entries.pathFilter()),
          queryClient.invalidateQueries(trpc.hours.entries.pathFilter()),
        ]);
        router.push('/finance');
      },
    })
  );

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (error || !invoice) {
    return (
      <p role="alert" className="text-destructive text-sm">
        {error?.message ?? 'Invoice not found'}
      </p>
    );
  }

  const title = invoice.number ? `Invoice ${invoice.number}` : 'Draft invoice';
  const isDraft = invoice.status === 'draft';

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {title}
            <InvoiceStatusBadge status={invoice.status} overdue={invoice.overdue} />
          </span>
        }
        description={invoice.client.name}
        actions={
          <>
            {isDraft && (
              <>
                <Button className={touchButton} onClick={() => setAction('send')}>
                  Send invoice
                </Button>
                <Button
                  variant="outline"
                  className={touchButton}
                  onClick={() => setAction('delete')}
                >
                  Delete draft
                </Button>
              </>
            )}
            {invoice.status === 'sent' && (
              <Button className={touchButton} onClick={() => setAction('pay')}>
                Mark as paid
              </Button>
            )}
            {(invoice.status === 'sent' || invoice.status === 'paid') && (
              <Button variant="outline" className={touchButton} onClick={() => setAction('void')}>
                Void
              </Button>
            )}
          </>
        }
      />

      {isDraft ? (
        <DraftEditor key={String(invoice.updatedAt)} invoice={invoice} onChanged={refresh} />
      ) : (
        <FrozenSummary invoice={invoice} />
      )}

      <SendDialog
        key={String(invoice.updatedAt)}
        open={action === 'send'}
        invoice={invoice}
        pending={issue.isPending}
        error={issue.error?.message}
        onClose={() => setAction(null)}
        onConfirm={(issueDate, dueDate) => issue.mutate({ id, issueDate, dueDate })}
      />

      <Dialog open={action === 'pay'} onOpenChange={(open) => !open && setAction(null)}>
        <PayDialogBody
          pending={markPaid.isPending}
          error={markPaid.error?.message}
          onCancel={() => setAction(null)}
          onConfirm={(paidAt) => markPaid.mutate({ id, paidAt })}
        />
      </Dialog>

      <Dialog open={action === 'void'} onOpenChange={(open) => !open && setAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Void invoice {invoice.number}?</DialogTitle>
            <DialogDescription>
              The {invoice.entries.length} entries on it become free to invoice again. The number{' '}
              {invoice.number} stays used and is never handed out twice, so the invoice stays in the
              list as void.
            </DialogDescription>
          </DialogHeader>
          {voidInvoice.error && (
            <p role="alert" className="text-destructive text-sm">
              {voidInvoice.error.message}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" className={touchButton} onClick={() => setAction(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              className={touchButton}
              disabled={voidInvoice.isPending}
              onClick={() => voidInvoice.mutate({ id })}
            >
              {voidInvoice.isPending && <Loader2 className="animate-spin" />}
              Void invoice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={action === 'delete'} onOpenChange={(open) => !open && setAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this draft?</DialogTitle>
            <DialogDescription>
              The hours on it become free to invoice again. A draft has no invoice number yet, so
              nothing is lost.
            </DialogDescription>
          </DialogHeader>
          {deleteDraft.error && (
            <p role="alert" className="text-destructive text-sm">
              {deleteDraft.error.message}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" className={touchButton} onClick={() => setAction(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              className={touchButton}
              disabled={deleteDraft.isPending}
              onClick={() => deleteDraft.mutate({ id })}
            >
              {deleteDraft.isPending && <Loader2 className="animate-spin" />}
              Delete draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FrozenSummary({ invoice }: { invoice: InvoiceData }) {
  return (
    <div className="space-y-6">
      <InvoiceTotalsCard totals={invoice} vatPercent={Number(formatVatPercent(invoice.vatRate))} />
      <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
        <Fact label="Invoice date" value={formatDate(invoice.issueDate)} />
        <Fact label="Due" value={formatDate(invoice.dueDate)} />
        <Fact label="Paid" value={formatDate(invoice.paidAt)} />
        <Fact label="Entries" value={String(invoice.entries.length)} />
      </dl>
      {invoice.notes && (
        <p className="text-sm break-words whitespace-pre-wrap">
          <span className="text-muted-foreground">Notes: </span>
          {invoice.notes}
        </p>
      )}
      {invoice.status === 'void' ? (
        <p className="text-muted-foreground text-sm">
          This invoice was voided. Its entries are free to invoice again; the number stays used.
        </p>
      ) : (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Entries</h2>
          <ReadOnlyEntryList entries={invoice.entries} />
        </section>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function DraftEditor({ invoice, onChanged }: { invoice: InvoiceData; onChanged: () => unknown }) {
  const trpc = useTRPC();
  const [vatText, setVatText] = useState(formatVatPercent(invoice.vatRate));
  const [issueDate, setIssueDate] = useState(dayInput(invoice.issueDate));
  const [dueDate, setDueDate] = useState(dayInput(invoice.dueDate));
  const [notes, setNotes] = useState(invoice.notes ?? '');
  const [toAdd, setToAdd] = useState<Set<string>>(new Set());

  const vatRate = parseVatPercent(vatText);
  const datesValid = (!issueDate || isDay(issueDate)) && (!dueDate || isDay(dueDate));

  const { data: available } = useQuery(
    trpc.invoices.uninvoiced.queryOptions({ clientId: invoice.clientId })
  );

  const update = useMutation(trpc.invoices.update.mutationOptions({ onSuccess: onChanged }));

  const save = () =>
    vatRate !== null &&
    update.mutate({
      id: invoice.id,
      vatRate,
      issueDate: issueDate || null,
      dueDate: dueDate || null,
      notes: notes.trim() || null,
    });

  const toggleAdd = (entryId: string) =>
    setToAdd((prev) => {
      const next = new Set(prev);
      if (!next.delete(entryId)) next.add(entryId);
      return next;
    });

  return (
    <div className="space-y-6">
      <InvoiceTotalsCard totals={invoice} vatPercent={Number(formatVatPercent(invoice.vatRate))} />

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Details</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="draft-vat">VAT rate (%)</Label>
            <Input
              id="draft-vat"
              inputMode="decimal"
              className={touchField}
              value={vatText}
              onChange={(e) => setVatText(e.target.value)}
              aria-invalid={vatRate === null}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="draft-issue">Invoice date</Label>
            <Input
              id="draft-issue"
              type="date"
              className={touchField}
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="draft-due">Due date</Label>
            <Input
              id="draft-due"
              type="date"
              className={touchField}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="draft-notes">Notes</Label>
          <Textarea
            id="draft-notes"
            value={notes}
            maxLength={2000}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        {update.error && (
          <p role="alert" className="text-destructive text-sm">
            {update.error.message}
          </p>
        )}
        <Button
          variant="outline"
          className={`${touchButton} w-full sm:w-auto`}
          disabled={vatRate === null || !datesValid || update.isPending}
          onClick={save}
        >
          {update.isPending && <Loader2 className="animate-spin" />}
          Save details
        </Button>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Entries</h2>
        <ReadOnlyEntryList
          entries={invoice.entries}
          action={(entry) => (
            <Button
              variant="ghost"
              size="icon"
              className="size-11 md:size-9"
              aria-label="Remove entry from invoice"
              title={invoice.entries.length === 1 ? 'A draft needs at least one entry' : undefined}
              disabled={update.isPending || invoice.entries.length === 1}
              onClick={() => update.mutate({ id: invoice.id, removeEntryIds: [entry.id] })}
            >
              <X />
            </Button>
          )}
        />
      </section>

      {available && available.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Add more hours</h2>
          <SelectableEntryList
            label="Hours that can still be added"
            entries={available}
            isSelected={(entryId) => toAdd.has(entryId)}
            onToggle={toggleAdd}
          />
          <Button
            variant="outline"
            className={`${touchButton} w-full sm:w-auto`}
            disabled={toAdd.size === 0 || update.isPending}
            onClick={() =>
              update.mutate(
                { id: invoice.id, addEntryIds: [...toAdd] },
                { onSuccess: () => setToAdd(new Set()) }
              )
            }
          >
            Add {toAdd.size || ''} selected
          </Button>
        </section>
      )}
    </div>
  );
}

function SendDialog({
  open,
  invoice,
  pending,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean;
  invoice: InvoiceData;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (_issueDate: string, _dueDate: string) => void;
}) {
  const trpc = useTRPC();
  const [issueDate, setIssueDate] = useState(dayInput(invoice.issueDate) || today());
  const [dueDate, setDueDate] = useState(dayInput(invoice.dueDate) || addDays(issueDate));
  const [dueTouched, setDueTouched] = useState(!!invoice.dueDate);

  const valid = isDay(issueDate) && isDay(dueDate) && dueDate >= issueDate;
  const { data: next } = useQuery(
    trpc.invoices.nextNumber.queryOptions({ issueDate }, { enabled: open && isDay(issueDate) })
  );

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send invoice</DialogTitle>
          <DialogDescription>
            {next
              ? `This invoice will get number ${next.number}.`
              : 'The number is assigned when you send.'}{' '}
            Numbers are consecutive, so sending uses the number for good; the totals and the hours
            on it are locked.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="send-issue">Invoice date</Label>
            <Input
              id="send-issue"
              type="date"
              className={touchField}
              value={issueDate}
              onChange={(e) => {
                setIssueDate(e.target.value);
                if (!dueTouched && isDay(e.target.value)) setDueDate(addDays(e.target.value));
              }}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="send-due">Due date</Label>
            <Input
              id="send-due"
              type="date"
              className={touchField}
              value={dueDate}
              onChange={(e) => {
                setDueTouched(true);
                setDueDate(e.target.value);
              }}
            />
          </div>
        </div>
        {dueDate && issueDate && dueDate < issueDate && (
          <p role="alert" className="text-destructive text-sm">
            The due date cannot be before the invoice date.
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" className={touchButton} onClick={onClose}>
            Cancel
          </Button>
          <Button
            className={touchButton}
            disabled={!valid || pending}
            onClick={() => onConfirm(issueDate, dueDate)}
          >
            {pending && <Loader2 className="animate-spin" />}
            Send invoice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayDialogBody({
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  pending: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: (_paidAt: string) => void;
}) {
  const [paidAt, setPaidAt] = useState(today());
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Mark as paid</DialogTitle>
        <DialogDescription>When did the payment come in?</DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="paid-at">Payment date</Label>
        <Input
          id="paid-at"
          type="date"
          className={touchField}
          value={paidAt}
          onChange={(e) => setPaidAt(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button variant="outline" className={touchButton} onClick={onCancel}>
          Cancel
        </Button>
        <Button
          className={touchButton}
          disabled={!isDay(paidAt) || pending}
          onClick={() => onConfirm(paidAt)}
        >
          {pending && <Loader2 className="animate-spin" />}
          Mark as paid
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
