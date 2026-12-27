// Dutch standard VAT rate (BTW hoog tarief)
export const VAT_RATE = 0.21;

export const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'] as const;
export type Quarter = (typeof QUARTERS)[number];

export function quarterNumber(date: Date): 1 | 2 | 3 | 4 {
  return Math.ceil((date.getMonth() + 1) / 3) as 1 | 2 | 3 | 4;
}

export function quarterOf(date: Date): Quarter {
  return `Q${quarterNumber(date)}`;
}

interface DecimalLike<T> {
  gt(_value: number): boolean;
  times(_value: number): T;
}

// 4a (reverse-charged foreign services): use the VAT on the invoice, or self-assess it at the standard rate
export function section4aVat<T extends DecimalLike<T>>(amountExclVat: T, storedVat: T): T {
  return storedVat.gt(0) ? storedVat : amountExclVat.times(VAT_RATE);
}

export interface BtwQuarterInput {
  revenueExclVat: number;
  regularVat: number;
  section4aVat: number;
}

export function btwQuarterSummary({ revenueExclVat, regularVat, section4aVat }: BtwQuarterInput) {
  const btw1a = revenueExclVat * VAT_RATE;
  // 4a is declared and deducted (5b) in the same return, so it cancels out of the amount owed
  const voorbelasting5b = regularVat + section4aVat;
  return {
    btw1a,
    revenueInclVat: revenueExclVat + btw1a,
    voorbelasting5b,
    teBetalen: btw1a + section4aVat - voorbelasting5b,
  };
}
