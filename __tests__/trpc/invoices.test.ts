import { describe, it, expect } from 'vitest';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { invoicesRouter } from '@/trpc/routers/invoices';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';
import { makeSession } from '../helpers/auth-session';

type Row = Record<string, any>;
const dec = (v: string | number) => new Prisma.Decimal(String(v));

function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return (cond as Row[]).some((w) => matches(row, w));
    const value = row[key];
    if (
      cond &&
      typeof cond === 'object' &&
      !Prisma.Decimal.isDecimal(cond) &&
      !(cond instanceof Date)
    ) {
      if ('in' in cond) return cond.in.includes(value);
      if ('gt' in cond) return value != null && dec(value).gt(cond.gt);
      if ('startsWith' in cond)
        return typeof value === 'string' && value.startsWith(cond.startsWith);
      return true;
    }
    return value === cond;
  });
}

// Just enough of Prisma for the invoice router, with unique(userId, number) and rollback on throw.
function makeDb(seed: { entries?: Row[]; invoices?: Row[]; clients?: Row[] } = {}) {
  const state = {
    clients: seed.clients ?? [
      { id: 'c1', userId: DEFAULT_USER_ID, name: 'Acme', clientType: 'SCEX' },
    ],
    invoices: seed.invoices ?? [],
    entries: seed.entries ?? [],
  };
  let ids = 0;
  const hooks = { hideNumbersOnce: false };

  const uniqueNumber = (userId: string, number: string | null, selfId?: string) => {
    if (
      number &&
      state.invoices.some((i) => i.userId === userId && i.number === number && i.id !== selfId)
    ) {
      throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      });
    }
  };

  const withInclude = (row: Row, include?: Row) =>
    include
      ? {
          ...row,
          client: state.clients.find((c) => c.id === row.clientId),
          _count: { entries: state.entries.filter((e) => e.invoiceId === row.id).length },
        }
      : { ...row };

  const db: any = {
    client: {
      findFirst: async ({ where }: Row) => state.clients.find((c) => matches(c, where)) ?? null,
    },
    invoice: {
      create: async ({ data }: Row) => {
        const row = {
          id: `draft${++ids}`,
          number: null,
          issueDate: null,
          dueDate: null,
          paidAt: null,
          status: 'draft',
          vatRate: dec('0.21'),
          amountExclVat: dec(0),
          vatAmount: dec(0),
          amountInclVat: dec(0),
          taxReservation: dec(0),
          notes: null,
          ...data,
        };
        state.invoices.push(row);
        return { ...row };
      },
      findFirst: async ({ where }: Row) => {
        const row = state.invoices.find((i) => matches(i, where));
        return row ? { ...row } : null;
      },
      findMany: async ({ where, include }: Row) => {
        if (hooks.hideNumbersOnce && where?.number) {
          hooks.hideNumbersOnce = false;
          return [];
        }
        return state.invoices.filter((i) => matches(i, where)).map((i) => withInclude(i, include));
      },
      update: async ({ where, data }: Row) => {
        const row = state.invoices.find((i) => i.id === where.id)!;
        uniqueNumber(row.userId, data.number ?? null, row.id);
        Object.assign(row, data);
        return { ...row };
      },
      updateMany: async ({ where, data }: Row) => {
        const rows = state.invoices.filter((i) => matches(i, where));
        for (const row of rows) {
          uniqueNumber(row.userId, data.number ?? null, row.id);
          Object.assign(row, data);
        }
        return { count: rows.length };
      },
      deleteMany: async ({ where }: Row) => {
        const rows = state.invoices.filter((i) => matches(i, where));
        for (const row of rows) {
          state.invoices.splice(state.invoices.indexOf(row), 1);
          for (const e of state.entries) if (e.invoiceId === row.id) e.invoiceId = null;
        }
        return { count: rows.length };
      },
    },
    revenueEntry: {
      findMany: async ({ where }: Row) =>
        state.entries.filter((e) => matches(e, where)).map((e) => ({ ...e })),
      updateMany: async ({ where, data }: Row) => {
        const rows = state.entries.filter((e) => matches(e, where));
        for (const row of rows) Object.assign(row, data);
        return { count: rows.length };
      },
    },
    $transaction: async (fn: (_tx: unknown) => Promise<unknown>) => {
      // Decimals are immutable, so copying each row is enough to roll back
      const copy = (rows: Row[]) => rows.map((r) => ({ ...r }));
      const snapshot = {
        clients: copy(state.clients),
        invoices: copy(state.invoices),
        entries: copy(state.entries),
      };
      try {
        return await fn(db);
      } catch (error) {
        state.clients = snapshot.clients;
        state.invoices = snapshot.invoices;
        state.entries = snapshot.entries;
        throw error;
      }
    },
  };
  return { db, state, hooks };
}

