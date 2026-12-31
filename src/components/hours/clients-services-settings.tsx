'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Archive, ArchiveRestore, Loader2, Pencil, Plus, Users } from 'lucide-react';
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
import { useTRPC } from '@/trpc/client';
import type { ClientOption } from './types';

type ServiceRow = ClientOption['services'][number];

const DEFAULT_HOUR_TYPE = '__default__';

function parseMoney(text: string): number | null {
  const value = Number(text.replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) && value >= 0 ? value : null;
}

function SimplicateTarget({ service, isConnected }: { service: ServiceRow; isConnected: boolean }) {
  const trpc = useTRPC();
  const projectId = service.simplicateProjectId;

  const { data: projects } = useQuery(
    trpc.simplicate.projects.list.queryOptions(undefined, { enabled: isConnected && !!projectId })
  );
  const { data: services } = useQuery(
    trpc.simplicate.services.list.queryOptions(
      { projectId: projectId ?? '' },
      { enabled: isConnected && !!projectId && !!service.simplicateServiceId }
    )
  );

  if (!projectId) {
    return (
      <Badge
        variant="outline"
        className="text-warning border-warning/30 max-w-full whitespace-normal"
      >
        <AlertTriangle aria-hidden="true" /> Not mapped to Simplicate
      </Badge>
    );
  }

  const project = projects?.find((p) => p.id === projectId);
  const simplicateService = services?.find((s) => s.id === service.simplicateServiceId);
  return (
    <span className="text-muted-foreground text-xs break-words">
      {project?.name ?? projectId}
      {service.simplicateServiceId &&
        ` · ${simplicateService?.name ?? service.simplicateServiceId}`}
    </span>
  );
}

