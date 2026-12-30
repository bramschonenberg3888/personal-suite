import { describe, it, expect } from 'vitest';
import {
  entryDateKey,
  formatDayLabel,
  groupByWeekAndDay,
  localDateKey,
  recentFrom,
} from '@/components/hours/hours-utils';

const entry = (iso: string, minutes: number | null, kilometers: number | null = null) => ({
  startTime: new Date(`${iso}Z`),
  minutes,
  kilometers,
});

describe('hours-utils', () => {
  it('uses the UTC date of a stored wall-clock time as the entry day', () => {
    expect(entryDateKey(new Date('2026-12-18T23:30:00Z'))).toBe('2026-12-18');
  });

  it('formats local dates and the recent window start', () => {
    expect(localDateKey(new Date(2026, 11, 28, 23, 59))).toBe('2026-12-28');
    expect(recentFrom(new Date(2026, 11, 28))).toBe('2026-12-15');
    expect(formatDayLabel('2026-12-28')).toBe('Mon 28 Dec');
  });

  it('groups per week and day with minute and km totals', () => {
    const weeks = groupByWeekAndDay([
      entry('2026-12-18T09:00:00', 180),
      entry('2026-12-16T13:00:00', 60),
      entry('2026-12-16T00:00:00', null, 44),
      entry('2026-12-11T08:00:00', 90),
    ]);

    expect(weeks.map((w) => [w.week, w.minutes, w.kilometers])).toEqual([
      [51, 240, 44],
      [50, 90, 0],
    ]);
    expect(weeks[0].days.map((d) => [d.key, d.entries.length, d.minutes, d.kilometers])).toEqual([
      ['2026-12-18', 1, 180, 0],
      ['2026-12-16', 2, 60, 44],
    ]);
  });

  it('keeps a week that spans New Year together', () => {
    const weeks = groupByWeekAndDay([
      entry('2026-01-02T09:00:00', 60),
      entry('2025-12-30T09:00:00', 30),
    ]);
    expect(weeks).toHaveLength(1);
    expect(weeks[0]).toMatchObject({ week: 1, minutes: 90 });
  });

  it('skips entries without a start time', () => {
    expect(groupByWeekAndDay([{ startTime: null, minutes: 5, kilometers: null }])).toEqual([]);
  });
});
