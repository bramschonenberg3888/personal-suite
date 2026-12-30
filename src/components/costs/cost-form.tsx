'use client';

import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { localDateKey } from '@/components/hours/hours-utils';
import { formatCurrency } from '@/components/invoices/invoice-format';
import {
  cleanSupplierName,
  isSameSupplierName,
  matchSupplier,
  toCostCategory,
  toVatSection,
  type VatSection,
} from '@/lib/finance/costs-shared';
import { amsterdamDay } from '@/lib/finance/invoice-shared';
import { useTRPC } from '@/trpc/client';
import { CategorySelect, VatSectionSelect } from './cost-selects';
import type { CostInput, CostRow, SupplierRow } from './types';

const MAX_DESCRIPTION = 500;
const MAX_REMARKS = 1000;
const touchField = 'h-11 md:h-9';

export interface CostFormInitial {
  supplier?: string;
  date?: string;
  amountExclVat?: number | null;
  vat?: number | null;
  vatSection?: string | null;
  category?: string | null;
  description?: string | null;
  vatRemarks?: string | null;
}

interface CostFormProps {
  // Set when changing an existing cost; otherwise the form adds one
  costId?: string;
  initial?: CostFormInitial;
  onSaved: () => void;
  onCancel: () => void;
}

function parseAmount(text: string): number | null {
  const value = Number(text.replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) ? value : null;
}

const amountText = (value: number | null | undefined) => (value == null ? '' : String(value));

export function CostForm(props: CostFormProps) {
  const trpc = useTRPC();
  const { data: suppliers, isLoading } = useQuery(trpc.costs.suppliers.list.queryOptions());

  // The first values depend on the supplier's defaults, so wait for them
  if (isLoading) {
    return (
      <div className="text-muted-foreground flex items-center gap-2 py-8 text-sm">
        <Loader2 className="size-4 animate-spin" /> Loading suppliers
      </div>
    );
  }
  return <CostFormFields {...props} suppliers={suppliers ?? []} />;
}

