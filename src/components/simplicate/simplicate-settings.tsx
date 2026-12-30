'use client';

import { useState } from 'react';
import { Settings, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { ClientsServicesSettings } from '@/components/hours/clients-services-settings';
import { useTRPC } from '@/trpc/client';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';

// Form state type for tracking edits
interface ConnectionFormState {
  subdomain: string;
  apiKey: string;
  apiSecret: string;
  hoursTypeId: string;
}

export function SimplicateSettings() {
  const trpc = useTRPC();

  const queryClient = useQueryClient();

  // Track form edits separately from server state
  const [formEdits, setFormEdits] = useState<Partial<ConnectionFormState>>({});

  // Queries
  const { data: connection, isLoading: connectionLoading } = useQuery(
    trpc.simplicate.connection.get.queryOptions()
  );

  const {
    data: connectionTest,
    refetch: testConnection,
    isFetching: testingConnection,
  } = useQuery(
    trpc.simplicate.connection.test.queryOptions(undefined, {
      enabled: false,
    })
  );

  const { data: hourTypes, isLoading: hourTypesLoading } = useQuery(
    trpc.simplicate.hourTypes.list.queryOptions(undefined, { enabled: !!connection?.isConfigured })
  );

  // Mutations
  const saveConnection = useMutation(
    trpc.simplicate.connection.save.mutationOptions({
      onSuccess: () => {
        setFormEdits({});
        queryClient.invalidateQueries(trpc.simplicate.connection.pathFilter());
        queryClient.invalidateQueries(trpc.simplicate.projects.pathFilter());
        queryClient.invalidateQueries(trpc.simplicate.hourTypes.pathFilter());
        queryClient.invalidateQueries(trpc.simplicate.employees.pathFilter());
      },
    })
  );

  // Compute current form values (server data merged with local edits)
  const subdomain = formEdits.subdomain ?? connection?.subdomain ?? 'scex';
  const apiKey = formEdits.apiKey ?? '';
  const apiSecret = formEdits.apiSecret ?? '';
  const hoursTypeId = formEdits.hoursTypeId ?? connection?.hoursTypeId ?? '';

  const hasChanges = Object.keys(formEdits).length > 0;

  const handleFieldChange = (field: keyof ConnectionFormState, value: string) => {
    setFormEdits((prev) => ({ ...prev, [field]: value }));
  };

  const handleSaveConnection = () => {
    saveConnection.mutate({
      subdomain,
      apiKey: apiKey || undefined,
      apiSecret: apiSecret || undefined,
      hoursTypeId: hoursTypeId || undefined,
    });
  };

  const handleTestConnection = () => {
    testConnection();
  };

  const isConnected = !!connection?.isConfigured;
  if (connectionLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Simplicate Connection
          </CardTitle>
          <CardDescription>
            Configure your Simplicate API credentials. Get your API key and secret from Simplicate
            Settings → API.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="subdomain">Subdomain</Label>
            <Input
              id="subdomain"
              value={subdomain}
              onChange={(e) => handleFieldChange('subdomain', e.target.value)}
              placeholder="your-company"
            />
            <p className="text-muted-foreground text-xs">
              From: https://<strong>{subdomain}</strong>.simplicate.nl
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="apiKey">API Key</Label>
              <Input
                id="apiKey"
                type="password"
                value={apiKey}
                onChange={(e) => handleFieldChange('apiKey', e.target.value)}
                placeholder={isConnected ? '••••••••••••' : 'Enter API key'}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="apiSecret">API Secret</Label>
              <Input
                id="apiSecret"
                type="password"
                value={apiSecret}
                onChange={(e) => handleFieldChange('apiSecret', e.target.value)}
                placeholder={isConnected ? '••••••••••••' : 'Enter API secret'}
              />
            </div>
          </div>

          {isConnected && (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Hours Type</Label>
                {hourTypes && hourTypes.length > 0 ? (
                  <Select
                    value={hoursTypeId}
                    onValueChange={(value) => handleFieldChange('hoursTypeId', value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select hours type" />
                    </SelectTrigger>
                    <SelectContent>
                      {hourTypes.map((h) => (
                        <SelectItem key={h.id} value={h.id}>
                          {h.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <p className="text-muted-foreground text-sm">
                    {hourTypesLoading ? 'Loading...' : 'No hour types found'}
                  </p>
                )}
                <p className="text-muted-foreground text-xs">
                  Used for all hours entries pushed to Simplicate. Kilometers are pushed separately
                  via the mileage endpoint.
                </p>
              </div>
            </div>
          )}

          {connectionTest && (
            <div
              className={`flex items-start gap-2 rounded-md p-3 text-sm ${
                connectionTest.success
                  ? 'bg-success/10 text-success'
                  : 'bg-destructive/10 text-destructive'
              }`}
            >
              {connectionTest.success ? (
                <>
                  <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <p className="font-medium">Connection successful!</p>
                </>
              ) : (
                <>
                  <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <div>
                    <p className="font-medium">Connection failed</p>
                    <p className="mt-1 text-xs opacity-80">{connectionTest.error}</p>
                  </div>
                </>
              )}
            </div>
          )}

          {saveConnection.error && (
            <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              {saveConnection.error.message}
            </div>
          )}

          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={handleTestConnection}
              disabled={testingConnection || (!isConnected && (!apiKey || !apiSecret))}
            >
              {testingConnection ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Testing...
                </>
              ) : (
                'Test Connection'
              )}
            </Button>
            <Button
              onClick={handleSaveConnection}
              disabled={saveConnection.isPending || !hasChanges}
            >
              {saveConnection.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                'Save'
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
      <ClientsServicesSettings isConnected={isConnected} />
    </div>
  );
}
