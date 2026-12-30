import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { PrismaClient } from '@/generated/prisma/client';
import { makeSession } from '../../helpers/auth-session';

const client = {
  findServiceForDate: vi.fn(),
  postHours: vi.fn(),
  postMileage: vi.fn(),
};

vi.mock('@/lib/api/simplicate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/simplicate')>();
  return { ...actual, createSimplicateClient: () => client };
});

const { simplicateRouter } = await import('@/trpc/routers/simplicate');
const { createCallerFactory, DEFAULT_USER_ID } = await import('@/trpc/init');

type Row = {
  id: string;
  userId: string;
  hours: number | null;
  minutes: number | null;
  kilometers: number | null;
  type: string | null;
  client: string | null;
  description: string | null;
  billable: boolean;
  startTime: Date | null;
  serviceId: string | null;
  service: {
    name: string;
    simplicateProjectId: string | null;
    simplicateServiceId: string | null;
    simplicateHourTypeId: string | null;
  } | null;
  invoiceDate: Date | null;
  simplicateHoursId: string | null;
  simplicateSyncedAt: Date | null;
  simplicateStatus: string | null;
};

const makeRow = (overrides: Partial<Row>): Row => ({
  id: 'e1',
  userId: DEFAULT_USER_ID,
  hours: 2,
  minutes: null,
  kilometers: null,
  type: 'Development',
  client: 'Acme',
  description: 'work',
  billable: true,
  startTime: new Date('2026-03-31T09:00:00Z'),
  serviceId: null,
  service: null,
  invoiceDate: null,
  simplicateHoursId: null,
  simplicateSyncedAt: null,
  simplicateStatus: null,
  ...overrides,
});

function setup(rows: Row[], connection: { hoursTypeId: string | null } = { hoursTypeId: 'ht' }) {
  const store = new Map(rows.map((r) => [r.id, { ...r }]));
  const db = {
    simplicateConnection: {
      findUnique: vi.fn().mockResolvedValue({
        subdomain: 'x',
        apiKey: 'k',
        apiSecret: 's',
        employeeId: 'emp',
        hoursTypeId: connection.hoursTypeId,
      }),
    },
    simplicateMapping: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          { notionValue: 'Acme', simplicateId: 'proj', simplicateServiceId: 'svc' },
        ]),
    },
    revenueEntry: {
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.map((id) => store.get(id)).filter(Boolean)
      ),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
        const row = { ...store.get(where.id)!, ...data };
        store.set(where.id, row);
        return row;
      }),
    },
  } as unknown as PrismaClient;

  const caller = createCallerFactory(simplicateRouter)({
    userId: DEFAULT_USER_ID,
    db,
    session: makeSession(),
  });
  const syncStatus = (entryIds: string[]) => caller.syncStatus({ entryIds });
  const push = async (entryIds: string[]) => {
    const pending = caller.push({ entryIds });
    await vi.runAllTimersAsync();
    return pending;
  };
  return { store, push, syncStatus };
}