function ClientDialog({ client, onClose }: { client: ClientOption | null; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [name, setName] = useState(client?.name ?? '');
  const [clientType, setClientType] = useState(client?.clientType ?? '');
  const [rate, setRate] = useState(client?.defaultRate != null ? String(client.defaultRate) : '');

  const onSuccess = () => {
    queryClient.invalidateQueries(trpc.hours.pathFilter());
    onClose();
  };
  const create = useMutation(trpc.hours.clients.create.mutationOptions({ onSuccess }));
  const update = useMutation(trpc.hours.clients.update.mutationOptions({ onSuccess }));
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const payload = { name, clientType: clientType.trim() || null, defaultRate: parseMoney(rate) };
    if (client) update.mutate({ id: client.id, ...payload });
    else create.mutate(payload);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{client ? 'Edit client' : 'New client'}</DialogTitle>
          <DialogDescription>
            {client
              ? 'The name is also used by the revenue dashboards.'
              : 'A default service called Algemeen is added; rename or add more afterwards.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="client-name">Name</Label>
            <Input
              id="client-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
              className="h-11 md:h-9"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="client-type">Type</Label>
              <Input
                id="client-type"
                value={clientType}
                onChange={(e) => setClientType(e.target.value)}
                placeholder="SCEX or BSC"
                maxLength={50}
                className="h-11 md:h-9"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="client-rate">Default hourly rate (€)</Label>
              <Input
                id="client-rate"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="h-11 md:h-9"
              />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error.message}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={pending || !name.trim()} className="h-11 md:h-9">
              {pending && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ServiceDialog({
  clientId,
  service,
  isConnected,
  onClose,
}: {
  clientId: string;
  service: ServiceRow | null;
  isConnected: boolean;
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [name, setName] = useState(service?.name ?? '');
  const [rate, setRate] = useState(service?.rate != null ? String(service.rate) : '');
  const [billableDefault, setBillableDefault] = useState(service?.billableDefault ?? true);
  const [projectId, setProjectId] = useState(service?.simplicateProjectId ?? '');
  const [serviceId, setServiceId] = useState(service?.simplicateServiceId ?? '');
  const [hourTypeId, setHourTypeId] = useState(service?.simplicateHourTypeId ?? DEFAULT_HOUR_TYPE);

  const { data: projects, isLoading: projectsLoading } = useQuery(
    trpc.simplicate.projects.list.queryOptions(undefined, { enabled: isConnected })
  );
  const { data: services, isLoading: servicesLoading } = useQuery(
    trpc.simplicate.services.list.queryOptions(
      { projectId },
      { enabled: isConnected && !!projectId }
    )
  );
  const { data: hourTypes } = useQuery(
    trpc.simplicate.hourTypes.list.queryOptions(undefined, { enabled: isConnected })
  );

  const onSuccess = () => {
    queryClient.invalidateQueries(trpc.hours.pathFilter());
    onClose();
  };
  const create = useMutation(trpc.hours.services.create.mutationOptions({ onSuccess }));
  const update = useMutation(trpc.hours.services.update.mutationOptions({ onSuccess }));
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const base = {
      name,
      rate: parseMoney(rate),
      billableDefault,
      // Without a connection the pickers are empty, so leave the saved mapping untouched
      ...(isConnected && {
        simplicateProjectId: projectId || null,
        simplicateServiceId: projectId ? serviceId || null : null,
        simplicateHourTypeId: hourTypeId === DEFAULT_HOUR_TYPE ? null : hourTypeId,
      }),
    };
    if (service) update.mutate({ id: service.id, ...base });
    else create.mutate({ clientId, ...base });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{service ? 'Edit service' : 'New service'}</DialogTitle>
          <DialogDescription>
            A service is what you do for a client, and where its hours go in Simplicate.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="service-name">Name</Label>
            <Input
              id="service-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
              className="h-11 md:h-9"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="service-rate">Hourly rate (€)</Label>
            <Input
              id="service-rate"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              placeholder="Client default"
              className="h-11 md:h-9"
            />
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <Switch
              checked={billableDefault}
              onCheckedChange={setBillableDefault}
              aria-label="Billable by default"
            />
            Billable by default
          </label>

          {isConnected ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="service-project">Simplicate project</Label>
                <Select
                  value={projectId}
                  onValueChange={(value) => {
                    setProjectId(value);
                    setServiceId('');
                  }}
                  disabled={projectsLoading}
                >
                  <SelectTrigger id="service-project" className="h-11 w-full md:h-9">
                    <SelectValue
                      placeholder={projectsLoading ? 'Loading projects...' : 'Not mapped'}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {projects?.map((project) => (
                      <SelectItem key={project.id} value={project.id}>
                        {project.name}
                        {project.organization && ` (${project.organization})`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="service-simplicate">Simplicate service</Label>
                <Select
                  value={serviceId}
                  onValueChange={setServiceId}
                  disabled={!projectId || servicesLoading}
                >
                  <SelectTrigger id="service-simplicate" className="h-11 w-full md:h-9">
                    <SelectValue
                      placeholder={servicesLoading ? 'Loading services...' : 'Pick by date'}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {services?.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="service-hourtype">Hour type</Label>
                <Select value={hourTypeId} onValueChange={setHourTypeId}>
                  <SelectTrigger id="service-hourtype" className="h-11 w-full md:h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={DEFAULT_HOUR_TYPE}>Connection default</SelectItem>
                    {hourTypes?.map((h) => (
                      <SelectItem key={h.id} value={h.id}>
                        {h.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground text-sm">
              Connect Simplicate above to map this service to a project.
            </p>
          )}

          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error.message}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={pending || !name.trim()} className="h-11 md:h-9">
              {pending && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ClientsServicesSettings({ isConnected }: { isConnected: boolean }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [clientDialog, setClientDialog] = useState<{ client: ClientOption | null } | null>(null);
  const [serviceDialog, setServiceDialog] = useState<{
    clientId: string;
    service: ServiceRow | null;
  } | null>(null);

  const { data: clients, isLoading } = useQuery(
    trpc.hours.clients.list.queryOptions({ includeArchived: true })
  );

  const invalidate = () => queryClient.invalidateQueries(trpc.hours.pathFilter());
  const archiveClient = useMutation(
    trpc.hours.clients.archive.mutationOptions({ onSuccess: invalidate })
  );
  const archiveService = useMutation(
    trpc.hours.services.archive.mutationOptions({ onSuccess: invalidate })
  );
  const archiveError = archiveClient.error ?? archiveService.error;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5" />
          Clients and services
        </CardTitle>
        <CardDescription>
          Each client has one or more services. A service sets the rate and where its hours go in
          Simplicate (project, service and hour type).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button onClick={() => setClientDialog({ client: null })} className="h-11 md:h-9">
          <Plus /> Add client
        </Button>

        {archiveError && (
          <p role="alert" className="text-destructive text-sm">
            {archiveError.message}
          </p>
        )}

        {isLoading && <Loader2 className="h-5 w-5 animate-spin" />}

        <div className="space-y-4">
          {clients?.map((client) => (
            <section
              key={client.id}
              aria-label={client.name}
              className={`rounded-lg border ${client.active ? '' : 'opacity-60'}`}
            >
              <div className="flex items-center gap-2 border-b px-4 py-3">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-medium">
                    {client.name}
                    {!client.active && (
                      <Badge variant="secondary" className="ml-2">
                        Archived
                      </Badge>
                    )}
                  </h3>
                  <p className="text-muted-foreground text-xs">
                    {client.clientType ?? 'No type'}
                    {client.defaultRate != null && ` · € ${client.defaultRate}/h default`}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 md:size-9"
                  aria-label={`Edit ${client.name}`}
                  onClick={() => setClientDialog({ client })}
                >
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 md:size-9"
                  aria-label={`${client.active ? 'Archive' : 'Restore'} ${client.name}`}
                  onClick={() => archiveClient.mutate({ id: client.id, active: !client.active })}
                >
                  {client.active ? <Archive /> : <ArchiveRestore />}
                </Button>
              </div>

              <ul className="divide-y">
                {client.services.map((service) => (
                  <li
                    key={service.id}
                    className={`flex items-center gap-2 px-4 py-3 ${service.active ? '' : 'opacity-60'}`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-medium">
                        {service.name}
                        <span className="text-muted-foreground font-normal">
                          {' · '}
                          {service.rate != null ? `€ ${service.rate}/h` : 'client rate'}
                          {!service.billableDefault && ' · not billable'}
                          {!service.active && ' · archived'}
                        </span>
                      </p>
                      <SimplicateTarget service={service} isConnected={isConnected} />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 md:size-9"
                      aria-label={`Edit ${service.name}`}
                      onClick={() => setServiceDialog({ clientId: client.id, service })}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 md:size-9"
                      aria-label={`${service.active ? 'Archive' : 'Restore'} ${service.name}`}
                      onClick={() =>
                        archiveService.mutate({ id: service.id, active: !service.active })
                      }
                    >
                      {service.active ? <Archive /> : <ArchiveRestore />}
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="border-t px-4 py-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-11 md:h-8"
                  onClick={() => setServiceDialog({ clientId: client.id, service: null })}
                >
                  <Plus /> Add service
                </Button>
              </div>
            </section>
          ))}
        </div>
      </CardContent>

      {clientDialog && (
        <ClientDialog client={clientDialog.client} onClose={() => setClientDialog(null)} />
      )}
      {serviceDialog && (
        <ServiceDialog
          clientId={serviceDialog.clientId}
          service={serviceDialog.service}
          isConnected={isConnected}
          onClose={() => setServiceDialog(null)}
        />
      )}
    </Card>
  );
}
