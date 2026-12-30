import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PAYMENT_DAYS,
  amsterdamDay,
  amsterdamQuarter,
  amsterdamYear,
  defaultDueDate,
  invoiceTotals,
  isOverdue,
  nextInvoiceNumber,
  previewTotals,
} from '@/lib/finance/invoice';

describe('invoiceTotals', () => {
  it('adds 21% VAT on the summed revenue', () => {
    const t = invoiceTotals(
      [
        { revenue: '165', taxReservation: '61.05' },
        { revenue: '302.5', taxReservation: '111.93' },
      ],
      '0.21'
    );
    expect(t.amountExclVat.toString()).toBe('467.5');
    expect(t.vatAmount.toString()).toBe('98.18');
    expect(t.amountInclVat.toString()).toBe('565.68');
    expect(t.taxReservation.toString()).toBe('172.98');
  });

  it('rounds VAT once on the total, not per line', () => {
    // per-line rounding would give 3 x 0.11 = 0.33; on the total 1.50 x 0.21 = 0.315 -> 0.32
    const t = invoiceTotals(
      [
        { revenue: '0.50', taxReservation: null },
        { revenue: '0.50', taxReservation: null },
        { revenue: '0.50', taxReservation: null },
      ],
      0.21
    );
    expect(t.vatAmount.toString()).toBe('0.32');
    expect(t.amountInclVat.toString()).toBe('1.82');
  });

  it('supports a 0% invoice', () => {
    const t = invoiceTotals([{ revenue: 100, taxReservation: 37 }], 0);
    expect(t.vatAmount.toString()).toBe('0');
    expect(t.amountInclVat.toString()).toBe('100');
  });

  it('treats missing amounts as zero and an empty list as zero', () => {
    expect(
      invoiceTotals([{ revenue: null, taxReservation: undefined }], '0.21').amountExclVat.toString()
    ).toBe('0');
    expect(invoiceTotals([], '0.21').amountInclVat.toString()).toBe('0');
  });
});

describe('nextInvoiceNumber', () => {
  const d = (iso: string) => new Date(`${iso}T12:00:00`);

  it('starts a year at 001', () => {
    expect(nextInvoiceNumber(['2026-020'], d('2027-01-04'))).toBe('2027-001');
    expect(nextInvoiceNumber([], d('2026-03-01'))).toBe('2026-001');
  });

  it('continues the highest number of that year only', () => {
    expect(nextInvoiceNumber(['2026-001', '2026-020', '2025-099'], d('2026-12-28'))).toBe(
      '2026-021'
    );
  });

  it('counts the highest, not the amount, so gaps are never refilled', () => {
    expect(nextInvoiceNumber(['2026-001', '2026-005'], d('2026-06-01'))).toBe('2026-006');
  });

  it('ignores numbers in another format, and null', () => {
    expect(
      nextInvoiceNumber(['INV-9', '2026-1', null, '\n2026-011', 'abc2026-050'], d('2026-06-01'))
    ).toBe('2026-001');
  });

  it('grows past 999', () => {
    expect(nextInvoiceNumber(['2026-999'], d('2026-06-01'))).toBe('2026-1000');
  });
});

describe('isOverdue', () => {
  const now = new Date('2026-12-28T10:00:00Z');
  const past = new Date('2026-12-01T00:00:00Z');
  const future = new Date('2027-01-15T00:00:00Z');

  it('is overdue only when sent and past the due date', () => {
    expect(isOverdue({ status: 'sent', dueDate: past }, now)).toBe(true);
    expect(isOverdue({ status: 'sent', dueDate: future }, now)).toBe(false);
  });

  it('is never overdue for other statuses or without a due date', () => {
    for (const status of ['draft', 'paid', 'void']) {
      expect(isOverdue({ status, dueDate: past }, now)).toBe(false);
    }
    expect(isOverdue({ status: 'sent', dueDate: null }, now)).toBe(false);
  });
});

describe('defaultDueDate', () => {
  it('adds the default payment term', () => {
    expect(DEFAULT_PAYMENT_DAYS).toBe(30);
    expect(amsterdamDay(defaultDueDate(new Date('2026-12-28T00:00:00Z')))).toBe('2027-01-27');
  });
});

describe('Amsterdam calendar day', () => {
  it('reads imported local-midnight dates (stored as UTC the evening before) as the right day', () => {
    expect(amsterdamDay(new Date('2025-09-30T22:00:00Z'))).toBe('2025-10-01');
    expect(amsterdamDay(new Date('2026-12-01T23:00:00Z'))).toBe('2026-12-02');
    expect(amsterdamQuarter(new Date('2025-09-30T22:00:00Z'))).toBe(4);
    expect(amsterdamYear(new Date('2026-12-31T23:00:00Z'))).toBe(2027);
  });

  it('reads a UTC-midnight date as the same day', () => {
    expect(amsterdamDay(new Date('2027-01-01T00:00:00Z'))).toBe('2027-01-01');
    expect(amsterdamQuarter(new Date('2026-06-30T00:00:00Z'))).toBe(2);
  });
});

describe('previewTotals (browser preview)', () => {
  it('matches invoiceTotals on a spread of amounts and rates', () => {
    const amounts = [
      '0.5',
      '0.50',
      '165',
      '302.5',
      '467.5',
      '71.23',
      '1234.56',
      '0.01',
      '99999.99',
    ];
    for (const rate of ['0', '0.09', '0.21', '0.1234']) {
      for (let take = 1; take <= amounts.length; take++) {
        const rows = amounts.slice(0, take).map((a) => ({ revenue: a, taxReservation: a }));
        const server = invoiceTotals(rows, rate);
        const browser = previewTotals(
          rows.map((r) => ({
            revenue: Number(r.revenue),
            taxReservation: Number(r.taxReservation),
          })),
          Number(rate)
        );
        expect(browser.amountExclVat).toBe(server.amountExclVat.toNumber());
        expect(browser.vatAmount).toBe(server.vatAmount.toNumber());
        expect(browser.amountInclVat).toBe(server.amountInclVat.toNumber());
        expect(browser.taxReservation).toBe(server.taxReservation.toNumber());
      }
    }
  });

  it('rounds the 0.315 edge up, like the server', () => {
    expect(previewTotals([{ revenue: 1.5, taxReservation: null }], 0.21).vatAmount).toBe(0.32);
  });
});