const entry = (id: string, overrides: Row = {}): Row => ({
  id,
  userId: DEFAULT_USER_ID,
  clientId: 'c1',
  billable: true,
  revenue: dec('165'),
  taxReservation: dec('61.05'),
  invoiceId: null,
  ...overrides,
});

const sentInvoice = (id: string, number: string, overrides: Row = {}): Row => ({
  id,
  userId: DEFAULT_USER_ID,
  clientId: 'c1',
  number,
  status: 'sent',
  issueDate: new Date('2026-12-01T00:00:00Z'),
  dueDate: new Date('2026-12-31T00:00:00Z'),
  paidAt: null,
  vatRate: dec('0.21'),
  amountExclVat: dec(100),
  vatAmount: dec(21),
  amountInclVat: dec(121),
  taxReservation: dec(37),
  notes: null,
  ...overrides,
});

function caller(db: unknown) {
  return createCallerFactory(invoicesRouter)({
    userId: DEFAULT_USER_ID,
    db: db as PrismaClient,
    session: makeSession(),
  });
}

const reject = (promise: Promise<unknown>, message: RegExp) =>
  expect(promise).rejects.toThrow(message);

describe('invoices.createDraft', () => {
  it('links the entries and stores totals with 21% VAT by default', async () => {
    const { db, state } = makeDb({
      entries: [entry('e1'), entry('e2', { revenue: dec('302.5'), taxReservation: dec('111.93') })],
    });
    const draft = await caller(db).createDraft({ clientId: 'c1', entryIds: ['e1', 'e2'] });

    expect(draft).toMatchObject({
      status: 'draft',
      number: null,
      vatRate: 0.21,
      amountExclVat: 467.5,
      vatAmount: 98.18,
      amountInclVat: 565.68,
      taxReservation: 172.98,
    });
    expect(state.entries.every((e) => e.invoiceId === draft.id)).toBe(true);
  });

  it('accepts a 0% VAT rate', async () => {
    const { db } = makeDb({ entries: [entry('e1')] });
    const draft = await caller(db).createDraft({ clientId: 'c1', entryIds: ['e1'], vatRate: 0 });
    expect(draft).toMatchObject({ vatRate: 0, vatAmount: 0, amountInclVat: 165 });
  });

  it.each([
    ['another client', entry('e1', { clientId: 'c2' }), /different client/],
    ['already invoiced', entry('e1', { invoiceId: 'other' }), /already on another invoice/],
    ['non-billable', entry('e1', { billable: false }), /non-billable/],
    ['without revenue', entry('e1', { revenue: null }), /without revenue/],
    ['with zero revenue', entry('e1', { revenue: dec(0) }), /without revenue/],
    ["another user's", entry('e1', { userId: 'someone-else' }), /not found/],
  ])('rejects an entry that is %s, leaving nothing behind', async (_label, bad, message) => {
    const { db, state } = makeDb({ entries: [entry('e0'), bad] });
    await reject(caller(db).createDraft({ clientId: 'c1', entryIds: ['e0', 'e1'] }), message);
    expect(state.invoices).toHaveLength(0);
    expect(state.entries.find((e) => e.id === 'e0')!.invoiceId).toBeNull();
  });

  it('rejects a client that is not yours', async () => {
    const { db } = makeDb({
      entries: [entry('e1')],
      clients: [{ id: 'c1', userId: 'someone-else', name: 'X' }],
    });
    await reject(caller(db).createDraft({ clientId: 'c1', entryIds: ['e1'] }), /Client not found/);
  });
});

