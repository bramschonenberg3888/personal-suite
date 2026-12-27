import { describe, it, expect } from 'vitest';
import { buildCostWhere, buildRevenueWhere } from '@/lib/finance/where';

const start = new Date('2026-01-01');
const end = new Date('2026-03-31');

describe('buildRevenueWhere', () => {
  it('scopes to the user with no filters', () => {
    expect(buildRevenueWhere('u1', undefined)).toEqual({ userId: 'u1' });
    expect(buildRevenueWhere('u1', {})).toEqual({ userId: 'u1' });
  });

  it('filters work date by default, with either bound alone', () => {
    expect(buildRevenueWhere('u1', { startDate: start, endDate: end })).toEqual({
      userId: 'u1',
      startTime: { gte: start, lte: end },
    });
    expect(buildRevenueWhere('u1', { endDate: end })).toEqual({
      userId: 'u1',
      startTime: { lte: end },
    });
  });

  it('can filter on invoice date instead', () => {
    expect(buildRevenueWhere('u1', { startDate: start }, { dateField: 'invoiceDate' })).toEqual({
      userId: 'u1',
      invoiceDate: { gte: start },
    });
  });

  it('combines list filters and keeps billable=false', () => {
    expect(
      buildRevenueWhere('u1', {
        clients: ['Acme'],
        types: ['Dev'],
        billable: false,
        statuses: ['Betaald'],
        clientTypes: ['B2B'],
      })
    ).toEqual({
      userId: 'u1',
      client: { in: ['Acme'] },
      type: { in: ['Dev'] },
      billable: false,
      invoiceStatus: { in: ['Betaald'] },
      clientType: { in: ['B2B'] },
    });
  });

  it('ignores empty lists', () => {
    expect(buildRevenueWhere('u1', { clients: [], types: [] })).toEqual({ userId: 'u1' });
  });

  it('lets a client filter replace the base "client not null" condition', () => {
    const base = { client: { not: null } };
    expect(buildRevenueWhere('u1', {}, { base })).toEqual({ userId: 'u1', ...base });
    expect(buildRevenueWhere('u1', { clients: ['Acme'] }, { base })).toEqual({
      userId: 'u1',
      client: { in: ['Acme'] },
    });
  });
});

describe('buildCostWhere', () => {
  it('filters invoice date, VAT section and year', () => {
    expect(
      buildCostWhere('u1', { startDate: start, endDate: end, vatSections: ['5b'], years: [2026] })
    ).toEqual({
      userId: 'u1',
      invoiceDate: { gte: start, lte: end },
      vatSection: { in: ['5b'] },
      year: { in: [2026] },
    });
  });

  it('keeps the base condition when no section filter is given', () => {
    expect(buildCostWhere('u1', undefined, { vatSection: { not: null } })).toEqual({
      userId: 'u1',
      vatSection: { not: null },
    });
  });
});
