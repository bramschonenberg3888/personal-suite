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
  invoiceDate: null,
  simplicateHoursId: null,
  simplicateSyncedAt: null,
  simplicateStatus: null,
  ...overrides,
});

function setup(rows: Row[]) {
  const store = new Map(rows.map((r) => [r.id, { ...r }]));
  const db = {
    simplicateConnection: {
      findUnique: vi.fn().mockResolvedValue({
        subdomain: 'x',
        apiKey: 'k',
        apiSecret: 's',
        employeeId: 'emp',
        hoursTypeId: 'ht',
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
  const push = async (entryIds: string[]) => {
    const pending = caller.push({ entryIds });
    await vi.runAllTimersAsync();
    return pending;
  };
  return { store, push };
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
});
