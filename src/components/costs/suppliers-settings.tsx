'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Merge, Pencil, Store } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  costCategoryLabel,
  toCostCategory,
  toVatSection,
  vatSectionLabel,
} from '@/lib/finance/costs-shared';
import { useTRPC } from '@/trpc/client';
import { CategorySelect, VatSectionSelect } from './cost-selects';
import type { SupplierRow } from './types';

const costCount = (count: number) => `${count} ${count === 1 ? 'cost' : 'costs'}`;

function SupplierDialog({ supplier, onClose }: { supplier: SupplierRow; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [name, setName] = useState(supplier.name);
  const [vatSection, setVatSection] = useState(toVatSection(supplier.defaultVatSection));
  const [category, setCategory] = useState(toCostCategory(supplier.defaultCategory));
  const [active, setActive] = useState(supplier.active);

  const update = useMutation(
    trpc.costs.suppliers.update.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries(trpc.costs.pathFilter());
        onClose();
      },
    })
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit supplier</DialogTitle>
          <DialogDescription>
            A new name also appears on existing costs. The defaults only apply to new costs.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            update.mutate({
              id: supplier.id,
              name,
              defaultVatSection: vatSection,
              defaultCategory: category,
              active,
            });
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="supplier-name">Name</Label>
            <Input
              id="supplier-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
              className="h-11 md:h-9"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="supplier-vat">Default VAT treatment</Label>
              <VatSectionSelect
                id="supplier-vat"
                value={vatSection}
                onChange={setVatSection}
                emptyLabel="No default"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="supplier-category">Default category</Label>
              <CategorySelect
                id="supplier-category"
                value={category}
                onChange={setCategory}
                emptyLabel="No default"
              />
            </div>
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <Switch
              checked={active}
              onCheckedChange={setActive}
              aria-label="Suggest for new costs"
            />
            Suggest for new costs
          </label>
          {update.error && (
            <p role="alert" className="text-destructive text-sm">
              {update.error.message}
            </p>
          )}
          <DialogFooter>
            <Button
              type="submit"
              disabled={update.isPending || !name.trim()}
              className="h-11 md:h-9"
            >
              {update.isPending && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MergeDialog({
  source,
  suppliers,
  onClose,
}: {
  source: SupplierRow;
  suppliers: SupplierRow[];
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [targetId, setTargetId] = useState('');

  const merge = useMutation(
    trpc.costs.suppliers.merge.mutationOptions({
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
          <DialogTitle>Merge {source.name}</DialogTitle>
          <DialogDescription>
            Moves {costCount(source.costCount)} to the supplier you choose and removes {source.name}{' '}
            from the list. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="merge-target">Merge into</Label>
          <Select value={targetId} onValueChange={setTargetId}>
            <SelectTrigger id="merge-target" className="h-11 w-full md:h-9">
              <SelectValue placeholder="Choose a supplier" />
            </SelectTrigger>
            <SelectContent>
              {suppliers
                .filter((s) => s.id !== source.id)
                .map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        {merge.error && (
          <p role="alert" className="text-destructive text-sm">
            {merge.error.message}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} className="h-11 md:h-9">
            Cancel
          </Button>
          <Button
            onClick={() => merge.mutate({ sourceId: source.id, targetId })}
            disabled={!targetId || merge.isPending}
            className="h-11 md:h-9"
          >
            {merge.isPending && <Loader2 className="animate-spin" />}
            Merge
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SuppliersSettings() {
  const trpc = useTRPC();
  const [editing, setEditing] = useState<SupplierRow | null>(null);
  const [merging, setMerging] = useState<SupplierRow | null>(null);
  const { data: suppliers, isLoading, error } = useQuery(trpc.costs.suppliers.list.queryOptions());

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Store className="h-5 w-5" />
          Suppliers
        </CardTitle>
        <CardDescription>
          The defaults fill in the VAT treatment and category of a new cost. Merge a supplier that
          is in the list twice.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            Could not load the suppliers: {error.message}
          </p>
        )}
        {suppliers?.length === 0 && (
          <p className="text-muted-foreground text-sm">
            No suppliers yet. They are added when you save a cost.
          </p>
        )}
        {suppliers && suppliers.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {suppliers.map((supplier) => (
              <li
                key={supplier.id}
                data-testid="supplier-row"
                className="flex items-center gap-2 px-4 py-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-medium break-words">
                    {supplier.name}
                    {!supplier.active && (
                      <Badge variant="secondary" className="ml-2">
                        Not suggested
                      </Badge>
                    )}
                  </p>
                  <p className="text-muted-foreground text-xs break-words">
                    {[
                      costCount(supplier.costCount),
                      supplier.defaultVatSection
                        ? vatSectionLabel(supplier.defaultVatSection)
                        : 'No VAT default',
                      supplier.defaultCategory
                        ? costCategoryLabel(supplier.defaultCategory)
                        : 'No category',
                    ].join(', ')}
                  </p>
                  {supplier.aliases.length > 0 && (
                    <p className="text-muted-foreground text-xs break-words">
                      Also known as {supplier.aliases.join('; ')}
                    </p>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 md:size-9"
                  aria-label={`Edit ${supplier.name}`}
                  onClick={() => setEditing(supplier)}
                >
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 md:size-9"
                  aria-label={`Merge ${supplier.name}`}
                  disabled={suppliers.length < 2}
                  onClick={() => setMerging(supplier)}
                >
                  <Merge />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      {editing && <SupplierDialog supplier={editing} onClose={() => setEditing(null)} />}
      {merging && (
        <MergeDialog
          source={merging}
          suppliers={suppliers ?? []}
          onClose={() => setMerging(null)}
        />
      )}
    </Card>
  );
}
