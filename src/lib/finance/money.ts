import { Prisma } from '@/generated/prisma/client';

export type MoneyValue = Prisma.Decimal | number | string;
type Nullish = null | undefined;

type MoneyAsNumber<T, K extends keyof T> = Omit<T, K> & {
  [P in K]: null extends T[P] ? number | null : number;
};

export function toDecimal(value: MoneyValue | Nullish): Prisma.Decimal {
  if (value === null || value === undefined) return new Prisma.Decimal(0);
  return Prisma.Decimal.isDecimal(value) ? value : new Prisma.Decimal(value);
}

type NumberFor<T> = T extends MoneyValue ? number : null;

export function toNumber<T extends MoneyValue | Nullish>(value: T): NumberFor<T> {
  if (value === null || value === undefined) return null as NumberFor<T>;
  return (typeof value === 'number' ? value : Number(value.toString())) as NumberFor<T>;
}

type DecimalFor<T> = T extends MoneyValue ? Prisma.Decimal : null;

// Rounds half-up from the shortest decimal form, so a float like 71.225 stores as 71.23 (not 71.22).
export function toCents<T extends MoneyValue | Nullish>(value: T): DecimalFor<T> {
  if (value === null || value === undefined) return null as DecimalFor<T>;
  const exact = typeof value === 'number' ? new Prisma.Decimal(String(value)) : toDecimal(value);
  return exact.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP) as DecimalFor<T>;
}

export function sumDecimal(values: Iterable<MoneyValue | Nullish>): Prisma.Decimal {
  let total = new Prisma.Decimal(0);
  for (const value of values) {
    if (value !== null && value !== undefined) total = total.plus(toDecimal(value));
  }
  return total;
}

export function moneyToNumbers<T extends object, K extends keyof T>(
  row: T,
  keys: readonly K[]
): MoneyAsNumber<T, K> {
  const result = { ...row } as Record<PropertyKey, unknown>;
  for (const key of keys) {
    result[key] = toNumber(row[key] as MoneyValue | Nullish);
  }
  return result as MoneyAsNumber<T, K>;
}
