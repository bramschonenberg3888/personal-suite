import { describe, it, expect } from 'vitest';
import { Prisma } from '@/generated/prisma/client';
import { moneyToNumbers, sumDecimal, toCents, toDecimal, toNumber } from '@/lib/finance/money';

describe('money', () => {
  it('sums without float drift', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(toNumber(sumDecimal([0.1, 0.2]))).toBe(0.3);
    expect(toNumber(sumDecimal([new Prisma.Decimal('1234.56'), '0.44', 10]))).toBe(1245);
  });

  it('skips null and undefined values', () => {
    expect(toNumber(sumDecimal([null, 12.5, undefined, new Prisma.Decimal('7.5')]))).toBe(20);
    expect(toNumber(sumDecimal([]))).toBe(0);
  });

  it('converts Decimal, number and string to number, keeping null', () => {
    expect(toNumber(new Prisma.Decimal('99.99'))).toBe(99.99);
    expect(toNumber(42)).toBe(42);
    expect(toNumber('3.10')).toBe(3.1);
    expect(toNumber(null)).toBeNull();
    expect(toNumber(undefined)).toBeNull();
  });

  it('treats a missing value as zero when building a Decimal', () => {
    expect(toDecimal(null).isZero()).toBe(true);
    expect(toDecimal(1.25).toFixed(2)).toBe('1.25');
  });

  it('converts only the listed fields of a row', () => {
    const row = { id: 'a', revenue: new Prisma.Decimal('100.10'), vat: null, hours: 2 };
    const out = moneyToNumbers(row, ['revenue', 'vat'] as const);
    expect(out).toEqual({ id: 'a', revenue: 100.1, vat: null, hours: 2 });
  });
});

describe('toCents', () => {
  it('rounds half-up from the decimal a float prints as', () => {
    // 71.225 is stored as 71.22499999… in binary; it must still round up like Postgres round() does
    expect(toCents(71.225)?.toFixed(2)).toBe('71.23');
    expect(toCents(0.005)?.toFixed(2)).toBe('0.01');
    expect(toCents(-1.005)?.toFixed(2)).toBe('-1.01');
    expect(toCents(new Prisma.Decimal('10.555'))?.toFixed(2)).toBe('10.56');
  });

  it('keeps null as null', () => {
    expect(toCents(null)).toBeNull();
    expect(toCents(undefined)).toBeNull();
  });
});
