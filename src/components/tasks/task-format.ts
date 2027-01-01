import { amsterdamDay } from '@/lib/finance/invoice-shared';
import { addDays, dateToDay, dayToDate } from '@/lib/tasks/task-shared';

const SHORT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const WITH_YEAR = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const LONG = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

export function todayKey(): string {
  return amsterdamDay(new Date());
}

export function shiftDay(day: string, days: number): string {
  return dateToDay(addDays(dayToDate(day), days));
}

// "Today", "Tomorrow", "Yesterday", else a short date (with the year when it isn't this year)
export function formatDueDate(day: string, today: string = todayKey()): string {
  if (day === today) return 'Today';
  if (day === shiftDay(today, 1)) return 'Tomorrow';
  if (day === shiftDay(today, -1)) return 'Yesterday';
  const date = dayToDate(day);
  return day.slice(0, 4) === today.slice(0, 4) ? SHORT.format(date) : WITH_YEAR.format(date);
}

export function formatDayHeading(day: string, today: string = todayKey()): string {
  const long = LONG.format(dayToDate(day));
  if (day === today) return `Today · ${long}`;
  if (day === shiftDay(today, 1)) return `Tomorrow · ${long}`;
  return long;
}

export function isOverdue(task: { dueDate: string | null; status: string }, today = todayKey()) {
  return task.status !== 'done' && task.dueDate !== null && task.dueDate < today;
}

const PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2, none: 3 };

export function byPriority(a: { priority: string }, b: { priority: string }): number {
  return (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3);
}
