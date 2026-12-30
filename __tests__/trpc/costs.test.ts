import { describe, it, expect } from 'vitest';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { costsRouter } from '@/trpc/routers/costs';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';
import { makeSession } from '../helpers/auth-session';

type Row = Record<string, any>;
const dec = (v: string | number) => new Prisma.Decimal(String(v));

function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return (cond as Row[]).some((w) => matches(row, w));
    const value = row[key] ?? null;
    if (Prisma.Decimal.isDecimal(cond)) return value !== null && dec(value).equals(cond);
    if (cond instanceof Date) return value?.getTime() === cond.getTime();
    if (cond && typeof cond === 'object') {
      if ('in' in cond) return cond.in.includes(value);
      if ('not' in cond) return value !== cond.not;
      throw new Error(`Unsupported condition on ${key}`);
    }
    return value === cond;
  });
}

const supplier = (id: string, name: string, overrides: Row = {}): Row => ({
  id,
  userId: DEFAULT_USER_ID,
  name,
  aliases: [],
  defaultVatSection: null,
  defaultCategory: null,
  active: true,
  ...overrides,
});

const cost = (id: string, overrides: Row = {}): Row => ({
  id,
  userId: DEFAULT_USER_ID,
  supplierId: 's1',
  name: 'Anthropic',
  invoiceDate: new Date('2026-06-06T00:00:00Z'),
  year: 2026,
  quarter: 'Q2',
  amountExclVat: dec(90),
  vat: dec(0),
  vatSection: '4a',
  category: 'software',
  ...overrides,
});

// Just enough of Prisma for the costs router, with rollback on throw and the supplier foreign key.
function makeDb(seed: { suppliers?: Row[]; costs?: Row[] } = {}) {
  const state = {
    suppliers: seed.suppliers ?? [
      supplier('s1', 'Anthropic', { aliases: ['Anthropic, PBC'], defaultVatSection: '4a' }),
      supplier('s2', 'Lenovo'),
    ],
    costs: seed.costs ?? [],
  };
  let ids = 0;

  const table = (key: 'suppliers' | 'costs', defaults: Row) => ({
    findFirst: async ({ where }: Row) => state[key].find((r) => matches(r, where)) ?? null,
    findMany: async ({ where }: Row) =>
      state[key]
        .filter((r) => matches(r, where))
        .map((r) => ({
          ...r,
          _count: { costs: state.costs.filter((c) => c.supplierId === r.id).length },
        })),
    create: async ({ data }: Row) => {
      const row = { id: `${key}-${++ids}`, ...defaults, ...data };
      state[key].push(row);
      return { ...row };
    },
    update: async ({ where, data }: Row) => {
      state[key] = state[key].map((r) => (r.id === where.id ? { ...r, ...data } : r));
      return { ...state[key].find((r) => r.id === where.id) };
    },
    updateMany: async ({ where, data }: Row) => {
      const hits = state[key].filter((r) => matches(r, where)).map((r) => r.id);
      state[key] = state[key].map((r) => (hits.includes(r.id) ? { ...r, ...data } : r));
      return { count: hits.length };
    },
    deleteMany: async ({ where }: Row) => {
      const before = state[key].length;
      state[key] = state[key].filter((r) => !matches(r, where));
      return { count: before - state[key].length };
    },
  });

  const db: any = {
    supplier: {
      ...table('suppliers', { aliases: [], active: true }),
      delete: async ({ where }: Row) => {
        if (state.costs.some((c) => c.supplierId === where.id)) throw new Error('foreign key');
        state.suppliers = state.suppliers.filter((s) => s.id !== where.id);
      },
    },
    costEntry: table('costs', { notionPageId: null }),
    $transaction: async (fn: (_tx: unknown) => Promise<unknown>) => {
      const snapshot = { suppliers: [...state.suppliers], costs: [...state.costs] };
      try {
        return await fn(db);
      } catch (error) {
        Object.assign(state, snapshot);
        throw error;
      }
    },
  };
  return { db, state };
}

const caller = (db: unknown) =>
  createCallerFactory(costsRouter)({
    userId: DEFAULT_USER_ID,
    db: db as PrismaClient,
    session: makeSession(),
  });

const input = {
  supplier: 'Anthropic',
  date: '2026-07-10',
  amountExclVat: 90,
  vat: 0,
  vatSection: '4a' as const,
  category: 'software' as const,
};

