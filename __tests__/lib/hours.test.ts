import { describe, it, expect } from 'vitest';
import { deriveEntryFields } from '@/lib/finance/hours';
import { isoWeek } from '@/lib/finance/iso-week';

const at = (iso: string) => new Date(`${iso}Z`);

describe('deriveEntryFields', () => {
  it('matches a stored Notion row (3h at 55)', () => {
    const d = deriveEntryFields({
      start: at('2026-12-18T09:00:00'),
      minutes: 180,
      billable: true,
      rate: 55,
    });
    expect(d).toMatchObject({
      hours: 3,
      year: 2026,
      quarter: 'Q4',
      month: 'December',
      monthNumber: 12,
      week: 51,
    });
    expect(d.revenue.toString()).toBe('165');
    expect(d.taxReservation.toString()).toBe('61.05');
    expect(d.netIncome.toString()).toBe('103.95');
  });

  it('rounds tax and net separately from revenue, like Notion (5.5h at 55)', () => {
    const d = deriveEntryFields({
      start: at('2026-12-09T08:30:00'),
      minutes: 330,
      billable: true,
      rate: 55,
    });
    expect(d.revenue.toString()).toBe('302.5');
    expect(d.taxReservation.toString()).toBe('111.93');
    expect(d.netIncome.toString()).toBe('190.58');
  });

  it('computes revenue from exact minutes, not rounded hours', () => {
    const d = deriveEntryFields({
      start: at('2026-03-02T10:00:00'),
      minutes: 20,
      billable: true,
      rate: 110,
    });
    expect(d.revenue.toString()).toBe('36.67');
    expect(d.hours).toBe(0.3333);
  });

  it('gives a non-billable entry zero revenue even when a rate is passed', () => {
    const d = deriveEntryFields({
      start: at('2026-02-17T14:30:00'),
      minutes: 60,
      billable: false,
      rate: 55,
    });
    expect(d.revenue.toString()).toBe('0');
    expect(d.taxReservation.toString()).toBe('0');
    expect(d.netIncome.toString()).toBe('0');
    expect(d.hours).toBe(1);
  });

  it('treats a missing rate as zero revenue', () => {
    const d = deriveEntryFields({ start: at('2026-02-17T14:30:00'), minutes: 60, billable: true });
    expect(d.revenue.toString()).toBe('0');
  });

  it('uses the per-kilometre rate for a kilometres-only entry', () => {
    const d = deriveEntryFields({
      start: at('2026-12-07T00:00:00'),
      kilometers: 80,
      billable: true,
      rate: 0.45,
    });
    expect(d.hours).toBeNull();
    expect(d.revenue.toString()).toBe('36');
    expect(d.taxReservation.toString()).toBe('13.32');
    expect(d.netIncome.toString()).toBe('22.68');
  });

  it('earns on hours only when an entry has both hours and kilometres', () => {
    const d = deriveEntryFields({
      start: at('2026-12-07T09:00:00'),
      minutes: 60,
      kilometers: 80,
      billable: true,
      rate: 100,
    });
    expect(d.revenue.toString()).toBe('100');
  });

  it('rounds half up like the stored data (2.5h at 55 -> tax 50.88)', () => {
    const d = deriveEntryFields({
      start: at('2026-12-02T08:00:00'),
      minutes: 150,
      billable: true,
      rate: 55,
    });
    expect(d.taxReservation.toString()).toBe('50.88');
    expect(d.netIncome.toString()).toBe('86.63');
  });

  it.each([
    ['2026-01-01T00:00:00', 'Q1', 'Januari', 1],
    ['2026-03-31T23:59:00', 'Q1', 'Maart', 3],
    ['2026-04-01T00:00:00', 'Q2', 'April', 4],
    ['2026-05-02T10:00:00', 'Q2', 'Mei', 5],
    ['2026-06-30T12:00:00', 'Q2', 'Juni', 6],
    ['2026-07-01T00:00:00', 'Q3', 'Juli', 7],
    ['2026-10-01T00:00:00', 'Q4', 'Oktober', 10],
    ['2026-12-31T23:59:00', 'Q4', 'December', 12],
  ])('labels %s as %s %s', (iso, quarter, month, monthNumber) => {
    const d = deriveEntryFields({ start: at(iso), minutes: 60, billable: true, rate: 1 });
    expect(d.quarter).toBe(quarter);
    expect(d.month).toBe(month);
    expect(d.monthNumber).toBe(monthNumber);
  });

  it('uses the calendar year of the start for year', () => {
    // ISO week 1 of 2026 starts on 29 Dec 2025
    const d = deriveEntryFields({ start: at('2025-12-29T09:00:00'), minutes: 60, billable: true });
    expect(d.year).toBe(2025);
    expect(d.week).toBe(1);
  });
});

describe('isoWeek', () => {
  it.each([
    ['2024-12-30', 1],
    ['2025-01-01', 1],
    ['2025-01-07', 2],
    ['2025-12-28', 52],
    ['2025-12-29', 1],
    ['2026-01-04', 1],
    ['2026-01-05', 2],
    ['2026-12-31', 53],
    ['2027-01-03', 53],
    ['2027-01-04', 1],
    ['2024-09-30', 40],
    ['2026-12-18', 51],
  ])('%s is week %i', (date, week) => {
    expect(isoWeek(at(`${date}T12:00:00`))).toBe(week);
  });
});
