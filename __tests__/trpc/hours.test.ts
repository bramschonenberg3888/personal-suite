import { describe, it, expect, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { hoursRouter } from '@/trpc/routers/hours';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';
import { makeSession } from '../helpers/auth-session';

type AnyRow = Record<string, any>;

const dec = (value: string) => new Prisma.Decimal(value);

const service = (overrides: Record<string, unknown> = {}) => ({
  id: 's1',
  userId: DEFAULT_USER_ID,
  clientId: 'c1',
  name: 'Development',
  rate: dec('100'),
  billableDefault: true,
  client: { id: 'c1', name: 'Acme', clientType: 'SCEX', defaultRate: dec('90') },
  ...overrides,
});

function makeDb(opts: { service?: unknown; entryExists?: boolean; deleted?: number } = {}) {
  const tx = {
    client: {
      update: vi
        .fn()
        .mockResolvedValue({ id: 'c1', name: 'New', clientType: 'BSC', defaultRate: null }),
    },
    revenueEntry: { updateMany: vi.fn() },
  };
  const db = {
    client: {
      findFirst: vi.fn().mockResolvedValue({ id: 'c1', userId: DEFAULT_USER_ID }),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      update: vi.fn(),
    },
    service: {
      findFirst: vi.fn().mockResolvedValue('service' in opts ? opts.service : service()),
      create: vi.fn(),
      update: vi.fn(),
    },
    revenueEntry: {
      findFirst: vi.fn().mockResolvedValue(opts.entryExists === false ? null : { id: 'e1' }),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(async ({ data }: { data: AnyRow }) => ({ id: 'e1', ...data })),
      update: vi.fn(async ({ data }: { data: AnyRow; where?: AnyRow }) => ({ id: 'e1', ...data })),
      deleteMany: vi.fn().mockResolvedValue({ count: opts.deleted ?? 1 }),
    },
    $transaction: vi.fn(async (fn: unknown) => (fn as (_tx: typeof tx) => Promise<unknown>)(tx)),
  };
  return { db, tx };
}

function caller(db: unknown) {
  return createCallerFactory(hoursRouter)({
    userId: DEFAULT_USER_ID,
    db: db as PrismaClient,
    session: makeSession(),
  });
}

const base = { clientId: 'c1', serviceId: 's1', date: '2026-12-18', minutes: 180 };

describe('hours.entries.create', () => {
  it('computes the derived fields and copies the service rate onto the entry', async () => {
    const { db } = makeDb();
    await caller(db).entries.create({ ...base, description: 'Build', startTime: '09:00' });

    const data = db.revenueEntry.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      userId: DEFAULT_USER_ID,
      clientId: 'c1',
      serviceId: 's1',
      client: 'Acme',
      clientType: 'SCEX',
      type: 'Uren',
      minutes: 180,
      hours: 3,
      billable: true,
      year: 2026,
      quarter: 'Q4',
      month: 'December',
      monthNumber: 12,
      week: 51,
      description: 'Build',
    });
    expect(data.rate.toString()).toBe('100');
    expect(data.revenue.toString()).toBe('300');
    expect(data.taxReservation.toString()).toBe('111');
    expect(data.netIncome.toString()).toBe('189');
    expect(data.startTime.toISOString()).toBe('2026-12-18T09:00:00.000Z');
  });

  it("falls back to the client's default rate when the service has none", async () => {
    const { db } = makeDb({ service: service({ rate: null }) });
    await caller(db).entries.create(base);
    expect(db.revenueEntry.create.mock.calls[0][0].data.rate.toString()).toBe('90');
  });

  it('derives the duration from start and end time minus the break', async () => {
    const { db } = makeDb();
    await caller(db).entries.create({
      clientId: 'c1',
      serviceId: 's1',
      date: '2026-12-09',
      startTime: '08:30',
      endTime: '15:30',
      breakMinutes: 90,
    });
    const data = db.revenueEntry.create.mock.calls[0][0].data;
    expect(data.minutes).toBe(330);
    expect(data.hours).toBe(5.5);
    expect(data.revenue.toString()).toBe('550');
    expect(data.endTime.toISOString()).toBe('2026-12-09T15:30:00.000Z');
  });

  it('stores no rate and no revenue for a non-billable entry', async () => {
    const { db } = makeDb();
    await caller(db).entries.create({ ...base, billable: false });
    const data = db.revenueEntry.create.mock.calls[0][0].data;
    expect(data.rate).toBeNull();
    expect(data.revenue.toString()).toBe('0');
  });

  it('saves a kilometres-only entry as type Kilometers with its own rate', async () => {
    const { db } = makeDb();
    await caller(db).entries.create({
      clientId: 'c1',
      serviceId: 's1',
      date: '2026-12-07',
      kilometers: 80,
      rate: 0.45,
    });
    const data = db.revenueEntry.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ type: 'Kilometers', minutes: null, hours: null, kilometers: 80 });
    expect(data.revenue.toString()).toBe('36');
  });

  it('rejects a service that does not belong to the client (scoped to the user)', async () => {
    const { db } = makeDb({ service: null });
    await expect(caller(db).entries.create({ ...base, clientId: 'other-client' })).rejects.toThrow(
      'does not belong'
    );
    expect(db.service.findFirst.mock.calls[0][0].where).toEqual({
      id: 's1',
      clientId: 'other-client',
      userId: DEFAULT_USER_ID,
    });
    expect(db.revenueEntry.create).not.toHaveBeenCalled();
  });

  it.each([
    ['a date more than a year ahead', { date: '2099-01-01' }],
    ['an impossible date', { date: '2026-02-30' }],
    ['zero minutes', { minutes: 0 }],
    ['more than 24 hours', { minutes: 1441 }],
    ['a fractional duration', { minutes: 1.5 }],
    ['more than 2000 km', { kilometers: 2001 }],
    ['negative km', { kilometers: -1 }],
    ['a description over 500 characters', { description: 'x'.repeat(501) }],
    ['a malformed time', { startTime: '9:00' }],
  ])('rejects %s', async (_label, patch) => {
    const { db } = makeDb();
    await expect(caller(db).entries.create({ ...base, ...patch })).rejects.toThrow();
    expect(db.revenueEntry.create).not.toHaveBeenCalled();
  });

  it('requires a duration or kilometres', async () => {
    const { db } = makeDb();
    await expect(
      caller(db).entries.create({ clientId: 'c1', serviceId: 's1', date: '2026-12-18' })
    ).rejects.toThrow('Enter a duration');
  });
});

