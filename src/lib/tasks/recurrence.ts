// Pure helpers (no Prisma), safe for browser code. Repeats follow a fixed schedule from the due date:
// completing a task late does not shift the schedule, it only skips occurrences that are already past.
import { z } from 'zod';
import { amsterdamToday } from './task-shared';

export const RECURRENCE_FREQS = ['daily', 'weekly', 'monthly', 'yearly'] as const;

export const recurrenceSchema = z.object({
  freq: z.enum(RECURRENCE_FREQS),
  interval: z.number().int().min(1).max(365),
  // 0 = Sunday … 6 = Saturday (JS getUTCDay); weekly only
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  // Day of the month the schedule is anchored to, so Jan 31 → Feb 28 → Mar 31 doesn't drift
  monthDay: z.number().int().min(1).max(31).optional(),
});

export type RecurrenceRule = z.infer<typeof recurrenceSchema>;

const DAY_MS = 86_400_000;
const MAX_STEPS = 20_000;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

function addMonthsClamped(date: Date, months: number, day: number): Date {
  const total = date.getUTCFullYear() * 12 + date.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const month = total % 12;
  return new Date(Date.UTC(year, month, Math.min(day, daysInMonth(year, month))));
}

// Monday of the date's week, as a day number since the epoch
function weekStart(date: Date): number {
  const dayNumber = Math.floor(date.getTime() / DAY_MS);
  return dayNumber - ((date.getUTCDay() + 6) % 7);
}

function step(rule: RecurrenceRule, from: Date, anchor: Date): Date {
  const interval = rule.interval;
  switch (rule.freq) {
    case 'daily':
      return new Date(from.getTime() + interval * DAY_MS);
    case 'weekly': {
      const weekdays = rule.weekdays?.length ? new Set(rule.weekdays) : null;
      if (!weekdays) return new Date(from.getTime() + interval * 7 * DAY_MS);
      const anchorWeek = weekStart(anchor);
      let next = new Date(from.getTime() + DAY_MS);
      for (let i = 0; i < 7 * interval + 7; i++) {
        const weeks = (weekStart(next) - anchorWeek) / 7;
        if (weekdays.has(next.getUTCDay()) && weeks % interval === 0) return next;
        next = new Date(next.getTime() + DAY_MS);
      }
      return next;
    }
    case 'monthly':
      return addMonthsClamped(from, interval, rule.monthDay ?? anchor.getUTCDate());
    case 'yearly':
      return addMonthsClamped(from, interval * 12, rule.monthDay ?? anchor.getUTCDate());
  }
}

// The next occurrence after `due`, moved forward until it is on or after today (Amsterdam day).
export function nextDueDate(rule: RecurrenceRule, due: Date, today: Date = new Date()): Date {
  const todayDate = amsterdamToday(today);
  let next = step(rule, due, due);
  for (let i = 0; next < todayDate && i < MAX_STEPS; i++) next = step(rule, next, due);
  return next;
}

// Rule to store on the spawned task: pins the month day so clamped months don't drift.
export function anchorRule(rule: RecurrenceRule, due: Date): RecurrenceRule {
  if ((rule.freq === 'monthly' || rule.freq === 'yearly') && rule.monthDay === undefined) {
    return { ...rule, monthDay: due.getUTCDate() };
  }
  return rule;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const UNIT: Record<RecurrenceRule['freq'], [string, string]> = {
  daily: ['day', 'days'],
  weekly: ['week', 'weeks'],
  monthly: ['month', 'months'],
  yearly: ['year', 'years'],
};

export function describeRecurrence(rule: RecurrenceRule): string {
  const [one, many] = UNIT[rule.freq];
  let text = rule.interval === 1 ? `Every ${one}` : `Every ${rule.interval} ${many}`;
  if (rule.freq === 'weekly' && rule.weekdays?.length) {
    const sorted = [...rule.weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    text += ` on ${sorted.map((d) => WEEKDAY_SHORT[d]).join(', ')}`;
  }
  return text;
}
