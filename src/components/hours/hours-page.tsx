'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EntryForm, type EntryFormInitial } from './entry-form';
import { EntryList } from './entry-list';
import { entryDateKey, localDateKey, recentFrom } from './hours-utils';
import type { EntryInput, RecentEntry } from './types';

let pendingCount = 0;
const nextPendingId = () => `pending-${++pendingCount}`;

function timeOfDay(date: Date | null) {
  const time = date ? date.toISOString().slice(11, 16) : '';
  return time === '00:00' ? '' : time;
}

function toInitial(entry: RecentEntry): EntryFormInitial {
  return {
    clientId: entry.clientId ?? '',
    serviceId: entry.serviceId ?? '',
    date: entry.startTime ? entryDateKey(entry.startTime) : localDateKey(),
    minutes: entry.minutes,
    startTime: entry.endTime ? timeOfDay(entry.startTime) : '',
    endTime: entry.endTime ? timeOfDay(entry.endTime) : '',
    breakMinutes: entry.breakMinutes,
    kilometers: entry.kilometers,
    description: entry.description ?? '',
    billable: entry.billable,
    rate: entry.rate,
  };
}

export function HoursPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  // Computed once per mount so the query key stays stable while the page is open
  const [from] = useState(() => recentFrom());
  const [formKey, setFormKey] = useState(0);
  const [lastDate, setLastDate] = useState<string | undefined>();
  const [editing, setEditing] = useState<RecentEntry | null>(null);
  const [deleting, setDeleting] = useState<RecentEntry | null>(null);

  const clientsQuery = useQuery(trpc.hours.clients.list.queryOptions({ includeArchived: true }));
  const recentQuery = useQuery(trpc.hours.entries.recent.queryOptions({ from }));
  const recentKey = trpc.hours.entries.recent.queryKey({ from });

  const clients = useMemo(() => clientsQuery.data ?? [], [clientsQuery.data]);
  const entries = useMemo(() => recentQuery.data?.entries ?? [], [recentQuery.data]);
  const lastServiceByClient = recentQuery.data?.lastServiceByClient ?? {};

  const invalidate = () => queryClient.invalidateQueries(trpc.hours.entries.pathFilter());

  const createMutation = useMutation(
    trpc.hours.entries.create.mutationOptions({
      onMutate: async (input) => {
        await queryClient.cancelQueries({ queryKey: recentKey });
        const previous = queryClient.getQueryData(recentKey);
        const client = clients.find((c) => c.id === input.clientId);
        const service = client?.services.find((s) => s.id === input.serviceId);
        const optimistic = {
          id: nextPendingId(),
          clientId: input.clientId,
          serviceId: input.serviceId,
          client: client?.name ?? null,
          description: input.description ?? null,
          minutes: input.minutes ?? null,
          kilometers: input.kilometers ?? null,
          billable: input.billable ?? true,
          startTime: new Date(`${input.date}T${input.startTime ?? '00:00'}:00Z`),
          endTime: null,
          breakMinutes: input.breakMinutes ?? null,
          rate: null,
          simplicateHoursId: null,
          simplicateStatus: null,
          service: service
            ? {
                name: service.name,
                simplicateProjectId: service.simplicateProjectId,
                simplicateServiceId: service.simplicateServiceId,
              }
            : null,
        } as unknown as RecentEntry;
        queryClient.setQueryData(recentKey, (old) =>
          old
            ? {
                ...old,
                entries: [optimistic, ...old.entries].sort(
                  (a, b) => (b.startTime?.getTime() ?? 0) - (a.startTime?.getTime() ?? 0)
                ),
              }
            : old
        );
        return { previous };
      },
      onError: (_error, _input, context) => {
        queryClient.setQueryData(recentKey, context?.previous);
      },
      onSettled: invalidate,
    })
  );

  const updateMutation = useMutation(
    trpc.hours.entries.update.mutationOptions({
      onSuccess: () => setEditing(null),
      onSettled: invalidate,
    })
  );

  const deleteMutation = useMutation(
    trpc.hours.entries.delete.mutationOptions({
      onMutate: async ({ id }) => {
        await queryClient.cancelQueries({ queryKey: recentKey });
        const previous = queryClient.getQueryData(recentKey);
        queryClient.setQueryData(recentKey, (old) =>
          old ? { ...old, entries: old.entries.filter((e) => e.id !== id) } : old
        );
        setDeleting(null);
        return { previous };
      },
      onError: (_error, _input, context) => {
        queryClient.setQueryData(recentKey, context?.previous);
      },
      onSettled: invalidate,
    })
  );

  const handleCreate = (input: EntryInput) => {
    createMutation.mutate(input, {
      onSuccess: () => {
        setLastDate(input.date);
        setFormKey((key) => key + 1);
      },
    });
  };

  const loading = clientsQuery.isLoading || recentQuery.isLoading;
  const loadError = clientsQuery.error ?? recentQuery.error;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hours"
        description="Register hours and kilometres per client and service."
      />

      <Card>
        <CardHeader>
          <CardTitle>New entry</CardTitle>
        </CardHeader>
        <CardContent>
          {clientsQuery.isLoading ? (
            <div className="text-muted-foreground flex items-center gap-2 text-sm">
              <Loader2 className="size-4 animate-spin" /> Loading clients
            </div>
          ) : (
            <EntryForm
              key={formKey}
              clients={clients}
              lastServiceByClient={lastServiceByClient}
              defaultClientId={entries.find((e) => e.clientId)?.clientId ?? undefined}
              defaultDate={lastDate}
              submitLabel="Add entry"
              pending={createMutation.isPending}
              error={createMutation.error?.message}
              onSubmit={handleCreate}
            />
          )}
        </CardContent>
      </Card>

      {loadError && (
        <p role="alert" className="text-destructive text-sm">
          Could not load your entries: {loadError.message}
        </p>
      )}

      {loading ? (
        <div className="text-muted-foreground flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" /> Loading entries
        </div>
      ) : (
        <EntryList entries={entries} onEdit={setEditing} onDelete={setDeleting} />
      )}

      <Dialog
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null);
            updateMutation.reset();
          }
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit entry</DialogTitle>
            <DialogDescription>
              {editing?.simplicateHoursId
                ? 'This entry is already in Simplicate. Changing it here does not change it there.'
                : 'Change the details of this entry.'}
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <EntryForm
              clients={clients}
              lastServiceByClient={lastServiceByClient}
              initial={toInitial(editing)}
              submitLabel="Save changes"
              pending={updateMutation.isPending}
              error={updateMutation.error?.message}
              onSubmit={(input) => updateMutation.mutate({ ...input, id: editing.id })}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this entry?</DialogTitle>
            <DialogDescription>
              {deleting?.simplicateHoursId
                ? 'It is already in Simplicate and stays there; only the copy here is deleted.'
                : 'This cannot be undone.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="h-11 md:h-9" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="h-11 md:h-9"
              onClick={() => deleting && deleteMutation.mutate({ id: deleting.id })}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {deleteMutation.error && (
        <p role="alert" className="text-destructive text-sm">
          Could not delete the entry: {deleteMutation.error.message}
        </p>
      )}
    </div>
  );
}