describe('simplicate.push', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('posts hours, then mileage linked to those hours', async () => {
    client.postHours.mockResolvedValue('h-1');
    client.postMileage.mockResolvedValue('m-1');
    const { store, push } = setup([makeRow({ kilometers: 40 })]);

    const res = await push(['e1']);

    expect(res.summary).toEqual({ total: 1, success: 1, failed: 0 });
    expect(client.postHours).toHaveBeenCalledTimes(1);
    expect(client.postMileage).toHaveBeenCalledWith(
      expect.objectContaining({ mileage: 40, related_hours_id: 'h-1', start_date: '2026-03-31' })
    );
    expect(store.get('e1')).toMatchObject({ simplicateHoursId: 'h-1', simplicateStatus: 'synced' });
  });

  it('keeps the hours ID when mileage fails, and a retry posts only the mileage', async () => {
    client.postHours.mockResolvedValue('h-1');
    client.postMileage.mockRejectedValueOnce(new Error('429 Too Many Requests'));
    const { store, push } = setup([makeRow({ kilometers: 40 })]);

    const first = await push(['e1']);

    expect(first.results[0]).toMatchObject({ success: false, simplicateId: 'h-1' });
    expect(first.results[0].error).toMatch(/mileage failed: 429/);
    expect(store.get('e1')).toMatchObject({
      simplicateHoursId: 'h-1',
      simplicateStatus: 'mileage_failed',
    });

    client.postMileage.mockResolvedValueOnce('m-1');
    const retry = await push(['e1']);

    expect(retry.summary.success).toBe(1);
    expect(client.postHours).toHaveBeenCalledTimes(1);
    expect(client.postMileage).toHaveBeenCalledTimes(2);
    expect(client.postMileage).toHaveBeenLastCalledWith(
      expect.objectContaining({ related_hours_id: 'h-1' })
    );
    expect(store.get('e1')).toMatchObject({ simplicateHoursId: 'h-1', simplicateStatus: 'synced' });
  });

  it('does not post anything again for a fully synced entry', async () => {
    const { push } = setup([makeRow({ simplicateHoursId: 'h-1', simplicateStatus: 'synced' })]);

    const res = await push(['e1']);

    expect(res.results[0]).toMatchObject({ success: true, error: 'Already synced' });
    expect(client.postHours).not.toHaveBeenCalled();
    expect(client.postMileage).not.toHaveBeenCalled();
  });

  it('posts a kilometres-only entry as mileage without hours', async () => {
    client.postMileage.mockResolvedValue('m-9');
    const { store, push } = setup([makeRow({ type: 'Kilometers', hours: null, kilometers: 12.5 })]);

    const res = await push(['e1']);

    expect(res.summary.success).toBe(1);
    expect(client.postHours).not.toHaveBeenCalled();
    expect(client.postMileage).toHaveBeenCalledWith(
      expect.not.objectContaining({ related_hours_id: expect.anything() })
    );
    expect(store.get('e1')).toMatchObject({ simplicateHoursId: 'm-9', simplicateStatus: 'synced' });
  });

  it('marks the entry failed and saves no ID when posting hours fails', async () => {
    client.postHours.mockRejectedValue(new Error('500'));
    const { store, push } = setup([makeRow({ kilometers: 40 })]);

    const res = await push(['e1']);

    expect(res.summary.failed).toBe(1);
    expect(client.postMileage).not.toHaveBeenCalled();
    expect(store.get('e1')).toMatchObject({ simplicateHoursId: null, simplicateStatus: 'failed' });
  });

  describe('service mapping', () => {
    const mappedService = {
      name: 'Support',
      simplicateProjectId: 'p-svc',
      simplicateServiceId: 'sv-svc',
      simplicateHourTypeId: 'ht-svc',
    };

    it('posts to the project, service and hour type of the entry service', async () => {
      client.postHours.mockResolvedValue('h-1');
      const { push } = setup([
        makeRow({ client: 'Other', serviceId: 's1', service: mappedService }),
      ]);

      const res = await push(['e1']);

      expect(res.summary.success).toBe(1);
      expect(client.postHours).toHaveBeenCalledWith(
        expect.objectContaining({
          project_id: 'p-svc',
          projectservice_id: 'sv-svc',
          type_id: 'ht-svc',
        })
      );
    });

    it('falls back to the connection hour type when the service has none', async () => {
      client.postHours.mockResolvedValue('h-1');
      const { push } = setup([
        makeRow({
          serviceId: 's1',
          service: { ...mappedService, simplicateHourTypeId: null },
        }),
      ]);

      await push(['e1']);

      expect(client.postHours).toHaveBeenCalledWith(expect.objectContaining({ type_id: 'ht' }));
    });

    it('looks a service up by date only when the service has none mapped', async () => {
      client.findServiceForDate.mockResolvedValue({ id: 'sv-found' });
      client.postHours.mockResolvedValue('h-1');
      const { push } = setup([
        makeRow({
          serviceId: 's1',
          service: { ...mappedService, simplicateServiceId: null },
        }),
      ]);

      await push(['e1']);

      expect(client.findServiceForDate).toHaveBeenCalledWith('p-svc', '2026-03-31');
      expect(client.postHours).toHaveBeenCalledWith(
        expect.objectContaining({ projectservice_id: 'sv-found' })
      );
    });

    it('does not look anything up when the service is mapped', async () => {
      client.postHours.mockResolvedValue('h-1');
      const { push } = setup([makeRow({ serviceId: 's1', service: mappedService })]);
      await push(['e1']);
      expect(client.findServiceForDate).not.toHaveBeenCalled();
    });

    it('fails an entry whose service has no Simplicate project, without posting', async () => {
      const { push } = setup([
        makeRow({
          serviceId: 's1',
          service: { ...mappedService, simplicateProjectId: null },
        }),
      ]);

      const res = await push(['e1']);

      expect(res.results[0]).toMatchObject({ success: false });
      expect(res.results[0].error).toMatch(/Service "Support" has no Simplicate project/);
      expect(client.postHours).not.toHaveBeenCalled();
    });

    it('fails an hours entry when neither the service nor the connection has an hour type', async () => {
      const { push } = setup(
        [makeRow({ serviceId: 's1', service: { ...mappedService, simplicateHourTypeId: null } })],
        { hoursTypeId: null }
      );

      const res = await push(['e1']);

      expect(res.results[0].error).toMatch(/Hours type not configured/);
      expect(client.postHours).not.toHaveBeenCalled();
    });

    it('pushes kilometres without hours as mileage even when the type is not Kilometers', async () => {
      client.postMileage.mockResolvedValue('m-1');
      const { push } = setup(
        [
          makeRow({
            type: 'Uren',
            hours: null,
            minutes: null,
            kilometers: 30,
            serviceId: 's1',
            service: mappedService,
          }),
        ],
        { hoursTypeId: null }
      );

      const res = await push(['e1']);

      expect(res.summary.success).toBe(1);
      expect(client.postHours).not.toHaveBeenCalled();
      expect(client.postMileage).toHaveBeenCalledWith(
        expect.objectContaining({ project_id: 'p-svc', projectservice_id: 'sv-svc', mileage: 30 })
      );
    });

    it('still uses the per-client mapping for entries without a service', async () => {
      client.postHours.mockResolvedValue('h-1');
      const { push } = setup([makeRow({ client: 'Acme' })]);

      await push(['e1']);

      expect(client.postHours).toHaveBeenCalledWith(
        expect.objectContaining({ project_id: 'proj', projectservice_id: 'svc', type_id: 'ht' })
      );
    });

    it('syncStatus flags entries that cannot be pushed before they are tried', async () => {
      const { syncStatus } = setup([
        makeRow({ id: 'ok', serviceId: 's1', service: mappedService }),
        makeRow({
          id: 'unmapped',
          serviceId: 's2',
          service: { ...mappedService, simplicateProjectId: null },
        }),
        makeRow({ id: 'legacy-missing', client: 'Nobody' }),
      ]);

      const status = await syncStatus(['ok', 'unmapped', 'legacy-missing']);
      const byId = Object.fromEntries(status.map((s) => [s.entryId, s.mappingError]));

      expect(byId.ok).toBeNull();
      expect(byId.unmapped).toMatch(/no Simplicate project/);
      expect(byId['legacy-missing']).toMatch(/No project mapping found for client: Nobody/);
    });
  });
});
