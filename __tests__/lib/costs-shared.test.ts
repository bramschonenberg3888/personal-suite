import { describe, it, expect } from 'vitest';
import {
  cleanSupplierName,
  matchSupplier,
  missingCostFields,
  needsAttention,
} from '@/lib/finance/costs-shared';

const suppliers = [
  { name: 'Skool', aliases: ['Skool.com Inc.', 'OpenAI'] },
  { name: 'OpenAI', aliases: [] },
];

describe('matchSupplier', () => {
  it('matches on name or alias, ignoring case', () => {
    expect(matchSupplier('SKOOL', suppliers)?.name).toBe('Skool');
    expect(matchSupplier('skool.com inc.', suppliers)?.name).toBe('Skool');
  });

  it('ignores surrounding, repeated and invisible whitespace', () => {
    expect(matchSupplier('  Skool.com\u00a0 Inc.\u200b\ufeff ', suppliers)?.name).toBe('Skool');
    expect(cleanSupplierName('\u200b EP:\u00a0\tMensonides \ufeff')).toBe('EP: Mensonides');
  });

  it("prefers a supplier's own name over another supplier's alias", () => {
    expect(matchSupplier('openai', suppliers)?.name).toBe('OpenAI');
  });

  it('finds nothing for an unknown, partial or empty name', () => {
    expect(matchSupplier('Skoo', suppliers)).toBeUndefined();
    expect(matchSupplier(' \u200b', suppliers)).toBeUndefined();
    expect(matchSupplier('', [{ name: 'X', aliases: [''] }])).toBeUndefined();
  });
});

describe('needsAttention', () => {
  const complete = {
    invoiceDate: new Date('2026-01-01'),
    amountExclVat: 0,
    supplierId: 's1',
    vatSection: 'none',
  };

  it('accepts a complete cost, also with a zero amount and no VAT', () => {
    expect(needsAttention(complete)).toBe(false);
  });

  it.each([
    ['supplierId', 'supplier'],
    ['invoiceDate', 'date'],
    ['amountExclVat', 'amount'],
    ['vatSection', 'VAT treatment'],
  ])('flags a missing %s', (field, label) => {
    const cost = { ...complete, [field]: null };
    expect(needsAttention(cost)).toBe(true);
    expect(missingCostFields(cost)).toEqual([label]);
  });
});