describe('costs.entries.create', () => {
  it('saves a cost without a Notion id and returns plain numbers', async () => {
    const { db, state } = makeDb();
    const row = await caller(db).entries.create({ ...input, amountExclVat: 71.225 });

    expect(row).toMatchObject({ amountExclVat: 71.23, vat: 0, name: 'Anthropic', year: 2026 });
    expect(state.costs).toHaveLength(1);
    expect(state.costs[0]).toMatchObject({
      userId: DEFAULT_USER_ID,
      notionPageId: null,
      supplierId: 's1',
      quarter: 'Q3',
      description: null,
    });
    expect(state.costs[0].invoiceDate.toISOString()).toBe('2026-07-10T00:00:00.000Z');
  });

  it.each([
    ['2025-12-31', 2025, 'Q4'],
    ['2026-01-01', 2026, 'Q1'],
    ['2026-03-31', 2026, 'Q1'],
    ['2026-04-01', 2026, 'Q2'],
  ])('puts %s in %i %s', async (date, year, quarter) => {
    const { db } = makeDb();
    expect(await caller(db).entries.create({ ...input, date })).toMatchObject({ year, quarter });
  });

  it('uses the known supplier when the invoice carries an alias', async () => {
    const { db, state } = makeDb();
    const row = await caller(db).entries.create({ ...input, supplier: ' anthropic,  PBC ' });
    expect(row).toMatchObject({ supplierId: 's1', name: 'Anthropic' });
    expect(state.suppliers).toHaveLength(2);
  });

  it('creates an unknown supplier with the choices of its first cost as defaults', async () => {
    const { db, state } = makeDb();
    const row = await caller(db).entries.create({
      ...input,
      supplier: '  Neon\u00a0Inc ',
      category: 'office',
    });
    const created = state.suppliers.find((s) => s.name === 'Neon Inc');
    expect(created).toMatchObject({
      userId: DEFAULT_USER_ID,
      defaultVatSection: '4a',
      defaultCategory: 'office',
    });
    expect(row.supplierId).toBe(created?.id);
  });

  it('refuses the same supplier, date and amount, unless allowed', async () => {
    const { db, state } = makeDb({ costs: [cost('c1')] });
    const same = { ...input, supplier: 'Anthropic, PBC', date: '2026-06-06' };

    await expect(caller(db).entries.create(same)).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(state.costs).toHaveLength(1);

    await caller(db).entries.create({ ...same, allowDuplicate: true });
    expect(state.costs).toHaveLength(2);
    await caller(db).entries.create({ ...same, amountExclVat: 90.01 });
    expect(state.costs).toHaveLength(3);
  });

  it('accepts a credit note', async () => {
    const { db } = makeDb();
    const row = await caller(db).entries.create({
      ...input,
      amountExclVat: -100,
      vat: -21,
      vatSection: '5b',
    });
    expect(row).toMatchObject({ amountExclVat: -100, vat: -21 });
  });

  it.each([
    ['VAT on a cost without VAT', { vatSection: 'none', vat: 1 }],
    ['an old VAT label', { vatSection: '5b. Voorbelasting' }],
    ['an unknown category', { category: 'travel' }],
    ['a date that does not exist', { date: '2026-02-30' }],
    ['a date far in the future', { date: '2099-01-01' }],
    ['an amount that is too large', { amountExclVat: 100_001 }],
    ['an empty supplier', { supplier: ' \u200b ' }],
  ])('rejects %s', async (_name, bad) => {
    const { db, state } = makeDb();
    await expect(caller(db).entries.create({ ...input, ...bad } as never)).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(state.costs).toHaveLength(0);
    expect(state.suppliers).toHaveLength(2);
  });
});

