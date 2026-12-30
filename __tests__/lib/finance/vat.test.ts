import { describe, it, expect } from 'vitest';
import { Prisma } from '@/generated/prisma/client';
import { btwQuarterSummary, quarterNumber, quarterOf, section4aVat } from '@/lib/finance/vat';

describe('quarters', () => {
  it('puts 31 March in Q1 and 1 April in Q2', () => {
    expect(quarterOf(new Date(2026, 2, 31, 23, 59))).toBe('Q1');
    expect(quarterOf(new Date(2026, 3, 1, 0, 0))).toBe('Q2');
  });

  it('covers the year boundaries', () => {
    expect(quarterNumber(new Date(2026, 0, 1))).toBe(1);
    expect(quarterNumber(new Date(2026, 5, 30))).toBe(2);
    expect(quarterNumber(new Date(2026, 6, 1))).toBe(3);
    expect(quarterNumber(new Date(2026, 11, 31))).toBe(4);
  });
});

describe('section4aVat', () => {
  const d = (v: string) => new Prisma.Decimal(v);

  it('uses the VAT on the invoice when there is one', () => {
    expect(section4aVat(d('100.00'), d('19.00')).toFixed(2)).toBe('19.00');
  });

  it('self-assesses 21% when no VAT is stored', () => {
    expect(section4aVat(d('100.00'), d('0')).toFixed(2)).toBe('21.00');
    expect(section4aVat(d('12.34'), d('0')).toString()).toBe('2.5914');
  });
});

describe('btwQuarterSummary', () => {
  it('owes 1a minus regular input VAT; 4a cancels out', () => {
    const q = btwQuarterSummary({
      revenueExclVat: 10000,
      outputVat: 2100,
      regularVat: 150,
      section4aVat: 42,
    });
    expect(q.btw1a).toBeCloseTo(2100, 10);
    expect(q.revenueInclVat).toBeCloseTo(12100, 10);
    expect(q.voorbelasting5b).toBeCloseTo(192, 10);
    expect(q.teBetalen).toBeCloseTo(1950, 10);
  });

  it('can be negative when input VAT exceeds output VAT', () => {
    expect(
      btwQuarterSummary({ revenueExclVat: 0, outputVat: 0, regularVat: 50, section4aVat: 0 })
        .teBetalen
    ).toBe(-50);
  });

  it('uses the VAT of the invoices, so a 0% invoice adds none', () => {
    const q = btwQuarterSummary({
      revenueExclVat: 3000,
      outputVat: 630,
      regularVat: 0,
      section4aVat: 0,
    });
    expect(q.revenueInclVat).toBe(3630);
    expect(q.teBetalen).toBe(630);
  });
});