describe('hours.entries other operations', () => {
  it('update and delete only touch rows of the signed-in user', async () => {
    const gone = makeDb({ entryExists: false, deleted: 0 });
    await expect(caller(gone.db).entries.update({ ...base, id: 'e9' })).rejects.toThrow(
      'Entry not found'
    );
    expect(gone.db.revenueEntry.findFirst.mock.calls[0][0].where).toEqual({
      id: 'e9',
      userId: DEFAULT_USER_ID,
    });
    await expect(caller(gone.db).entries.delete({ id: 'e9' })).rejects.toThrow('Entry not found');
    expect(gone.db.revenueEntry.deleteMany.mock.calls[0][0].where).toEqual({
      id: 'e9',
      userId: DEFAULT_USER_ID,
      invoiceId: null,
    });
  });

  it.each([
    ['sent', 'void the invoice first', { number: '2026-021', status: 'sent' }],
    ['paid', 'void the invoice first', { number: '2026-004', status: 'paid' }],
    ['draft', 'remove it from the invoice first', { number: null, status: 'draft' }],
  ])('refuses to change or delete an entry on a %s invoice', async (_s, hint, invoice) => {
    const { db } = makeDb();
    db.revenueEntry.findFirst.mockResolvedValue({ id: 'e1', invoiceId: 'i1', invoice });
    db.revenueEntry.deleteMany.mockResolvedValue({ count: 0 });

    await expect(caller(db).entries.update({ ...base, id: 'e1' })).rejects.toThrow(hint);
    await expect(caller(db).entries.delete({ id: 'e1' })).rejects.toThrow(hint);
    expect(db.revenueEntry.update).not.toHaveBeenCalled();
    expect(db.revenueEntry.deleteMany.mock.calls[0][0].where.invoiceId).toBeNull();
  });

  it('update only writes while the entry is still free of an invoice', async () => {
    const { db } = makeDb();
    await caller(db).entries.update({ ...base, id: 'e1' });
    expect(db.revenueEntry.update.mock.calls[0][0].where).toEqual({ id: 'e1', invoiceId: null });
  });

  it('update recomputes the derived fields', async () => {
    const { db } = makeDb();
    await caller(db).entries.update({ ...base, id: 'e1', minutes: 60 });
    const data = db.revenueEntry.update.mock.calls[0][0].data;
    expect(data.hours).toBe(1);
    expect(data.revenue.toString()).toBe('100');
  });

  it('recent is scoped to the user and returns the last used service per client', async () => {
    const { db } = makeDb();
    db.revenueEntry.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ clientId: 'c1', serviceId: 's2' }]);
    const result = await caller(db).entries.recent({ from: '2026-12-14' });
    expect(result.lastServiceByClient).toEqual({ c1: 's2' });
    expect(db.revenueEntry.findMany.mock.calls[0][0].include.invoice).toEqual({
      select: { number: true, status: true },
    });
    for (const call of db.revenueEntry.findMany.mock.calls) {
      expect(call[0].where.userId).toBe(DEFAULT_USER_ID);
    }
    expect(db.revenueEntry.findMany.mock.calls[0][0].where.startTime.gte.toISOString()).toBe(
      '2026-12-14T00:00:00.000Z'
    );
  });
});

