import { Prisma } from '@/generated/prisma/client';
import { isoWeek } from './iso-week';
import { toCents, type MoneyValue } from './money';

// Same convention as the Notion formulas the existing rows came from.
export const TAX_RESERVATION_RATE = '0.37';
export const NET_INCOME_RATE = '0.63';

const MONTHS_NL = [
  'Januari',
  'Februari',
  'Maart',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Augustus',
  'September',
  'Oktober',
  'November',
  'December',
] as const;

export interface EntryFieldsInput {
  // Wall-clock time stored as if UTC, like the rows synced from Notion
  start: Date;
  minutes?: number | null;
  kilometers?: number | null;
  billable: boolean;
  // Hourly rate for hours, per-kilometre rate for a kilometres-only entry
  rate?: MoneyValue | null;
}

export interface DerivedEntryFields {
  hours: number | null;
  year: number;
  quarter: string;
  month: string;
  monthNumber: number;
  week: number;
  revenue: Prisma.Decimal;
  taxReservation: Prisma.Decimal;
  netIncome: Prisma.Decimal;
}

export function deriveEntryFields(input: EntryFieldsInput): DerivedEntryFields {
  const monthNumber = input.start.getUTCMonth() + 1;
  const minutes = input.minutes && input.minutes > 0 ? input.minutes : null;
  const kilometers = input.kilometers && input.kilometers > 0 ? input.kilometers : null;

  // Revenue comes from the exact minutes; a combined entry earns on its hours only
  let quantity: Prisma.Decimal | null = null;
  if (minutes !== null) quantity = new Prisma.Decimal(minutes).div(60);
  else if (kilometers !== null) quantity = new Prisma.Decimal(String(kilometers));

  const rate =
    input.billable && input.rate != null ? new Prisma.Decimal(input.rate.toString()) : null;
  const revenue =
    quantity && rate ? toCents(quantity.times(rate)) : new Prisma.Decimal(0).toDecimalPlaces(2);

  return {
    hours: minutes !== null ? Math.round((minutes / 60) * 10_000) / 10_000 : null,
    year: input.start.getUTCFullYear(),
    quarter: `Q${Math.ceil(monthNumber / 3)}`,
    month: MONTHS_NL[monthNumber - 1],
    monthNumber,
    week: isoWeek(input.start),
    revenue,
    taxReservation: toCents(revenue.times(TAX_RESERVATION_RATE)),
    netIncome: toCents(revenue.times(NET_INCOME_RATE)),
  };
}
