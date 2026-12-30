import { sumDecimal, toCents, toDecimal, type MoneyValue } from './money';

export * from './invoice-shared';

export const DEFAULT_VAT_RATE = '0.21';

interface TotalsEntry {
  revenue: MoneyValue | null | undefined;
  taxReservation: MoneyValue | null | undefined;
}

// VAT is computed on the summed total, not per line, so rounding happens once.
export function invoiceTotals(entries: TotalsEntry[], vatRate: MoneyValue) {
  const amountExclVat = toCents(sumDecimal(entries.map((e) => e.revenue)));
  const vatAmount = toCents(amountExclVat.times(toDecimal(vatRate)));
  return {
    amountExclVat,
    vatAmount,
    amountInclVat: amountExclVat.plus(vatAmount),
    taxReservation: toCents(sumDecimal(entries.map((e) => e.taxReservation))),
  };
}