describe('invoices.update', () => {
  it('adds and removes entries and recomputes the totals', async () => {
    const { db, state } = makeDb({ entries: [entry('e1'), entry('e2')] });
    const api = caller(db);
    const draft = await api.createDraft({ clientId: 'c1', entryIds: ['e1'] });

    const added = await api.update({ id: draft.id, addEntryIds: ['e2'], vatRate: 0.09 });
    expect(added).toMatchObject({ amountExclVat: 330, vatAmount: 29.7, vatRate: 0.09 });

    const removed = await api.update({
      id: draft.id,
      removeEntryIds: ['e1'],
      dueDate: '2027-01-31',
    });
    expect(removed).toMatchObject({ amountExclVat: 165 });
    expect(state.entries.find((e) => e.id === 'e1')!.invoiceId).toBeNull();
  });

  it('refuses to empty a draft', async () => {
    const { db, state } = makeDb({ entries: [entry('e1')] });
    const api = caller(db);
    const draft = await api.createDraft({ clientId: 'c1', entryIds: ['e1'] });
    await reject(api.update({ id: draft.id, removeEntryIds: ['e1'] }), /at least one entry/);
    expect(state.entries[0].invoiceId).toBe(draft.id);
  });

  it('refuses to edit an invoice that is not a draft', async () => {
    const { db } = makeDb({ invoices: [sentInvoice('i9', '2026-001')] });
    await reject(caller(db).update({ id: 'i9', notes: 'x' }), /sent invoice cannot be edited/);
  });
});

describe('invoices.issue', () => {
  const issueInput = { issueDate: '2026-12-28', dueDate: '2027-01-27' };

  it('assigns the next number of the year, freezes the totals and sets sent', async () => {
    const { db } = makeDb({
      entries: [entry('e1')],
      invoices: [sentInvoice('i1', '2026-020'), sentInvoice('i2', '2025-099')],
    });
    const api = caller(db);
    const draft = await api.createDraft({ clientId: 'c1', entryIds: ['e1'] });
    const sent = await api.issue({ id: draft.id, ...issueInput });

    expect(sent).toMatchObject({
      number: '2026-021',
      status: 'sent',
      amountExclVat: 165,
      vatAmount: 34.65,
    });
    expect(sent.issueDate).toEqual(new Date('2026-12-28T00:00:00Z'));
    expect(sent.dueDate).toEqual(new Date('2027-01-27T00:00:00Z'));
  });

  it('starts a new year at 001', async () => {
    const { db } = makeDb({ entries: [entry('e1')], invoices: [sentInvoice('i1', '2026-020')] });
    const api = caller(db);
    const draft = await api.createDraft({ clientId: 'c1', entryIds: ['e1'] });
    const sent = await api.issue({ id: draft.id, issueDate: '2027-01-04', dueDate: '2027-02-03' });
    expect(sent.number).toBe('2027-001');
  });

  it('keeps the number of a voided invoice used', async () => {
    const { db } = makeDb({ entries: [entry('e1'), entry('e2')] });
    const api = caller(db);
    const first = await api.issue({
      id: (await api.createDraft({ clientId: 'c1', entryIds: ['e1'] })).id,
      ...issueInput,
    });
    await api.void({ id: first.id });
    const second = await api.issue({
      id: (await api.createDraft({ clientId: 'c1', entryIds: ['e2'] })).id,
      ...issueInput,
    });
    expect([first.number, second.number]).toEqual(['2026-001', '2026-002']);
  });

  it('retries when another invoice took the number in the meantime', async () => {
    const { db, hooks } = makeDb({
      entries: [entry('e1')],
      invoices: [sentInvoice('i1', '2026-001')],
    });
    const api = caller(db);
    const draft = await api.createDraft({ clientId: 'c1', entryIds: ['e1'] });
    hooks.hideNumbersOnce = true; // first attempt computes 2026-001 again and hits the unique index
    const sent = await api.issue({ id: draft.id, ...issueInput });
    expect(sent.number).toBe('2026-002');
  });

  it('rejects a due date before the invoice date and a second send', async () => {
    const { db } = makeDb({ entries: [entry('e1')] });
    const api = caller(db);
    const draft = await api.createDraft({ clientId: 'c1', entryIds: ['e1'] });
    await reject(
      api.issue({ id: draft.id, issueDate: '2026-12-28', dueDate: '2026-12-01' }),
      /due date/
    );
    await api.issue({ id: draft.id, ...issueInput });
    await reject(api.issue({ id: draft.id, ...issueInput }), /sent invoice cannot be sent/);
  });

  it("cannot touch another user's invoice", async () => {
    const { db } = makeDb({
      invoices: [
        { ...sentInvoice('i1', '2026-001'), userId: 'someone-else', status: 'draft', number: null },
      ],
    });
    await reject(caller(db).issue({ id: 'i1', ...issueInput }), /not found/);
  });
});

