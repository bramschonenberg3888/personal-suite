// Pure helpers with no Prisma import, so browser code can use them too.
// Reads a line like "call Jan tomorrow !high #work +Acme every week" (Dutch or English keywords).
// A backslash in front of a word keeps it literal: "\monday" stays "monday" in the title.
import type { RecurrenceRule } from './recurrence';
import { addDays, dateToDay, type TaskPriority } from './task-shared';

export type QuickAddTokenKind = 'date' | 'priority' | 'recurrence' | 'label' | 'project';

export interface QuickAddToken {
  kind: QuickAddTokenKind;
  text: string;
}

export interface QuickAddResult {
  title: string;
  dueDate: string | null;
  priority: TaskPriority;
  recurrence: RecurrenceRule | null;
  labelIds: string[];
  projectId: string | null;
  tokens: QuickAddToken[];
}

interface Named {
  id: string;
  name: string;
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
  zondag: 0,
  maandag: 1,
  dinsdag: 2,
  woensdag: 3,
  donderdag: 4,
  vrijdag: 5,
  zaterdag: 6,
};

const PRIORITIES: Record<string, TaskPriority> = {
  '!high': 'high',
  '!h': 'high',
  '!hoog': 'high',
  '!medium': 'medium',
  '!m': 'medium',
  '!middel': 'medium',
  '!low': 'low',
  '!l': 'low',
  '!laag': 'low',
};

const REPEAT_UNITS: Record<string, RecurrenceRule['freq']> = {
  day: 'daily',
  dag: 'daily',
  week: 'weekly',
  month: 'monthly',
  maand: 'monthly',
  year: 'yearly',
  jaar: 'yearly',
};

const UNIT_DAYS: Record<string, number> = {
  day: 1,
  days: 1,
  dag: 1,
  dagen: 1,
  week: 7,
  weeks: 7,
  weken: 7,
};

interface Word {
  raw: string;
  start: number;
  end: number;
  clean: string;
}

function isRealDate(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

// First day strictly after today that falls on the given weekday
function nextWeekday(today: Date, weekday: number): Date {
  const diff = ((weekday - today.getUTCDay() + 6) % 7) + 1;
  return addDays(today, diff);
}

function nextWorkday(today: Date): Date {
  let day = today;
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day = addDays(day, 1);
  return day;
}

function numericDate(clean: string, today: Date): Date | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(clean);
  if (iso) {
    const [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    return isRealDate(y, m, d) ? new Date(Date.UTC(y, m - 1, d)) : null;
  }
  const short = /^(\d{1,2})-(\d{1,2})$/.exec(clean);
  if (short) {
    const [d, m] = [Number(short[1]), Number(short[2])];
    const year = today.getUTCFullYear();
    if (!isRealDate(year, m, d)) return null;
    const thisYear = new Date(Date.UTC(year, m - 1, d));
    if (thisYear >= today) return thisYear;
    return isRealDate(year + 1, m, d) ? new Date(Date.UTC(year + 1, m - 1, d)) : null;
  }
  return null;
}

type Match = { consumed: number; date?: Date; recurrence?: RecurrenceRule };

// Keyword phrases starting at word i; longest phrases first
function matchPhrase(words: Word[], i: number, today: Date): Match | null {
  const w = (n: number) => (i + n < words.length ? words[i + n].clean : '');
  const one = w(0);
  const two = `${one} ${w(1)}`;
  const three = `${one} ${w(1)} ${w(2)}`;

  if (three === 'day after tomorrow') return { consumed: 3, date: addDays(today, 2) };

  const relative = /^(in|over) (\d{1,3}) (days?|dagen|dag|weeks?|weken)$/.exec(three);
  if (relative) {
    return { consumed: 3, date: addDays(today, Number(relative[2]) * UNIT_DAYS[relative[3]]) };
  }

  if (two === 'next week' || two === 'volgende week') {
    return { consumed: 2, date: nextWeekday(today, 1) };
  }

  if ((one === 'every' || one === 'elke') && w(1)) {
    const unit = w(1);
    if (unit === 'weekday' || unit === 'werkdag') {
      return {
        consumed: 2,
        date: nextWorkday(today),
        recurrence: { freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] },
      };
    }
    if (unit in REPEAT_UNITS) {
      return {
        consumed: 2,
        recurrence: { freq: REPEAT_UNITS[unit], interval: 1 },
      };
    }
  }

  if (one === 'today' || one === 'vandaag') return { consumed: 1, date: today };
  if (one === 'tomorrow' || one === 'morgen') return { consumed: 1, date: addDays(today, 1) };
  if (one === 'overmorgen') return { consumed: 1, date: addDays(today, 2) };
  if (one in WEEKDAYS) return { consumed: 1, date: nextWeekday(today, WEEKDAYS[one]) };

  const numeric = numericDate(one, today);
  if (numeric) return { consumed: 1, date: numeric };
  return null;
}

