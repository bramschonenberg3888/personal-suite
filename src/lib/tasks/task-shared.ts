// Pure helpers with no Prisma import, so browser code can use them too.
import { amsterdamDay } from '@/lib/finance/invoice-shared';

export const TASK_STATUSES = ['todo', 'doing', 'waiting', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['none', 'low', 'medium', 'high'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To do',
  doing: 'Doing',
  waiting: 'Waiting',
  done: 'Done',
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  none: 'No priority',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

// The groups every user starts with; after that they are rows (LabelGroup) the user can change
export const DEFAULT_LABEL_GROUPS = [
  { key: 'theme', name: 'Theme' },
  { key: 'subject', name: 'Subject' },
  { key: 'category', name: 'Category' },
] as const;

export const MAX_LABEL_GROUPS = 20;

// A group's key is a slug of its first name and never changes, so renaming keeps its labels attached
export function groupKeyFromName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug || 'group';
}

// Semantic colour tokens only (see CLAUDE.md); the UI maps each to its bg/text classes
export const LABEL_COLORS = [
  'muted',
  'primary',
  'info',
  'success',
  'warning',
  'destructive',
  'purple',
  'pink',
  'teal',
  'brown',
  'slate',
  'lime',
] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

const DAY_MS = 86_400_000;

// Due dates are calendar days stored as UTC midnight; "today" is the current day in Amsterdam.
export function dayToDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function dateToDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function amsterdamToday(now: Date = new Date()): Date {
  return dayToDate(amsterdamDay(now));
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}
