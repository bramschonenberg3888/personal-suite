import { addDays, format } from 'date-fns';
import { isoWeek } from '@/lib/finance/iso-week';

export const RECENT_DAYS = 14;

interface DatedEntry {
  startTime: Date | null;
  minutes: number | null;
  kilometers: number | null;
}

export interface DayGroup<T> {
  key: string;
  entries: T[];
  minutes: number;
  kilometers: number;
}

export interface WeekGroup<T> {
  key: string;
  week: number;
  minutes: number;
  kilometers: number;
  days: DayGroup<T>[];
}

// The browser's own calendar day, so "today" follows the user's clock rather than the server's
export function localDateKey(date: Date = new Date()): string {
  return format(date, 'yyyy-MM-dd');
}

export function recentFrom(today: Date = new Date()): string {
  return localDateKey(addDays(today, -(RECENT_DAYS - 1)));
}

// Start times are wall-clock values stored as UTC, so the UTC date is the entry's day
export function entryDateKey(startTime: Date): string {
  return startTime.toISOString().slice(0, 10);
}

// Monday of the entry's ISO week, so a week that spans New Year stays one group
function weekStartKey(startTime: Date): string {
  const monday = new Date(startTime);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() || 7) - 1));
  return entryDateKey(monday);
}

export function formatDayLabel(key: string): string {
  return format(new Date(`${key}T12:00:00`), 'EEE d MMM');
}

export function groupByWeekAndDay<T extends DatedEntry>(entries: readonly T[]): WeekGroup<T>[] {
  const weeks: WeekGroup<T>[] = [];

  for (const entry of entries) {
    if (!entry.startTime) continue;
    const key = entryDateKey(entry.startTime);
    const week = isoWeek(entry.startTime);
    const weekKey = weekStartKey(entry.startTime);
    const minutes = entry.minutes ?? 0;
    const kilometers = entry.kilometers ?? 0;

    let weekGroup = weeks.find((w) => w.key === weekKey);
    if (!weekGroup) {
      weekGroup = { key: weekKey, week, minutes: 0, kilometers: 0, days: [] };
      weeks.push(weekGroup);
    }
    let day = weekGroup.days.find((d) => d.key === key);
    if (!day) {
      day = { key, entries: [], minutes: 0, kilometers: 0 };
      weekGroup.days.push(day);
    }
    day.entries.push(entry);
    day.minutes += minutes;
    day.kilometers += kilometers;
    weekGroup.minutes += minutes;
    weekGroup.kilometers += kilometers;
  }

  return weeks;
}