// Longest label/project name that follows the marker and ends at a word boundary
function matchName(text: string, markerAt: number, items: Named[]): Named | null {
  const rest = text.slice(markerAt + 1).toLowerCase();
  let best: Named | null = null;
  for (const item of items) {
    const name = item.name.toLowerCase();
    if (!name || !rest.startsWith(name)) continue;
    const after = rest[name.length];
    if (after !== undefined && !/\s/.test(after)) continue;
    if (!best || item.name.length > best.name.length) best = item;
  }
  return best;
}

export function parseQuickAdd(
  text: string,
  labels: Named[],
  projects: Named[],
  today: Date
): QuickAddResult {
  const words: Word[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    const raw = m[0];
    words.push({
      raw,
      start: m.index,
      end: m.index + raw.length,
      clean: raw.toLowerCase().replace(/[.,;:!?]+$/, ''),
    });
  }

  const titleWords: string[] = [];
  const tokens: QuickAddToken[] = [];
  const labelIds: string[] = [];
  let dueDate: Date | null = null;
  let priority: TaskPriority = 'none';
  let recurrence: RecurrenceRule | null = null;
  let projectId: string | null = null;

  let i = 0;
  while (i < words.length) {
    const word = words[i];

    if (word.raw.startsWith('\\') && word.raw.length > 1) {
      titleWords.push(word.raw.slice(1));
      i++;
      continue;
    }

    const lower = word.raw.toLowerCase();
    if (lower in PRIORITIES && priority === 'none') {
      priority = PRIORITIES[lower];
      tokens.push({ kind: 'priority', text: word.raw });
      i++;
      continue;
    }

    const marker = word.raw[0];
    if (marker === '#' || (marker === '+' && projectId === null)) {
      const hit = matchName(text, word.start, marker === '#' ? labels : projects);
      if (hit) {
        const end = word.start + 1 + hit.name.length;
        tokens.push({
          kind: marker === '#' ? 'label' : 'project',
          text: text.slice(word.start, end),
        });
        if (marker === '#') {
          if (!labelIds.includes(hit.id)) labelIds.push(hit.id);
        } else {
          projectId = hit.id;
        }
        while (i < words.length && words[i].end <= end) i++;
        continue;
      }
    }

    const match = matchPhrase(words, i, today);
    if (match) {
      const wantsDate = match.date && !match.recurrence && dueDate === null;
      const wantsRecurrence = match.recurrence && recurrence === null;
      if (wantsDate || wantsRecurrence) {
        const source = text.slice(word.start, words[i + match.consumed - 1].end);
        if (wantsDate) {
          dueDate = match.date!;
          tokens.push({ kind: 'date', text: source });
        } else {
          recurrence = match.recurrence!;
          if (match.date && dueDate === null) dueDate = match.date;
          tokens.push({ kind: 'recurrence', text: source });
        }
        i += match.consumed;
        continue;
      }
    }

    titleWords.push(word.raw);
    i++;
  }

  // A repeat with no date starts today
  if (recurrence && dueDate === null) dueDate = today;

  return {
    title: titleWords.join(' '),
    dueDate: dueDate ? dateToDay(dueDate) : null,
    priority,
    recurrence,
    labelIds,
    projectId,
    tokens,
  };
}