describe('hours.clients and services', () => {
  it('lists only the signed-in user clients', async () => {
    const { db } = makeDb();
    await caller(db).clients.list();
    expect(db.client.findMany.mock.calls[0][0].where).toEqual({
      userId: DEFAULT_USER_ID,
      active: true,
    });
  });

  it('renaming a client updates the legacy name on its entries', async () => {
    const { db, tx } = makeDb();
    await caller(db).clients.update({ id: 'c1', name: 'New' });
    expect(tx.revenueEntry.updateMany).toHaveBeenCalledWith({
      where: { clientId: 'c1', userId: DEFAULT_USER_ID },
      data: { client: 'New', clientType: 'BSC' },
    });
  });

  it("refuses to touch another user's client", async () => {
    const { db } = makeDb();
    db.client.findFirst.mockResolvedValue(null);
    await expect(caller(db).clients.archive({ id: 'x', active: false })).rejects.toThrow(
      'Client not found'
    );
    await expect(caller(db).services.create({ clientId: 'x', name: 'Support' })).rejects.toThrow(
      'Client not found'
    );
    expect(db.client.findFirst.mock.calls[0][0].where).toEqual({
      id: 'x',
      userId: DEFAULT_USER_ID,
    });
  });

  it('maps a duplicate name to a readable conflict', async () => {
    const { db } = makeDb();
    db.service.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' })
    );
    await expect(caller(db).services.create({ clientId: 'c1', name: 'Support' })).rejects.toThrow(
      'already has a service'
    );
  });

  it('lists only unmapped services that still have entries to push, scoped to the user', async () => {
    const { db } = makeDb();
    (db.service as unknown as { findMany: unknown }).findMany = vi.fn().mockResolvedValue([
      { id: 's1', name: 'Algemeen', client: { name: 'Acme' }, _count: { entries: 3 } },
      { id: 's2', name: 'Support', client: { name: 'Acme' }, _count: { entries: 0 } },
    ]);
    const result = await caller(db).services.unmapped();
    expect(result).toEqual([{ id: 's1', name: 'Algemeen', clientName: 'Acme', pendingEntries: 3 }]);
    const where = (db.service as unknown as { findMany: { mock: { calls: AnyRow[][] } } }).findMany
      .mock.calls[0][0].where;
    expect(where).toEqual({ userId: DEFAULT_USER_ID, simplicateProjectId: null });
  });

  it('rejects empty Simplicate ids', async () => {
    const { db } = makeDb();
    await expect(
      caller(db).services.update({ id: 's1', simplicateProjectId: '  ' })
    ).rejects.toThrow();
    expect(db.service.update).not.toHaveBeenCalled();
  });

  it('clearing a Simplicate id with null is allowed', async () => {
    const { db } = makeDb();
    db.service.findFirst.mockResolvedValue({ id: 's1', userId: DEFAULT_USER_ID });
    db.service.update.mockResolvedValue({ id: 's1', rate: null });
    await caller(db).services.update({ id: 's1', simplicateProjectId: null });
    expect(db.service.update.mock.calls[0][0].data).toEqual({ simplicateProjectId: null });
  });
});