function CostFormFields({
  costId,
  initial = {},
  suppliers,
  onSaved,
  onCancel,
}: CostFormProps & { suppliers: SupplierRow[] }) {
  const id = useId();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  // An existing cost keeps what it has; a new one starts from the supplier's defaults
  const defaults = costId ? undefined : matchSupplier(initial.supplier ?? '', suppliers);

  const [supplier, setSupplier] = useState(initial.supplier ?? '');
  const [date, setDate] = useState(initial.date ?? '');
  const [amountExclVat, setAmountExclVat] = useState(amountText(initial.amountExclVat));
  const [vat, setVat] = useState(amountText(initial.vat));
  const [vatSection, setVatSection] = useState(
    toVatSection(initial.vatSection ?? defaults?.defaultVatSection)
  );
  const [category, setCategory] = useState(
    toCostCategory(initial.category ?? defaults?.defaultCategory)
  );
  const [description, setDescription] = useState(
    (initial.description ?? '').slice(0, MAX_DESCRIPTION)
  );
  const [vatRemarks, setVatRemarks] = useState((initial.vatRemarks ?? '').slice(0, MAX_REMARKS));
  const [formError, setFormError] = useState<string | null>(null);

  const onSuccess = () => {
    queryClient.invalidateQueries(trpc.costs.pathFilter());
    onSaved();
  };
  const create = useMutation(trpc.costs.entries.create.mutationOptions({ onSuccess }));
  const update = useMutation(trpc.costs.entries.update.mutationOptions({ onSuccess }));
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;
  const isDuplicate = create.error?.data?.code === 'CONFLICT';

  const match = matchSupplier(supplier, suppliers);

  const changeVatSection = (next: VatSection | null) => {
    setVatSection(next);
    if (next === 'none') setVat('0');
  };

  const changeSupplier = (next: string) => {
    setSupplier(next);
    const nextMatch = matchSupplier(next, suppliers);
    if (!nextMatch || nextMatch.id === match?.id) return;
    const nextVatSection = toVatSection(nextMatch.defaultVatSection);
    const nextCategory = toCostCategory(nextMatch.defaultCategory);
    if (nextVatSection) changeVatSection(nextVatSection);
    if (nextCategory) setCategory(nextCategory);
  };

  const save = (allowDuplicate: boolean) => {
    setFormError(null);
    const exclVat = parseAmount(amountExclVat);
    const vatAmount = vat.trim() === '' ? 0 : parseAmount(vat);
    if (!cleanSupplierName(supplier)) return setFormError('Enter a supplier');
    if (!date) return setFormError('Choose a date');
    if (exclVat === null) return setFormError('Enter the amount excluding VAT');
    if (vatAmount === null) return setFormError('Enter the VAT as a number');
    if (vatSection === 'none' && vatAmount !== 0) {
      return setFormError('A cost without VAT must have a VAT amount of 0');
    }

    const input: CostInput = {
      supplier,
      date,
      amountExclVat: exclVat,
      vat: vatAmount,
      vatSection,
      category,
      description: description.trim() || undefined,
      vatRemarks: vatRemarks.trim() || undefined,
    };
    if (costId) update.mutate({ id: costId, ...input });
    else create.mutate({ ...input, allowDuplicate });
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save(false);
      }}
      onChange={() => {
        // A changed cost needs a new duplicate check
        if (create.error) create.reset();
      }}
      className="space-y-4"
      noValidate
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${id}-supplier`}>Supplier</Label>
          <Input
            id={`${id}-supplier`}
            list={`${id}-suppliers`}
            value={supplier}
            onChange={(e) => changeSupplier(e.target.value)}
            maxLength={100}
            autoComplete="off"
            aria-describedby={`${id}-supplier-hint`}
            className={touchField}
          />
          <datalist id={`${id}-suppliers`}>
            {suppliers
              .filter((s) => s.active)
              .map((s) => (
                <option key={s.id} value={s.name} />
              ))}
          </datalist>
          <p id={`${id}-supplier-hint`} className="text-muted-foreground text-xs">
            {match && !isSameSupplierName(match.name, supplier) && `Saved as ${match.name}`}
            {!match && cleanSupplierName(supplier) && 'New supplier, added when you save'}
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-date`}>Invoice date</Label>
          <Input
            id={`${id}-date`}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={touchField}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${id}-vat-section`}>VAT treatment</Label>
          <VatSectionSelect
            id={`${id}-vat-section`}
            value={vatSection}
            onChange={changeVatSection}
            emptyLabel="Not decided yet"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-category`}>Category</Label>
          <CategorySelect
            id={`${id}-category`}
            value={category}
            onChange={setCategory}
            emptyLabel="No category"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor={`${id}-amount`}>Amount excl. VAT (€)</Label>
            <Input
              id={`${id}-amount`}
              type="number"
              inputMode="decimal"
              step="0.01"
              value={amountExclVat}
              onChange={(e) => setAmountExclVat(e.target.value)}
              className={touchField}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-vat`}>VAT (€)</Label>
            <Input
              id={`${id}-vat`}
              type="number"
              inputMode="decimal"
              step="0.01"
              value={vat}
              onChange={(e) => setVat(e.target.value)}
              placeholder="0"
              disabled={vatSection === 'none'}
              className={touchField}
            />
          </div>
        </div>
        <p className="text-muted-foreground text-sm tabular-nums">
          Total incl. VAT:{' '}
          {formatCurrency((parseAmount(amountExclVat) ?? 0) + (parseAmount(vat) ?? 0))}
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-description`}>Description</Label>
        <Textarea
          id={`${id}-description`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={MAX_DESCRIPTION}
          rows={2}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-remarks`}>VAT remarks</Label>
        <Textarea
          id={`${id}-remarks`}
          value={vatRemarks}
          onChange={(e) => setVatRemarks(e.target.value)}
          maxLength={MAX_REMARKS}
          rows={2}
        />
      </div>

      {(formError || error) && (
        <p
          role="alert"
          className={
            isDuplicate && !formError ? 'text-warning text-sm' : 'text-destructive text-sm'
          }
        >
          {formError ?? (isDuplicate ? `${error?.message}. Save anyway?` : error?.message)}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          disabled={pending}
          className={touchField}
        >
          Cancel
        </Button>
        {isDuplicate && !formError ? (
          <Button
            type="button"
            onClick={() => save(true)}
            disabled={pending}
            className={touchField}
          >
            {pending && <Loader2 className="animate-spin" />}
            Save anyway
          </Button>
        ) : (
          <Button type="submit" disabled={pending} className={touchField}>
            {pending && <Loader2 className="animate-spin" />}
            {costId ? 'Save changes' : 'Save cost'}
          </Button>
        )}
      </div>
    </form>
  );
}

function toInitial(cost: CostRow): CostFormInitial {
  return {
    ...cost,
    // The Notion import named costs without a supplier "Unnamed"
    supplier: cost.supplierId ? cost.name : '',
    date: cost.invoiceDate ? amsterdamDay(cost.invoiceDate) : '',
  };
}

export function CostDialog({ cost, onClose }: { cost: CostRow | null; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{cost ? 'Edit cost' : 'Add cost'}</DialogTitle>
          <DialogDescription>
            A known supplier fills in the VAT treatment and category.
          </DialogDescription>
        </DialogHeader>
        <CostForm
          costId={cost?.id}
          initial={cost ? toInitial(cost) : { date: localDateKey() }}
          onSaved={onClose}
          onCancel={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