describe('costs.entries.update and delete', () => {
  it('changes the cost and moves it to another quarter and supplier', async () => {
    const { db, state } = makeDb({ costs: [cost('c1'), cost('c2')] });
    const row = await caller(db).entries.update({
      ...input,
      id: 'c1',
      supplier: 'lenovo',
      date: '2025-10-01',
      vatSection: '5b',
      vat: 18.9,
    });
    expect(row).toMatchObject({ supplierId: 's2', name: 'Lenovo', year: 2025, quarter: 'Q4' });
    expect(row.vat).toBe(18.9);
    expect(state.costs[1]).toMatchObject({ id: 'c2', supplierId: 's1', year: 2026 });
  });

  it('applies the no-VAT rule to updates too', async () => {
    const { db } = makeDb({ costs: [cost('c1')] });
    await expect(
      caller(db).entries.update({ ...input, id: 'c1', vatSection: 'none', vat: 5 })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('deletes only the given cost', async () => {
    const { db, state } = makeDb({ costs: [cost('c1'), cost('c2')] });
    await caller(db).entries.delete({ id: 'c1' });
    expect(state.costs.map((c) => c.id)).toEqual(['c2']);
  });
});

describe("another user's rows", () => {
  const other = { userId: 'someone-else' };
  const make = () =>
    makeDb({
      suppliers: [supplier('s1', 'Anthropic'), supplier('x1', 'Secret', other)],
      costs: [cost('x', { ...other, supplierId: 'x1' })],
    });

  it('are not listed, changed or deleted', async () => {
    const { db, state } = make();
    const api = caller(db);
    const notFound = { code: 'NOT_FOUND' };

    expect(await api.entries.list()).toEqual([]);
    expect((await api.suppliers.list()).map((s) => s.name)).toEqual(['Anthropic']);
    await expect(api.entries.update({ ...input, id: 'x' })).rejects.toMatchObject(notFound);
    await expect(api.entries.delete({ id: 'x' })).rejects.toMatchObject(notFound);
    await expect(api.suppliers.update({ id: 'x1', name: 'Mine' })).rejects.toMatchObject(notFound);
    await expect(api.suppliers.merge({ sourceId: 'x1', targetId: 's1' })).rejects.toMatchObject(
      notFound
    );
    await expect(api.suppliers.merge({ sourceId: 's1', targetId: 'x1' })).rejects.toMatchObject(
      notFound
    );
    expect(state.costs[0]).toMatchObject({ ...other, supplierId: 'x1' });
  });

  it('are never matched when a cost names their supplier', async () => {
    const { db } = make();
    const row = await caller(db).entries.create({ ...input, supplier: 'Secret' });
    expect(row.supplierId).not.toBe('x1');
  });
});

describe('costs.suppliers', () => {
  it('renames the supplier on its costs and keeps the old name as an alias', async () => {
    const { db, state } = makeDb({ costs: [cost('c1'), cost('c2', { supplierId: 's2' })] });
    await caller(db).suppliers.update({ id: 's1', name: 'Claude' });
    expect(state.suppliers[0]).toMatchObject({
      name: 'Claude',
      aliases: ['Anthropic, PBC', 'Anthropic'],
      defaultVatSection: '4a',
    });
    expect(state.costs.map((c) => c.name)).toEqual(['Claude', 'Anthropic']);
  });

  it('changes defaults without touching the name, aliases or existing costs', async () => {
    const { db, state } = makeDb({ costs: [cost('c1')] });
    await caller(db).suppliers.update({ id: 's1', defaultVatSection: null, active: false });
    expect(state.suppliers[0]).toMatchObject({
      name: 'Anthropic',
      aliases: ['Anthropic, PBC'],
      defaultVatSection: null,
      active: false,
    });
    expect(state.costs[0]).toMatchObject({ vatSection: '4a', name: 'Anthropic' });
  });

  it('refuses a name or alias that another supplier uses', async () => {
    const { db, state } = makeDb();
    for (const name of ['ANTHROPIC', 'anthropic, pbc']) {
      await expect(caller(db).suppliers.update({ id: 's2', name })).rejects.toMatchObject({
        code: 'CONFLICT',
      });
    }
    expect(state.suppliers[1].name).toBe('Lenovo');
  });

  it('merge moves all costs and names to the target and removes the source', async () => {
    const { db, state } = makeDb({
      suppliers: [
        supplier('s1', 'Anthropic', { aliases: ['Claude.ai'] }),
        supplier('s2', 'Anthropic, PBC', { aliases: ['Anthropic Ireland', 'anthropic'] }),
      ],
      costs: [cost('c1'), cost('c2', { supplierId: 's2', name: 'Anthropic, PBC' })],
    });
    expect(await caller(db).suppliers.merge({ sourceId: 's2', targetId: 's1' })).toEqual({
      moved: 1,
    });
    expect(state.suppliers).toHaveLength(1);
    expect(state.suppliers[0].aliases).toEqual([
      'Claude.ai',
      'Anthropic, PBC',
      'Anthropic Ireland',
    ]);
    expect(state.costs.map((c) => [c.supplierId, c.name])).toEqual([
      ['s1', 'Anthropic'],
      ['s1', 'Anthropic'],
    ]);
  });

  it('refuses to merge a supplier with itself', async () => {
    const { db, state } = makeDb();
    await expect(
      caller(db).suppliers.merge({ sourceId: 's1', targetId: 's1' })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(state.suppliers).toHaveLength(2);
  });
});

describe('costs.entries.btwByQuarter', () => {
  it('splits 4a from regular VAT per quarter and skips costs without a quarter', async () => {
    const { db } = makeDb({
      costs: [
        cost('a', { vatSection: '4a', amountExclVat: dec(100), vat: null }),
        cost('b', { vatSection: '4a', amountExclVat: dec(20), vat: dec('3.85') }),
        cost('c', { vatSection: '5b', amountExclVat: dec(100), vat: dec(21) }),
        cost('d', { vatSection: 'none', amountExclVat: dec(8), vat: dec(0) }),
        cost('e', { vatSection: '5b', vat: dec('2.09'), year: 2026, quarter: 'Q1' }),
        cost('f', { vatSection: '5b', vat: dec(99), year: null, quarter: null }),
      ],
    });
    expect(await caller(db).entries.btwByQuarter()).toEqual([
      { year: 2026, quarter: 'Q1', regularVat: 2.09, section4aAmount: 0, section4aVat: 0 },
      { year: 2026, quarter: 'Q2', regularVat: 21, section4aAmount: 120, section4aVat: 24.85 },
    ]);
  });
});