describe('invoices.nextNumber', () => {
  it('previews the number without using it', async () => {
    const { db, state } = makeDb({ invoices: [sentInvoice('i1', '2026-020')] });
    const api = caller(db);
    expect(await api.nextNumber({ issueDate: '2026-12-28' })).toEqual({ number: '2026-021' });
    expect(await api.nextNumber({ issueDate: '2027-01-04' })).toEqual({ number: '2027-001' });
    expect(state.invoices).toHaveLength(1);
  });
});

describe('invoices.markPaid and void', () => {
  it('goes sent -> paid, and paid cannot be marked again', async () => {
    const { db } = makeDb({ invoices: [sentInvoice('i1', '2026-001')] });
    const api = caller(db);
    const paid = await api.markPaid({ id: 'i1', paidAt: '2026-12-20' });
    expect(paid).toMatchObject({ status: 'paid', paidAt: new Date('2026-12-20T00:00:00Z') });
    await reject(api.markPaid({ id: 'i1', paidAt: '2026-12-21' }), /paid invoice cannot be marked/);
  });

  it('cannot pay a draft', async () => {
    const { db } = makeDb({
      invoices: [sentInvoice('i1', '2026-001', { status: 'draft', number: null })],
    });
    await reject(
      caller(db).markPaid({ id: 'i1', paidAt: '2026-12-20' }),
      /draft invoice cannot be marked/
    );
  });

  it('voids a sent or paid invoice, releases its entries and keeps the number', async () => {
    for (const status of ['sent', 'paid']) {
      const { db, state } = makeDb({
        invoices: [sentInvoice('i1', '2026-001', { status })],
        entries: [entry('e1', { invoiceId: 'i1' })],
      });
      const voided = await caller(db).void({ id: 'i1' });
      expect(voided).toMatchObject({ status: 'void', number: '2026-001' });
      expect(state.entries[0].invoiceId).toBeNull();
    }
  });

  it('cannot void a draft or an already void invoice', async () => {
    const { db } = makeDb({
      invoices: [
        sentInvoice('i1', '2026-001', { status: 'draft', number: null }),
        sentInvoice('i2', '2026-002', { status: 'void' }),
      ],
    });
    await reject(caller(db).void({ id: 'i1' }), /draft invoice cannot be voided/);
    await reject(caller(db).void({ id: 'i2' }), /void invoice cannot be voided/);
  });
});

describe('invoices.deleteDraft', () => {
  it('deletes a draft and frees its entries', async () => {
    const { db, state } = makeDb({ entries: [entry('e1')] });
    const api = caller(db);
    const draft = await api.createDraft({ clientId: 'c1', entryIds: ['e1'] });
    await api.deleteDraft({ id: draft.id });
    expect(state.invoices).toHaveLength(0);
    expect(state.entries[0].invoiceId).toBeNull();
  });

  it('refuses a sent invoice', async () => {
    const { db, state } = makeDb({ invoices: [sentInvoice('i1', '2026-001')] });
    await reject(caller(db).deleteDraft({ id: 'i1' }), /Only a draft can be deleted/);
    expect(state.invoices).toHaveLength(1);
  });
});

describe('invoices.list and uninvoiced', () => {
  it('only shows your own invoices and flags overdue ones', async () => {
    const { db } = makeDb({
      invoices: [
        sentInvoice('i1', '2026-001', { dueDate: new Date('2020-01-01T00:00:00Z') }),
        sentInvoice('i2', '2026-002', { dueDate: new Date('2999-01-01T00:00:00Z') }),
        sentInvoice('i3', '2026-003', { userId: 'someone-else' }),
      ],
    });
    const list = await caller(db).list();
    expect(list.map((i) => [i.number, i.overdue])).toEqual([
      ['2026-001', true],
      ['2026-002', false],
    ]);
    expect(list[0]).toMatchObject({ clientName: 'Acme', clientType: 'SCEX', amountExclVat: 100 });
  });

  it('lists only free, billable entries with revenue for the picker', async () => {
    const { db } = makeDb({
      entries: [
        entry('e1'),
        entry('e2', { invoiceId: 'i1' }),
        entry('e3', { billable: false }),
        entry('e4', { revenue: dec(0) }),
        entry('e5', { clientId: 'c2' }),
        entry('e6', { userId: 'someone-else' }),
      ],
    });
    const rows = await caller(db).uninvoiced({ clientId: 'c1' });
    expect(rows.map((e) => e.id)).toEqual(['e1']);
  });
});
