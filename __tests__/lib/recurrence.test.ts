import { describe, it, expect } from 'vitest';
import {
  anchorRule,
  describeRecurrence,
  nextDueDate,
  recurrenceSchema,
} from '@/lib/tasks/recurrence';

const d = (day: string) => new Date(`${day}T00:00:00.000Z`);
const day = (date: Date) => date.toISOString().slice(0, 10);
// Noon in Amsterdam on the given day
const at = (dayString: string) => new Date(`${dayString}T11:00:00.000Z`);

describe('nextDueDate', () => {
  it('adds the interval for daily and weekly rules', () => {
    expect(
      day(nextDueDate({ freq: 'daily', interval: 1 }, d('2027-01-01'), at('2027-01-01')))
    ).toBe('2027-01-02');
    expect(
      day(nextDueDate({ freq: 'daily', interval: 3 }, d('2027-01-01'), at('2027-01-01')))
    ).toBe('2027-01-04');
    expect(
      day(nextDueDate({ freq: 'weekly', interval: 2 }, d('2027-01-01'), at('2027-01-01')))
    ).toBe('2027-01-15');
  });

  it('clamps monthly rules at the month end and keeps the anchor day', () => {
    const rule = { freq: 'monthly' as const, interval: 1 };
    const feb = nextDueDate(rule, d('2027-01-31'), at('2027-01-31'));
    expect(day(feb)).toBe('2027-02-28');
    // The spawned task stores the anchored rule, so March goes back to the 31st
    const anchored = anchorRule(rule, d('2027-01-31'));
    expect(anchored.monthDay).toBe(31);
    expect(day(nextDueDate(anchored, feb, at('2027-02-28')))).toBe('2027-03-31');
    expect(day(nextDueDate(rule, d('2028-01-31'), at('2028-01-31')))).toBe('2028-02-29');
  });

  it('handles yearly rules including 29 February', () => {
    expect(
      day(nextDueDate({ freq: 'yearly', interval: 1 }, d('2028-02-29'), at('2028-02-29')))
    ).toBe('2029-02-28');
    expect(
      day(nextDueDate({ freq: 'yearly', interval: 2 }, d('2027-06-15'), at('2027-06-15')))
    ).toBe('2029-06-15');
  });

  it('picks the next listed weekday', () => {
    // 2027-01-04 is a Monday; Mon/Wed/Fri
    const rule = { freq: 'weekly' as const, interval: 1, weekdays: [1, 3, 5] };
    expect(day(nextDueDate(rule, d('2027-01-04'), at('2027-01-04')))).toBe('2027-01-06');
    expect(day(nextDueDate(rule, d('2027-01-08'), at('2027-01-08')))).toBe('2027-01-11');
  });

  it('respects the week interval with weekdays', () => {
    // Every 2 weeks on Monday and Thursday, anchored on Monday 4 Jan
    const rule = { freq: 'weekly' as const, interval: 2, weekdays: [1, 4] };
    expect(day(nextDueDate(rule, d('2027-01-04'), at('2027-01-04')))).toBe('2027-01-07');
    expect(day(nextDueDate(rule, d('2027-01-07'), at('2027-01-07')))).toBe('2027-01-18');
  });

  it('skips occurrences that are already in the past, staying on the schedule', () => {
    const rule = { freq: 'weekly' as const, interval: 1 };
    // Due Friday 1 Jan, completed Wednesday 13 Jan: the 8th is past, next is Friday 15th
    expect(day(nextDueDate(rule, d('2027-01-01'), at('2027-01-13')))).toBe('2027-01-15');
    // An occurrence falling on today counts
    expect(day(nextDueDate(rule, d('2027-01-01'), at('2027-01-15')))).toBe('2027-01-15');
    expect(
      day(nextDueDate({ freq: 'daily', interval: 1 }, d('2025-01-01'), at('2027-01-10')))
    ).toBe('2027-01-10');
  });

  it('uses the Amsterdam day for today', () => {
    // 23:30 UTC on 14 Jan is already 15 Jan in Amsterdam
    const lateEvening = new Date('2027-01-14T23:30:00.000Z');
    expect(day(nextDueDate({ freq: 'daily', interval: 1 }, d('2027-01-01'), lateEvening))).toBe(
      '2027-01-15'
    );
  });

  it('completing early moves to the next occurrence after the due date', () => {
    expect(
      day(nextDueDate({ freq: 'monthly', interval: 1 }, d('2027-03-15'), at('2027-01-01')))
    ).toBe('2027-04-15');
  });
});

describe('recurrenceSchema and describeRecurrence', () => {
  it('validates rules', () => {
    expect(recurrenceSchema.safeParse({ freq: 'daily', interval: 1 }).success).toBe(true);
    expect(recurrenceSchema.safeParse({ freq: 'hourly', interval: 1 }).success).toBe(false);
    expect(recurrenceSchema.safeParse({ freq: 'daily', interval: 0 }).success).toBe(false);
    expect(recurrenceSchema.safeParse({ freq: 'weekly', interval: 1, weekdays: [7] }).success).toBe(
      false
    );
  });

  it('describes rules', () => {
    expect(describeRecurrence({ freq: 'daily', interval: 1 })).toBe('Every day');
    expect(describeRecurrence({ freq: 'monthly', interval: 3 })).toBe('Every 3 months');
    expect(describeRecurrence({ freq: 'weekly', interval: 1, weekdays: [0, 3, 1] })).toBe(
      'Every week on Mon, Wed, Sun'
    );
  });
});
