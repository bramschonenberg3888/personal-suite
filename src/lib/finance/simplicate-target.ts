export interface LegacyProjectMapping {
  projectId: string;
  serviceId: string | null;
}

export interface EntryForTarget {
  client: string | null;
  serviceId: string | null;
  service?: {
    name: string;
    simplicateProjectId: string | null;
    simplicateServiceId: string | null;
    simplicateHourTypeId: string | null;
  } | null;
}

export interface SimplicateTarget {
  projectId: string;
  // null = look up a service for the entry date at push time
  serviceId: string | null;
  // null = neither the service nor the connection has a hour type
  hourTypeId: string | null;
  source: 'service' | 'legacy';
}

export type SimplicateTargetResult =
  { ok: true; target: SimplicateTarget } | { ok: false; error: string };

// Where an entry goes in Simplicate: its service first; entries without a service (old Notion rows)
// fall back to the per-client SimplicateMapping until Notion is gone.
export function resolveSimplicateTarget(
  entry: EntryForTarget,
  legacyMappings: ReadonlyMap<string, LegacyProjectMapping>,
  defaultHourTypeId: string | null
): SimplicateTargetResult {
  if (entry.service) {
    if (!entry.service.simplicateProjectId) {
      return {
        ok: false,
        error: `Service "${entry.service.name}" has no Simplicate project (set it under Clients and services)`,
      };
    }
    return {
      ok: true,
      target: {
        projectId: entry.service.simplicateProjectId,
        serviceId: entry.service.simplicateServiceId,
        hourTypeId: entry.service.simplicateHourTypeId ?? defaultHourTypeId,
        source: 'service',
      },
    };
  }

  const legacy = entry.client ? legacyMappings.get(entry.client) : undefined;
  if (!legacy) {
    return {
      ok: false,
      error: `No project mapping found for client: ${entry.client ?? 'unknown'}`,
    };
  }
  return {
    ok: true,
    target: {
      projectId: legacy.projectId,
      serviceId: legacy.serviceId,
      hourTypeId: defaultHourTypeId,
      source: 'legacy',
    },
  };
}
