// Pure helpers with no Prisma import, so browser code can use them too (invoice.ts holds the Decimal maths).
export const DEFAULT_PAYMENT_DAYS = 30;

export const INVOICE_STATUSES = ['draft', 'sent', 'paid', 'void'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Amsterdam',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Invoice dates are calendar days in Dutch time: imported ones are local midnight stored as UTC (22:00 or
// 23:00 the day before), new ones are UTC midnight. Reading them in Europe/Amsterdam gives the right day
// whatever timezone the server runs in.
export function amsterdamDay(date: Date): string {
  return DAY_FORMAT.format(date);
}

export function amsterdamYear(date: Date): number {
  return Number(amsterdamDay(date).slice(0, 4));
}

export function amsterdamQuarter(date: Date): 1 | 2 | 3 | 4 {
  return Math.ceil(Number(amsterdamDay(date).slice(5, 7)) / 3) as 1 | 2 | 3 | 4;
}

const NUMBER_FORMAT = /^(\d{4})-(\d{3,})$/;

export function formatInvoiceNumber(year: number, sequence: number): string {
  return `${year}-${String(sequence).padStart(3, '0')}`;
}

// Next free `YYYY-NNN` for the year of the issue date; numbers in any other format are ignored.
export function nextInvoiceNumber(
  existingNumbers: Iterable<string | null>,
  issueDate: Date
): string {
  const year = amsterdamYear(issueDate);
  let highest = 0;
  for (const number of existingNumbers) {
    const match = number ? NUMBER_FORMAT.exec(number) : null;
    if (match && Number(match[1]) === year) highest = Math.max(highest, Number(match[2]));
  }
  return formatInvoiceNumber(year, highest + 1);
}

export function defaultDueDate(issueDate: Date, days = DEFAULT_PAYMENT_DAYS): Date {
  return new Date(issueDate.getTime() + days * 86_400_000);
}

export function isOverdue(
  invoice: { status: string; dueDate: Date | null },
  now: Date = new Date()
): boolean {
  return invoice.status === 'sent' && invoice.dueDate !== null && invoice.dueDate < now;
}

// Integer-cent preview of the totals for the invoice picker; matches invoiceTotals (half-up, VAT on the sum).
export function previewTotals(
  entries: { revenue: number | null; taxReservation: number | null }[],
  vatRate: number
) {
  const cents = (value: number | null) => Math.round((value ?? 0) * 100);
  const exclVat = entries.reduce((sum, e) => sum + cents(e.revenue), 0);
  const basisPoints = Math.round(vatRate * 10_000);
  const vat = Math.floor((exclVat * basisPoints + 5_000) / 10_000);
  return {
    amountExclVat: exclVat / 100,
    vatAmount: vat / 100,
    amountInclVat: (exclVat + vat) / 100,
    taxReservation: entries.reduce((sum, e) => sum + cents(e.taxReservation), 0) / 100,
  };
}
